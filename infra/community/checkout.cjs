'use strict';
// Server-side adapter. No desktop import, API Gateway route, secret, or write
// permission in the pilot. Supply a Stripe SDK client and AWS DynamoDB client
// from a separate payment service. Actor comes from verified identity().
const {quote}=require('./packs.cjs');
const {uuid}=require('./identity.cjs');
const S=S=>({S});
const N=n=>({N:String(n)});
const pools=['agent','render'];
function checkout({stripe,db,members,catalog,returnUrl,live=false}){
  if(typeof live!=='boolean'||new URL(returnUrl).protocol!=='https:')throw Error('Invalid checkout configuration');
  const prefix=live?'PAID#':'SANDBOX#';
  const key=id=>({pk:S(prefix+'CHECKOUT#'+id),sk:S('ORDER1')});
  const validId=id=>typeof id==='string'&&/^cs_(test|live)_[a-zA-Z0-9]{1,180}$/.test(id)&&id.startsWith(live?'cs_live_':'cs_test_');
  const lookup=async id=>(await db.getItem({TableName:catalog,Key:key(id),ConsistentRead:true})).Item;
  async function start(actor,{pool,cents,requestId}){
    if(!uuid(actor?.id)||!uuid(requestId)||!pools.includes(pool))throw Error('Invalid order');
    const {Item:m}=await db.getItem({TableName:members,Key:{id:S(actor.id)},ConsistentRead:true});
    if(m?.status?.S!=='active'||!actor.email||!actor.userName||actor.email!==m.email.S||
      actor.userName!==m.userName.S)throw Error('Inactive member');
    const plan=m.plan.S,offer=quote(plan);
    if(cents!==offer.prices[pool])throw Error('Refresh quote');
    const session=await stripe.checkout.sessions.create({
      mode:'payment',success_url:returnUrl,cancel_url:returnUrl,client_reference_id:requestId,
      line_items:[{quantity:1,price_data:{currency:'usd',unit_amount:cents,
        product_data:{name:'Prop Dragon · '+offer.size+' '+pool+' credits'}}}]
    },{idempotencyKey:'pd-pack-v1-'+actor.id+'-'+requestId});
    if(!validId(session.id)||session.livemode!==live||!session.url)throw Error('Invalid checkout session');
    const order={...key(session.id),memberId:S(actor.id),requestId:S(requestId),pool:S(pool),plan:S(plan),
      cents:N(cents),credits:N(offer.size),currency:S('usd')};
    try{
      await db.putItem({TableName:catalog,Item:order,ConditionExpression:'attribute_not_exists(pk)'});
    }catch(e){
      if(e.name!=='ConditionalCheckFailedException')throw e;
      const existing=await lookup(session.id);
      if(existing?.payment||!Object.keys(order).every(k=>existing?.[k]?.S===order[k].S&&existing?.[k]?.N===order[k].N))
        throw Error('Existing order differs or has settled');
    }
    return session.url;
  }

  // Invoke from a verified payment event. A redirect or client-reported
  // success is never evidence of payment. Preserve the original plan price.
  async function fulfill(id){
    if(!validId(id))throw Error('Invalid session');
    const order=await lookup(id);
    if(!uuid(order?.memberId?.S)||!pools.includes(order.pool.S))throw Error('Unknown order');
    if(order.payment)return false;
    const session=await stripe.checkout.sessions.retrieve(id,{expand:['payment_intent.latest_charge']});
    const payment=session.payment_intent,charge=payment?.latest_charge;
    if(session.id!==id||session.livemode!==live||session.mode!=='payment'||session.status!=='complete'||
      session.client_reference_id!==order.requestId.S||session.payment_status!=='paid'||
      session.amount_total!==Number(order.cents.N)||session.currency!==order.currency.S||
      payment?.status!=='succeeded'||payment.amount_received!==session.amount_total||payment.currency!==session.currency||
      !/^pi_[a-zA-Z0-9]+$/.test(payment.id)||!charge?.paid||charge.disputed!==false||charge.amount_refunded!==0)
      throw Error('Unconfirmed payment');
    const wallet={pk:S(prefix+order.memberId.S),sk:S('PACKS1')};
    try{
      await db.transactWriteItems({TransactItems:[
        {Update:{TableName:catalog,Key:key(id),
          ConditionExpression:'attribute_not_exists(#payment) AND memberId = :member AND requestId = :request',
          UpdateExpression:'SET #payment = :payment, settledAt = :now',
          ExpressionAttributeNames:{'#payment':'payment'},ExpressionAttributeValues:{
            ':member':order.memberId,':request':order.requestId,':payment':S(payment.id),':now':S(new Date().toISOString())}}},
        {Put:{TableName:catalog,ConditionExpression:'attribute_not_exists(pk)',Item:{
          pk:S(prefix+'PAYMENT#'+payment.id),sk:S('RECEIPT1'),sessionId:S(id),memberId:order.memberId,
          credits:order.credits,pool:order.pool,cents:order.cents,currency:order.currency}}},
        {Update:{TableName:catalog,Key:wallet,UpdateExpression:'ADD #pool :credits, #other :zero',
          ExpressionAttributeNames:{'#pool':order.pool.S,'#other':order.pool.S==='agent'?'render':'agent'},
          ExpressionAttributeValues:{':credits':order.credits,':zero':N(0)}}}
      ]});
      return true;
    }catch(e){
      if(e.name==='TransactionCanceledException'&&(await lookup(id))?.payment?.S===payment.id)return false;
      throw e;
    }
  }
  return {start,fulfill};
}
module.exports={checkout};
