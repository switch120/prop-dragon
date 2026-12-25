'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {checkout}=require('./checkout.cjs');
const {extras}=require('./packs.cjs');
const actor={id:'01234567-89ab-cdef-0123-456789abcdef',email:'test@example.invalid',userName:'Google_987'};
const order={requestId:'11111111-1111-4111-8111-111111111111',pool:'render',cents:800};
const S=S=>({S});
function fixture(){
  const m={email:S(actor.email),userName:S(actor.userName),plan:S('Workshop'),status:S('active')};
  const session={id:'cs_test_ABC',livemode:false,url:'https://checkout.stripe.com/test',
    client_reference_id:order.requestId,mode:'payment',status:'complete',payment_status:'paid',
    currency:'usd',amount_total:800,payment_intent:{id:'pi_test',amount_received:800,currency:'usd',
      status:'succeeded',latest_charge:{paid:true,amount_refunded:0,disputed:false}}};
  const calls=[],writes=[];
  let item;
  const db={
    async getItem({TableName,Key,ConsistentRead}){
      assert.equal(ConsistentRead,true);
      return {Item:TableName==='members'?m:Key.pk.S===item?.pk.S?structuredClone(item):undefined};
    },
    async putItem({Item,ConditionExpression}){
      assert.equal(ConditionExpression,'attribute_not_exists(pk)');
      if(item)throw Object.assign(Error(),{name:'ConditionalCheckFailedException'});
      item=structuredClone(Item);
    },
    async transactWriteItems({TransactItems:ops}){
      if(item.payment)throw Object.assign(Error(),{name:'TransactionCanceledException'});
      assert.equal(ops.length,3);
      assert.match(ops[0].Update.ConditionExpression,/attribute_not_exists/);
      assert.equal(ops[1].Put.ConditionExpression,'attribute_not_exists(pk)');
      assert.equal(ops[2].Update.UpdateExpression,'ADD #pool :credits, #other :zero');
      item.payment=ops[0].Update.ExpressionAttributeValues[':payment'];
      writes.push(ops);
    }
  };
  const stripe={checkout:{sessions:{
    async create(...args){calls.push(args);return session;},
    async retrieve(id){assert.equal(id,session.id);return session;}
  }}};
  return {session,m,calls,writes,...checkout({db,stripe,catalog:'catalog',members:'members',returnUrl:'https://example.invalid'})};
}
test('server prices an authenticated order and fulfills concurrent notifications once at the original rate',async()=>{
  const f=fixture();
  assert.equal(await f.start(actor,order),f.session.url);
  assert.equal(await f.start(actor,order),f.session.url);
  assert.deepEqual(f.calls[0],f.calls[1]);
  assert.equal(f.calls[0][0].line_items[0].price_data.unit_amount,800);
  f.m.plan=S('Community');
  const result=await Promise.all([f.fulfill(f.session.id),f.fulfill(f.session.id)]);
  assert.deepEqual(result.sort(),[false,true]);
  assert.equal(await f.fulfill(f.session.id),false);
  assert.equal(f.writes.length,1);
  const [,receipt,{Update:wallet}]=f.writes[0];
  assert.equal(receipt.Put.Item.pk.S,'SANDBOX#PAYMENT#pi_test');
  assert(!JSON.stringify(f.writes).includes('pilotExpiresAt'));
  assert.equal(wallet.Key.pk.S,'SANDBOX#'+actor.id);
  const values=wallet.ExpressionAttributeValues,keys=wallet.ExpressionAttributeNames;
  const row={[keys['#pool']]:values[':credits'],[keys['#other']]:values[':zero']};
  assert.deepEqual(extras('Community',false,undefined,row).purchased,{agent:0,render:500});
});
test('reject stale prices, inactive accounts and unknown, mismatched or unpaid sessions',async()=>{
  const f=fixture();
  await assert.rejects(f.start(actor,{...order,cents:350}),/Refresh/);
  await assert.rejects(f.start({...actor,email:'wrong@example.invalid'},order),/Inactive/);
  f.m.status=S('suspended');
  await assert.rejects(f.start(actor,order),/Inactive/);
  assert.equal(f.calls.length,0);
  await assert.rejects(f.fulfill(f.session.id),/Unknown/);
  await assert.rejects(f.fulfill('cs_live_ABC'),/Invalid/);
  for(const patch of [{amount_total:799},{currency:'eur'},{status:'open'},{client_reference_id:actor.id},
    {livemode:true},{payment_status:'unpaid'},{payment_intent:null},
    {payment_intent:{...f.session.payment_intent,latest_charge:{paid:true,amount_refunded:1,disputed:false}}}]){
    const trial=fixture();
    await trial.start(actor,order);
    Object.assign(trial.session,patch);
    await assert.rejects(trial.fulfill(trial.session.id),/Unconfirmed/);
    assert.equal(trial.writes.length,0);
  }
});
