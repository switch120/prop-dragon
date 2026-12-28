'use strict';
const {createHmac,timingSafeEqual,randomUUID}=require('node:crypto');
const cycles=['monthly','annual'];
const valid=(r,catalog)=>r.op==='billing'&&(
  (['status','manage'].includes(r.action)&&Object.keys(r).length===2)||
  (r.action==='choose'&&Object.keys(r).length===4&&cycles.includes(r.cycle)&&catalog.plans.some(p=>p.monthly&&p.name===r.plan)));
const finish='https://propdragon.app/studio?plan=return';
function checkPrice(price,cfg,catalog){
  for(const p of catalog.plans.slice(1))for(const cycle of cycles){
    if(price.id===cfg.prices[p.name][cycle]&&price.currency==='usd'&&price.livemode===false&&
       price.unit_amount===p[cycle]*100&&price.recurring?.interval_count===1&&
       price.recurring.interval===(cycle==='monthly'?'month':'year'))return {plan:p.name,cycle};
  }
  throw Error('Unexpected price');
}
async function subscription(api,customer,cfg,catalog){
  const list=await api('subscriptions?customer='+customer+'&status=all&limit=100&expand[]=data.latest_invoice');
  const open=list.data.filter(s=>!['canceled','incomplete_expired'].includes(s.status));
  if(list.has_more||open.length>1)throw Error('Subscription conflict');
  if(!open.length)return;
  const sub=open[0],item=sub.items.data[0];
  if(sub.customer!==customer||sub.livemode!==false||sub.items.has_more||sub.items.data.length!==1||item.quantity!==1)
    throw Error('Unexpected subscription');
  if(!Number.isSafeInteger(item.current_period_end))throw Error('Invalid period');
  const pending=sub.status!=='active'||sub.latest_invoice?.status!=='paid'||!!sub.pending_update;
  return {...checkPrice(item.price,cfg,catalog),id:sub.id,item:item.id,pending,
    ending:!!(sub.cancel_at_period_end||sub.cancel_at),renewal:item.current_period_end};
}
function activeOffer(catalog,r,now=Date.now()){
  return catalog.campaigns.find(c=>c.tiers.includes(r.plan)&&c.cycle===r.cycle&&
    Date.parse(c.from)<=now&&now<Date.parse(c.until));
}
async function link(api,cfg,catalog,r,customer,sub,attempt){
  if(r.action==='manage'||sub){
    if(!sub)throw Error('No subscription');
    const form={customer,return_url:finish,configuration:cfg.manage};
    if(r.action==='choose'){
      const rank=name=>catalog.plans.findIndex(p=>p.name===name);
      if(sub.pending||sub.ending||r.cycle!==sub.cycle||rank(r.plan)<=rank(sub.plan))throw Error('Unavailable upgrade');
      Object.assign(form,{configuration:cfg.upgrade,'flow_data[type]':'subscription_update_confirm',
        'flow_data[subscription_update_confirm][subscription]':sub.id,
        'flow_data[subscription_update_confirm][items][0][id]':sub.item,
        'flow_data[subscription_update_confirm][items][0][price]':cfg.prices[r.plan][r.cycle],
        'flow_data[subscription_update_confirm][items][0][quantity]':1,
        'flow_data[after_completion][type]':'redirect','flow_data[after_completion][redirect][return_url]':finish});
    }
    return api('billing_portal/sessions',form);
  }
  const id=cfg.prices[r.plan][r.cycle];
  const selected=checkPrice(await api('prices/'+id),cfg,catalog);
  if(selected.plan!==r.plan||selected.cycle!==r.cycle)throw Error('Price mismatch');
  const offer=activeOffer(catalog,r);
  let discounts={allow_promotion_codes:'true'};
  // Stripe validates the code, customer eligibility and remaining redemptions.
  // An advertised discount must never silently fall back to full price.
  if(offer){
    const promotion=cfg.promotions?.[offer.code];
    if(!/^promo_[a-zA-Z0-9]+$/.test(promotion||''))throw Error('Offer unavailable');
    const code=await api('promotion_codes/'+promotion);
    if(!code.active||code.code!==offer.code||code.coupon?.duration!=='once'||code.coupon.percent_off!==offer.percent||
      !code.restrictions?.first_time_transaction||code.expires_at!==Date.parse(offer.until)/1000)throw Error('Offer mismatch');
    discounts={'discounts[0][promotion_code]':promotion};
  }
  return api('checkout/sessions',{mode:'subscription',customer,success_url:finish,cancel_url:finish,
    'line_items[0][price]':id,'line_items[0][quantity]':1,...discounts,
    'payment_method_types[0]':'card','subscription_data[metadata][app]':'prop-dragon-'+catalog.version},attempt);
}
function verify(event,secret,now=Date.now()){
  const body=Buffer.from(event.body||'',event.isBase64Encoded?'base64':'utf8');
  const parts=(event.headers?.['stripe-signature']||'').split(',');
  const t=parts.find(v=>v.startsWith('t='))?.slice(2);
  if(!secret?.startsWith('whsec_')||!/^\d+$/.test(t||'')||Math.abs(now/1000-Number(t))>300||body.length>500000)return;
  const expected=createHmac('sha256',secret).update(t+'.').update(body).digest();
  if(!parts.some(v=>/^v1=[a-f0-9]{64}$/.test(v)&&timingSafeEqual(expected,Buffer.from(v.slice(3),'hex'))))return;
  const data=JSON.parse(body.toString());
  if(data.livemode===false)return data;
}
async function config(){
  const {SSMClient,GetParameterCommand}=require('@aws-sdk/client-ssm');
  const c=new SSMClient({maxAttempts:1});
  const r=await c.send(new GetParameterCommand({Name:'/prop-dragon/starter/stripe-test',WithDecryption:true}),{abortSignal:AbortSignal.timeout(3500)});
  return JSON.parse(r.Parameter.Value);
}
// Membership and the Stripe customer are joined only on the server. Persist
// checkout intent before calling Stripe, so simultaneous choices can't open
// two different subscriptions. Never grant access from the return URL.
function service({catalog,stripe,read,transaction,table,key,respond,fail,enabled,upgradeGrant,load=config}){
  const S=S=>({S});
  const ok=data=>respond(200,{workspace:true,...data});
  const record=id=>key('STARTER#'+id,'STRIPE_TEST');
  const index=customer=>key('STARTER#STRIPE_TEST',customer);
  const allowed=(cfg,id)=>Array.isArray(cfg.testMembers)&&cfg.testMembers.includes(id);
  const state=async id=>{
    const row=await read(record(id));
    return row?{...JSON.parse(row.state.S),revision:row.revision.S}:{};
  };
  async function save(id,old,next,guards=[]){
    const revision=randomUUID(),addr=record(id);
    const value={...next};delete value.revision;
    await transaction([...guards,{Put:{TableName:addr.TableName,Item:{...addr.Key,state:S(JSON.stringify(value)),revision:S(revision)},
      ...old.revision?{ConditionExpression:'revision=:r',ExpressionAttributeValues:{':r':S(old.revision)}}:{ConditionExpression:'attribute_not_exists(pk)'}}}]);
    return {...value,revision};
  }
  function entitlement(row,sub){
    if(!sub)return 'Community';
    if(!sub.pending)return sub.plan;
    // A failed upgrade does not erase an earlier, still-paid period.
    return row.subscription===sub.id&&row.paidUntil>Date.now()/1000?row.plan:'Community';
  }
  async function sync(id,row,sub){
    // Failed payments, cancellations and incomplete upgrades never unlock a higher tier.
    const plan=entitlement(row,sub);
    const paidUntil=sub?.pending?row.paidUntil:sub?.renewal;
    if(row.plan===plan&&!row.attempt&&row.paidUntil===paidUntil&&row.subscription===sub?.id)return;
    if(!sub&&row.attempt&&!row.subscription)return;
    const grant=plan===row.plan?row.grant:upgradeGrant(row.plan||'Community',plan,row.grant,Date.now());
    await save(id,row,{customer:row.customer,plan,grant,paidUntil,subscription:sub?.id},[{Update:{
      TableName:table,Key:{id:S(id)},UpdateExpression:'SET #p=:new, billingGrant=:grant',
      ConditionExpression:'#s=:active AND #r=:member AND #p=:prior',
      ExpressionAttributeNames:{'#s':'status','#p':'plan','#r':'role'},
      ExpressionAttributeValues:{':grant':S(JSON.stringify(grant||null)),':new':S(plan),':active':S('active'),':member':S('member'),':prior':S(row.plan||'Community')}
    }}]);
  }
  // Informational only. No config, Stripe or subscription reads for workspace
  // requests. Web must still check the test allowlist and subscription state.
  const mode=member=>enabled&&!member.owner&&member.check.ConditionCheck.ExpressionAttributeValues[':role'].S==='member'?'test':'off';
  async function run(r,actor,member){
    // Only the authenticated member's own status view identifies the billing account.
    const status=data=>ok({...data,email:actor.email});
    const closed=()=>r.action==='status'?status({enabled:false}):fail(403,'Checkout closed.');
    if(mode(member)==='off')return closed();
    const cfg=await load(),id=actor.id;
    if(!allowed(cfg,id))return closed();
    let row=await state(id);
    if(!row.customer&&member.plan!=='Community')return closed();
    const api=stripe.client(cfg.secret);
    if(!row.customer){
      if(r.action==='status')return status({enabled:true});
      if(r.action!=='choose')return closed();
      const customer=(await api('customers',{'metadata[app]':'prop-dragon-'+catalog.version},'pd-customer-'+id)).id;
      const reverse=index(customer);
      row=await save(id,row,{customer,plan:'Community'},[member.check,{Put:{TableName:reverse.TableName,
        Item:{...reverse.Key,member:S(id)},ConditionExpression:'attribute_not_exists(pk)'}}]);
    }
    const sub=await subscription(api,row.customer,cfg,catalog);
    if(r.action==='status'){
      // Only the signed-in member's persisted attempt can restore their choice.
      // A completed Checkout can precede subscription visibility. Keep checkout
      // closed in that interval without issuing a grant from the session.
      let checkout;
      if(!sub&&row.attempt&&!row.session){
        // A timeout can leave the session ID unknown. Never create a session on
        // a status read. Let this member retry only the original saved choice.
        checkout={plan:row.planChoice,cycle:row.cycle,state:'interrupted'};
      }else if(!sub&&row.attempt&&row.session){
        const session=await api('checkout/sessions/'+row.session);
        if(session.livemode!==false||session.customer!==row.customer||
          !['open','complete','expired'].includes(session.status))throw Error('Unexpected checkout');
        checkout={plan:row.planChoice,cycle:row.cycle,state:session.status};
      }
      await sync(id,row,sub);
      return status({enabled:true,checkout,subscribed:!!sub,cycle:sub?.cycle,plan:entitlement(row,sub),
        pending:sub?.pending,ending:sub?.ending,renewal:sub?.renewal});
    }
    if(!sub){
      if(r.action!=='choose'||row.subscription)return fail(409,'Refresh billing.');
      const offerCode=activeOffer(catalog,r)?.code;
      if(row.session){
        const session=await api('checkout/sessions/'+row.session);
        if(session.status==='complete')return fail(409,'Payment processing.');
        if(session.status==='open'){
          if(row.planChoice===r.plan&&row.cycle===r.cycle&&row.offerCode===offerCode)return ok({url:session.url});
          await api('checkout/sessions/'+row.session+'/expire',{});
        }
        row=await save(id,row,{customer:row.customer,plan:'Community'},[member.check]);
      }
      if(!row.attempt)row=await save(id,row,{...row,attempt:randomUUID(),planChoice:r.plan,cycle:r.cycle,offerCode},[member.check]);
      if(row.planChoice!==r.plan||row.cycle!==r.cycle)return fail(409,'Retry the previous selection.');
    }
    if(sub&&r.action==='choose'){
      const selected=checkPrice(await api('prices/'+cfg.prices[r.plan][r.cycle]),cfg,catalog);
      if(selected.plan!==r.plan||selected.cycle!==r.cycle)return fail(409,'Check renewal terms.');
    }
    const result=await link(api,cfg,catalog,r,row.customer,sub,row.attempt);
    if(!sub)await save(id,row,{...row,session:result.id},[member.check]);
    return ok({url:result.url});
  }
  async function webhook(event){
    if(!enabled)return fail(404,'Unavailable.');
    const cfg=await load(),payload=verify(event,cfg.webhook);
    if(!payload)return fail(400,'Invalid notification.');
    if(!['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted',
      'invoice.paid','invoice.payment_failed','checkout.session.completed'].includes(payload.type))return ok({});
    const customer=payload.data.object.customer;
    if(!/^cus_[a-zA-Z0-9]+$/.test(customer))return ok({});
    const id=(await read(index(customer)))?.member?.S;
    if(!id||!allowed(cfg,id))return ok({});
    const row=await state(id);
    if(row.customer!==customer)throw Error('Unknown subscription');
    // Resolve current state even on duplicate, delayed or reordered notifications.
    await sync(id,row,await subscription(stripe.client(cfg.secret),customer,cfg,catalog));
    return ok({});
  }
  return {run,webhook,mode};
}
module.exports={activeOffer,valid,verify,checkPrice,subscription,link,service};
