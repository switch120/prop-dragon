'use strict';
// Exercise the real billing state machine and grant arithmetic, without SDKs,
// credentials, persistent storage or a network. Only serial requests are modeled.
const assert=require('node:assert/strict');
const catalog=require('../shared/memberships.json');
const billing=require('../infra/starter/billing.cjs');
const {allowance,upgradeGrant}=require('../infra/community/allowance.cjs');

function fixture(){
  const actor={id:'test-member',email:'maker@example.test'};
  const state={
    enabled:false,plan:'Community',calls:[],sessions:[],subscriptions:[],
    now:Date.parse('2027-04-16T00:00Z'),ledger:{web:{'2027-04-15':[60,0,0,0,0,0,50]}}
  };
  const prices={},items=new Map(),rows=new Map();
  for(const p of catalog.plans.slice(1)){
    prices[p.name]={};
    for(const cycle of ['annual','monthly']){
      const id='price_'+p.name+cycle;
      prices[p.name][cycle]=id;
      items.set(id,{id,livemode:false,currency:'usd',unit_amount:p[cycle]*100,
        recurring:{interval:cycle==='annual'?'year':'month',interval_count:1}});
    }
  }
  // Use a future renewal for the service's wall-clock paid-through check.
  const end=Math.floor(Date.now()/1000)+365*86400;
  state.subscribe=(tier,{pending=false,ending=false,cycle='monthly'}={})=>{
    state.subscriptions=tier?[{
      customer:'cus_mock',id:'sub_mock',livemode:false,status:pending?'past_due':'active',
      latest_invoice:{status:pending?'open':'paid'},cancel_at_period_end:ending,
      items:{data:[{id:'si_mock',price:items.get(prices[tier][cycle]),quantity:1,current_period_end:end}]}
    }]:[];
  };
  const attempts=new Map();
  const api=async(path,form,key)=>{
    if(path==='checkout/sessions'){
      assert(key,'Checkout creation needs an idempotency key');
      if(attempts.has(key)){
        const prior=attempts.get(key);
        assert.deepEqual(form,prior.form,'An interrupted checkout must reuse the same request');
        return prior;
      }
    }
    if(path==='customers')return {id:'cus_mock'};
    if(path.startsWith('subscriptions?'))return {data:state.subscriptions};
    if(path.startsWith('prices/'))return items.get(path.slice(7));
    if(path==='checkout/sessions/cs_mock')return state.sessions.at(-1);
    if(path==='checkout/sessions/cs_mock/expire'){
      const session=state.sessions.at(-1);
      assert.equal(session.status,'open');
      session.status='expired';
      return session;
    }
    if(path==='checkout/sessions'||path==='billing_portal/sessions'){
      const checkout=path==='checkout/sessions';
      const session={id:checkout?'cs_mock':'portal_mock',form,status:'open',customer:'cus_mock',livemode:false,
        url:checkout?'https://checkout.stripe.com/mock':'https://billing.stripe.com/mock'};
      state.sessions.push(session);
      if(checkout){
        attempts.set(key,session);
        if(state.loseCheckoutReply){
          state.loseCheckoutReply=false;
          throw Error('Simulated lost checkout reply');
        }
      }
      return session;
    }
    throw Error('Unhandled fixture action '+path);
  };
  const key=(pk,sk)=>({Key:{pk,sk}});
  const id=row=>row.pk+'|'+row.sk;
  const transaction=async ops=>{
    for(const {Put,Update} of ops){
      if(Put)rows.set(id(Put.Item),Put.Item);
      if(Update){
        const values=Update.ExpressionAttributeValues;
        assert.equal(values[':prior'].S,state.plan);
        state.plan=values[':new'].S;
        state.grant=JSON.parse(values[':grant'].S);
      }
    }
  };
  const service=billing.service({catalog,enabled:true,key,transaction,read:async row=>rows.get(id(row.Key)),
    respond:(status,json)=>({status,json}),fail:(status,error)=>({status,json:{error}}),
    load:async()=>({testMembers:state.enabled?[actor.id]:[],prices,upgrade:'upgrade',manage:'manage'}),
    stripe:{client:()=>api},upgradeGrant:(from,to,prior)=>upgradeGrant(from,to,prior,state.now)});
  state.billing=async r=>{
    assert(billing.valid(r,catalog));
    state.calls.push(r);
    return service.run(r,actor,{plan:state.plan,check:{ConditionCheck:{ExpressionAttributeValues:{':role':{S:'member'}}}}});
  };
  state.account=()=>({memberId:actor.id,plan:state.plan,folders:false,hasModel:false,optedIn:false,
    usage:allowance(state.plan,false,{},state.now,state.ledger,state.grant)});
  return state;
}
module.exports={fixture};
