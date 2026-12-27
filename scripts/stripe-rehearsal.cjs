'use strict';
const assert=require('node:assert/strict');
const api=require('./stripe-sandbox.cjs').testClient();
const cfg=require('../.local/billing/stripe-ids.json');
const catalog=require('../shared/memberships.json');
const {link,subscription}=require('../infra/starter/billing.cjs');
const {randomUUID}=require('node:crypto');
async function offerExample(id){
  const now=Math.floor(Date.now()/1000),expires=now+3600;
  const coupon=await api('coupons',{percent_off:20,duration:'once',redeem_by:expires,
    'applies_to[products][0]':'prop_dragon_'+catalog.version+'_workshop',name:'Prop Dragon test · first invoice'});
  let promo;
  try{
    promo=await api('promotion_codes',{coupon:coupon.id,customer:id,max_redemptions:1,expires_at:expires,
      code:'TEST'+randomUUID().replaceAll('-','').slice(0,14).toUpperCase(),'restrictions[first_time_transaction]':'true'});
    const campaign={cycle:'annual',tiers:['Workshop'],from:new Date(now*1000-1000).toISOString(),
      until:new Date(expires*1000).toISOString(),percent:20,code:promo.code};
    const trial=await link(api,{...cfg,promotions:{[promo.code]:promo.id}},{...catalog,campaigns:[campaign]},
      {action:'choose',plan:'Workshop',cycle:'annual'},id,null,randomUUID());
    await api('checkout/sessions/'+trial.id+'/expire',{});
    assert.equal(trial.amount_subtotal,49000);assert.equal(trial.amount_total,39200);
    console.log('One-time test promotion verified: $392 first year, $490 base price.');
  }finally{
    try{if(promo)await api('promotion_codes/'+promo.id,{active:'false'});}
    finally{assert.equal((await api('coupons/'+coupon.id,null)).deleted,true);}
    console.log('Removed temporary test offer.');
  }
}
async function rehearse(){
  const customer=await api('customers',{name:'Prop Dragon sandbox rehearsal','metadata[app]':'prop-dragon-rehearsal'});
  assert.equal(customer.livemode,false);
  const id=customer.id;
  try{
    const session=await link(api,cfg,catalog,{action:'choose',plan:'Workshop',cycle:'annual'},id,null,randomUUID());
    assert.equal(session.livemode,false);
    assert.equal(session.allow_promotion_codes,true);
    assert.equal(session.amount_total,49000);
    assert.equal(new URL(session.url).origin,'https://checkout.stripe.com');
    await api('checkout/sessions/'+session.id+'/expire',{});
    console.log('Annual Checkout, USD 490, promotion field enabled. Expired.');
    await offerExample(id);
    // A refused first invoice must not grant a membership or prevent retry.
    const declined=await api('payment_methods/pm_card_chargeCustomerFail/attach',{customer:id});
    assert.equal(declined.livemode,false);
    await assert.rejects(api('subscriptions',{customer:id,'items[0][price]':cfg.prices.Creator.monthly,
      default_payment_method:declined.id,payment_behavior:'error_if_incomplete','metadata[app]':'prop-dragon-rehearsal'}),
      error=>/^402 card_error card_declined\b/.test(error.detail||''));
    assert.equal(await subscription(api,id,cfg,catalog),undefined);
    console.log('Stripe declined the first test invoice. No active membership. Retrying with a successful fixture.');
    const method=await api('payment_methods/pm_card_visa/attach',{customer:id});
    const active=await api('subscriptions',{customer:id,'items[0][price]':cfg.prices.Creator.monthly,
      default_payment_method:method.id,payment_behavior:'error_if_incomplete','metadata[app]':'prop-dragon-rehearsal'});
    const current=await subscription(api,id,cfg,catalog);
    assert.equal(current.plan,'Creator');assert.equal(current.pending,false);
    for(const action of ['manage','choose']){
      const result=await link(api,cfg,catalog,{action,plan:'Workshop',cycle:'monthly'},id,current);
      assert.equal(new URL(result.url).origin,'https://billing.stripe.com');
      if(action==='choose')assert.equal(result.flow.type,'subscription_update_confirm');
      console.log('Hosted test portal verified',action);
    }
    const item=active.items.data[0],mid=Math.floor((item.current_period_start+item.current_period_end)/2);
    const preview=await api('invoices/create_preview',{customer:id,subscription:active.id,
      'subscription_details[items][0][id]':item.id,'subscription_details[items][0][price]':cfg.prices.Workshop.monthly,
      'subscription_details[proration_date]':mid,'subscription_details[proration_behavior]':'always_invoice'});
    const amounts=preview.lines.data.map(x=>x.amount).sort((a,b)=>a-b);
    console.log('Midpoint invoice preview (cents)',amounts,'total',preview.total);
    assert.deepEqual(amounts,[-950,2450]);assert.equal(preview.total,1500);
    const upgraded=await api('subscriptions/'+active.id,{'items[0][id]':item.id,'items[0][price]':cfg.prices.Workshop.monthly,
      proration_date:mid,proration_behavior:'always_invoice',payment_behavior:'error_if_incomplete','expand[]':'latest_invoice'});
    assert.equal(upgraded.latest_invoice.amount_paid,1500);
    assert.equal((await subscription(api,id,cfg,catalog)).plan,'Workshop');
    console.log('Stripe test invoice paid and verified, $15.00');
  }finally{
    assert.equal((await api('customers/'+id,null)).deleted,true);
    console.log('Removed disposable test customer and subscription.');
  }
}
rehearse().catch(e=>{console.error(e.detail||e.message);process.exitCode=1;});
