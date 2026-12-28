'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHmac,randomUUID}=require('node:crypto');
const {upgradeGrant,allowance}=require('../community/allowance.cjs');
const billing=require('./billing.cjs'),stripe=require('./stripe.cjs');
const catalog=require('../../shared/memberships.json');
const template=require('./template.cjs');
const choose={op:'billing',action:'choose',plan:'Creator',cycle:'monthly'};
const status={op:'billing',action:'status'};
const secret='whsec_fixture';
function signed(data,t=Math.floor(Date.now()/1000)){
  const body=JSON.stringify(data);
  const v1=createHmac('sha256',secret).update(t+'.'+body).digest('hex');
  return {routeKey:'POST /stripe-test',body,headers:{'stripe-signature':'t='+t+',v1='+v1}};
}
test('billing defaults off and clients specify only a valid plan and cadence',()=>{
  assert.equal(template.Parameters.Billing.Default,'off');
  assert.throws(()=>stripe.client('sk_live_fixture'));
  for(const extra of [{price:1},{plan:'Community'},{cycle:'week'},{customer:'cus_abc'},{url:'https://example.test'},{member:'other'},{discount:90}]){
    assert.equal(billing.valid({...choose,...extra},catalog),false);
  }
  assert.equal(billing.valid(choose,catalog),true);
  assert.equal(billing.valid(status,catalog),true);
  assert.equal(billing.valid({...status,action:'manage'},catalog),true);
});
test('workspace billing mode never reads Stripe config or grants checkout access',async()=>{
  const profile=(role,owner=false)=>({owner,check:{ConditionCheck:{ExpressionAttributeValues:{':role':{S:role}}}}});
  const actor={id:'test-only',email:'test@example.test'};
  for(const [enabled,member,expected] of [
    [false,profile('member'),'off'],[true,profile('global-admin',true),'off'],
    [true,profile('global-admin'),'off'],[true,profile('member'),'test']
  ]){
    let loads=0;
    const service=billing.service({enabled,load:async()=>{loads++;return {testMembers:[]};},
      respond:(_,data)=>data,fail:code=>code});
    assert.equal(service.mode(member),expected);
    assert.equal(loads,0);
    // The workspace can report Sandbox, but Web still rejects an unlisted account.
    assert.equal((await service.run(status,actor,member)).enabled,false);
    assert.equal(await service.run(choose,actor,member),403);
    assert.equal(loads,expected==='test'?2:0);
  }
});
test('only raw signed, fresh sandbox notifications are accepted',()=>{
  const data={type:'invoice.paid',livemode:false};
  const e=signed(data);
  assert.deepEqual(billing.verify(e,secret),data);
  assert.deepEqual(billing.verify({...e,isBase64Encoded:true,body:Buffer.from(e.body).toString('base64')},secret),data);
  assert.equal(billing.verify({...e,body:e.body+' '},secret),undefined);
  assert.equal(billing.verify(signed({...data,livemode:true}),secret),undefined);
  assert.equal(billing.verify(signed(data,10),secret),undefined);
  assert.equal(billing.verify(e,'whsec_wrong'),undefined);
});
test('calendar grants prorate only incremental credits, preserve spend and delay higher weekly bonus until Monday',()=>{
  const now=Date.parse('2026-04-16T00:00Z');
  const grant=upgradeGrant('Creator','Workshop',null,now);
  const used={web:{'2026-04-15':[80,0,0,0,0,0,7]}};
  const read=(time,plan,g)=>allowance(plan,false,{},time,used,g);
  const current=read(now,'Workshop',grant);
  assert.deepEqual([current.agent.issued,current.render.issued,current.bonus.issued],[1200,1000,50]);
  assert.equal(current.agent.spent,30);assert.equal(current.render.spent,7);
  const twice=upgradeGrant('Workshop','Studio',grant,now);
  assert.deepEqual(twice.pools,[2800,2250]);
  const after=read(Date.parse('2026-04-21'),'Workshop',grant);
  assert.equal(after.bonus.issued,100);assert.equal(after.agent.spent,30);
  assert.equal(read(Date.parse('2026-05-01'),'Workshop',grant).agent.issued,1800);
  assert.equal(allowance('Workshop',true,{},now,used,grant).agent.issued,100000);
});
test('no same tier, downgrade, unpaid, ending or interval switch can open an upgrade',async()=>{
  const sub={plan:'Workshop',cycle:'monthly'},cfg={prices:{Studio:{monthly:'price_id'}}};
  const api=async()=>{throw Error('Unexpected request');};
  for(const change of [{plan:'Creator'},{plan:'Workshop'},{plan:'Studio',cycle:'annual'}]){
    await assert.rejects(billing.link(api,cfg,catalog,{...choose,...change},'cus_1',sub),/Unavailable/);
  }
  for(const flag of ['pending','ending'])await assert.rejects(billing.link(api,cfg,catalog,{...choose,plan:'Studio'},'cus_1',{...sub,[flag]:true}),/Unavailable/);
});
test('interrupted checkout remembers the exact selection without creating another session',async()=>{
  const state=require('../../preview/beta-plans-fixture.cjs').fixture();
  state.enabled=true;
  state.loseCheckoutReply=true;
  await assert.rejects(state.billing(choose),/lost checkout reply/);
  for(const change of [{cycle:'annual'},{plan:'Workshop'}]){
    const response=await state.billing(status);
    assert.deepEqual(response.json.checkout,{plan:'Creator',cycle:'monthly',state:'interrupted'});
    assert.equal((await state.billing({...choose,...change})).status,409);
    assert.equal(state.plan,'Community');
    assert.equal(state.sessions.length,1);
  }
  assert.equal((await state.billing(choose)).json.url,state.sessions[0].url);
  assert.equal((await state.billing(status)).json.checkout.state,'open');
  assert.equal(state.sessions.length,1);
});
test('signed checkout, retry, renewal, past due and cancellation through compiled service', {skip:!process.env.PD_LOCAL_DYNAMO},async()=>{
  const sdk=require('@aws-sdk/client-dynamodb');
  const db=new sdk.DynamoDBClient({endpoint:'http://127.0.0.1:'+(Number(process.env.PD_DYNAMO_PORT)||48181),region:'us-east-1',
    credentials:{accessKeyId:'local',secretAccessKey:'local'}});
  const id=randomUUID(),name='Billing'+Date.now();
  const env={ISSUER:'fixture',ORIGIN:'https://example.test',OAUTH_CLIENT:'web',ENABLED:'yes',BILLING:'test',MEMBERS:name+'-sandbox',CATALOG:name};
  for(const [TableName,keys] of [[env.MEMBERS,['id']],[name,['pk','sk']]]){
    await db.send(new sdk.CreateTableCommand({TableName,BillingMode:'PAY_PER_REQUEST',
      AttributeDefinitions:keys.map(AttributeName=>({AttributeName,AttributeType:'S'})),
      KeySchema:keys.map((AttributeName,i)=>({AttributeName,KeyType:i?'RANGE':'HASH'}))}));
  }
  const claims={sub:id,iss:'fixture',aud:'web',token_use:'id',email_verified:true,email:'dummy@example.test',
    'cognito:username':'Google_321',identities:[{providerName:'Google',providerType:'Google',userId:'321'}]};
  const member={id:{S:id},role:{S:'member'},plan:{S:'Community'},status:{S:'active'},email:{S:claims.email},userName:{S:'Google_321'}};
  const prices={Creator:{monthly:'price_A'},Workshop:{monthly:'price_B'},Studio:{monthly:'price_C'}};
  const cfg={testMembers:[id],prices,upgrade:'bpc_A',manage:'bpc_B',secret:'sk_test_fixture',webhook:secret};
  const customer='cus_Dummy';
  let subscribed=false,paid=true,upgraded=false,checkouts=0,checkoutState='open';
  const f=async(url,{body})=>{
    const path=new URL(url).pathname;
    const price={id:upgraded?'price_B':'price_A',livemode:false,currency:'usd',unit_amount:upgraded?4900:1900,recurring:{interval:'month',interval_count:1}};
    if(path==='/v1/customers')return Response.json({id:customer});
    if(path==='/v1/prices/price_B')return Response.json({...price,id:'price_B',unit_amount:4900});
    if(path==='/v1/prices/price_A')return Response.json(price);
    if(path==='/v1/subscriptions')return Response.json({data:subscribed?[{customer,livemode:false,status:paid?'active':'past_due',
      id:'sub_1',latest_invoice:{status:paid?'paid':'open'},items:{data:[{id:'si_1',price,quantity:1,current_period_end:Math.floor(Date.now()/1000)+86400}]}}]:[]});
    if(path==='/v1/checkout/sessions'){
      checkouts++;
      assert.equal(body.get('line_items[0][price]'),'price_A');
      assert.equal(body.get('allow_promotion_codes'),'true');
      return Response.json({id:'cs_fixture',url:'https://checkout.stripe.com/test'});
    }
    if(path==='/v1/checkout/sessions/cs_fixture')return Response.json({status:checkoutState,customer,livemode:false,url:'https://checkout.stripe.com/test'});
    if(path==='/v1/billing_portal/sessions'){
      assert.equal(body.get('flow_data[subscription_update_confirm][items][0][price]'),'price_B');
      assert.equal(body.get('configuration'),'bpc_A');
      return Response.json({url:'https://billing.stripe.com/upgrade'});
    }
    throw Error('Unexpected route');
  };
  const modules=n=>n==='node:crypto'?require(n):n.endsWith('dynamodb')?{...sdk,DynamoDBClient:class{constructor(){return db;}}}:
    {SSMClient:class{async send(){return {Parameter:{Value:JSON.stringify(cfg)}};}},GetParameterCommand:class{},S3Client:class{},LambdaClient:class{}};
  const out={};
  new Function('exports','require','process','fetch',template.Resources.Starter.Properties.Code.ZipFile)(out,modules,{env},f);
  const request=async body=>{
    const res=await out.handler({routeKey:'POST /starter',body:JSON.stringify(body),requestContext:{authorizer:{jwt:{claims}}},
      headers:{origin:env.ORIGIN,authorization:'Bearer local.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.local'}});
    return {code:res.statusCode,...JSON.parse(res.body)};
  };
  const account=()=>request({op:'account'});
  const event=signed({type:'invoice.paid',livemode:false,data:{object:{customer}}});
  assert.equal((await request(choose)).code,403);
  assert.equal((await request(status)).email,undefined);
  await db.send(new sdk.PutItemCommand({TableName:env.MEMBERS,Item:member}));
  assert.equal((await request({op:'workspace'})).billingMode,'test');
  assert.equal((await request(status)).enabled,true);
  assert.equal((await request(status)).email,claims.email);
  cfg.testMembers=[];
  const closed=await request(status);
  assert.equal(closed.enabled,false);
  assert.equal(closed.email,claims.email);
  assert.equal((await request(choose)).code,403);cfg.testMembers=[id];
  assert.equal((await request(choose)).url,'https://checkout.stripe.com/test');
  assert.equal((await request(choose)).url,'https://checkout.stripe.com/test');
  assert.equal(checkouts,1);
  assert.deepEqual((await request(status)).checkout,{plan:'Creator',cycle:'monthly',state:'open'});
  checkoutState='complete';
  assert.equal((await request(status)).checkout.state,'complete');
  assert.equal((await request(choose)).code,409);
  assert.equal(checkouts,1);
  assert.equal((await account()).plan,'Community');
  subscribed=true;
  assert.equal((await out.handler(event)).statusCode,200);
  assert.equal((await account()).plan,'Creator');
  assert.equal((await request(status)).checkout,undefined);
  assert.equal((await request({...choose,plan:'Workshop'})).url,'https://billing.stripe.com/upgrade');
  upgraded=true;paid=false;
  assert.equal((await request(status)).pending,true);
  assert.equal((await account()).plan,'Creator');
  paid=true;
  assert.equal((await out.handler(event)).statusCode,200);
  const before=await account();
  assert.equal(before.plan,'Workshop');
  assert.equal((await out.handler(event)).statusCode,200);
  assert.deepEqual((await account()).usage,before.usage);
  paid=false;
  assert.equal((await request(status)).pending,true);
  assert.equal((await account()).plan,'Workshop');
  paid=true;await out.handler(event);assert.equal((await account()).plan,'Workshop');
  subscribed=false;await out.handler(event);assert.equal((await account()).plan,'Community');
  db.destroy();
});
test('promotions are scoped to plan, interval and UTC window, with no silent full-price fallback',async()=>{
  const now=Date.now(),campaign={code:'PREVIEW',cycle:'annual',tiers:['Creator'],percent:20,
    from:new Date(now-10000).toISOString(),until:new Date(now+60000).toISOString()};
  const tiers={...catalog,campaigns:[campaign]},r={...choose,cycle:'annual'};
  assert.equal(billing.activeOffer(tiers,r,now-10001),undefined);
  assert.equal(billing.activeOffer(tiers,r,now-10000),campaign);
  assert.equal(billing.activeOffer(tiers,r,now+60000),undefined);
  assert.equal(billing.activeOffer(tiers,choose),undefined);
  assert.equal(billing.activeOffer(tiers,{...r,plan:'Studio'}),undefined);
  const api=async path=>{
    assert.equal(path,'prices/price_A');
    return {id:'price_A',currency:'usd',unit_amount:19000,recurring:{interval:'year',interval_count:1},livemode:false};
  };
  await assert.rejects(billing.link(api,{prices:{Creator:{annual:'price_A'}}},tiers,r,'cus_fixture'),/Offer unavailable/);
});
