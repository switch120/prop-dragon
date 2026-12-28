'use strict';
// The local Starter and Usage bundles run on loopback. No AWS or Stripe
// credentials enter the browser. Only --stripe-test can reach a remote API.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const sdk=require('@aws-sdk/client-dynamodb');
const {inviteKey}=require('../infra/admission.cjs');
const {Resources}=require('../infra/starter/template.cjs');
const {Usage}=require('../infra/community/template.cjs').Resources;
const catalog=require('../shared/memberships.json');

async function sandbox(origin,stripeTest,cycle='monthly'){
  assert(['monthly','annual'].includes(cycle));
  const port=Number(process.env.PD_DYNAMO_PORT||48181);
  assert(Number.isInteger(port)&&port>1023&&port<=65535);
  const db=new sdk.DynamoDBClient({endpoint:'http://127.0.0.1:'+port,region:'us-east-1',maxAttempts:1,
    credentials:{accessKeyId:'local',secretAccessKey:'local'}});
  const name='Beta'+randomUUID(),members=name+'-sandbox';
  const env={ISSUER:'fixture',OAUTH_CLIENT:'web',ORIGIN:origin,SIGN_IN:'yes',ENABLED:'yes',
    MEMBERS:members,CATALOG:name,COMMUNITY_MODE:process.env.PD_STARTERS_ONLY==='1'?'starters':'catalog',
    BILLING:stripeTest?'test':'off'};
  const actors=['maker','neighbor','uninvited'].map(label=>({id:randomUUID(),email:label+'@example.test'}));
  const [maker,neighbor]=actors;
  const created=[];
  let customer,session,portal,subscription,sessionCount=0;
  const api=stripeTest?require('../scripts/stripe-sandbox.cjs').testClient():null;
  const config=stripeTest?{...require('../.local/billing/stripe-ids.json'),testMembers:[maker.id],secret:'sk_test_fixture'}:null;
  async function cleanup(){
    try{
      if(customer){
        try{
          if(session?.status==='open'){
            assert.equal((await api('checkout/sessions/'+session.id+'/expire',{})).status,'expired');
            console.log('Expired intercepted Stripe test checkout.');
          }
        }finally{
          assert.equal((await api('customers/'+customer,null)).deleted,true);
          console.log('Removed disposable Stripe test customer and subscription.');
        }
      }
    }finally{
      try{for(const TableName of created)await db.send(new sdk.DeleteTableCommand({TableName}));}
      finally{db.destroy();}
    }
  }
  // Forward only the billing calls for the customer created during this run.
  // The server still constructs and validates every plan, session and return.
  async function stripeFetch(url,{body,headers}){
    const target=new URL(url);
    assert(api&&target.origin==='https://api.stripe.com'&&target.pathname.startsWith('/v1/'));
    const path=target.pathname.slice(4),form=body?Object.fromEntries(body):undefined;
    if(path==='customers')assert(!customer&&form);
    else{
      assert(customer);
      if(path==='subscriptions')assert.equal(target.searchParams.get('customer'),customer);
      else if(path.startsWith('prices/'))assert(Object.values(config.prices).some(p=>Object.values(p).includes(path.slice(7))));
      else if(session&&path==='checkout/sessions/'+session.id)assert(!form);
      else{
        assert(['checkout/sessions','billing_portal/sessions'].includes(path));
        assert.equal(form.customer,customer);
      }
    }
    const data=await api(path+target.search,form,headers['Idempotency-Key']);
    if(path==='customers'){
      assert.equal(data.livemode,false);
      assert(/^cus_[a-zA-Z0-9]+$/.test(data.id));
      customer=data.id;
    }
    if(path==='checkout/sessions'){
      sessionCount++;
      assert.equal(data.livemode,false);
      assert(data.id.startsWith('cs_test_'));
      assert.equal(data.customer,customer);
      assert.equal(data.mode,'subscription');
      assert.equal(data.amount_total,catalog.plans.find(p=>p.name==='Creator')[cycle]*100);
      assert.equal(data.currency,'usd');
      assert.equal(data.success_url,origin+'/studio?plan=return');
      assert.equal(data.cancel_url,data.success_url);
      session=data;
    }
    if(path==='billing_portal/sessions'){
      assert.equal(data.livemode,false);
      assert.equal(data.customer,customer);
      assert.equal(data.return_url,origin+'/studio?plan=return');
      portal=data;
    }
    return Response.json(data);
  }
  async function payByTestApi(){
    // The browser intercepts the handoff. Leave it open until cleanup so an
    // automatic status check cannot observe an artificial expiry mid-payment.
    assert.equal(session.status,'open');
    const method=await api('payment_methods/pm_card_visa/attach',{customer});
    const sub=await api('subscriptions',{customer,'items[0][price]':config.prices.Creator[cycle],
      default_payment_method:method.id,payment_behavior:'error_if_incomplete','expand[]':'latest_invoice',
      'metadata[app]':'prop-dragon-beta-rehearsal'});
    assert.equal(sub.livemode,false);
    assert.equal(sub.customer,customer);
    assert(/^sub_[a-zA-Z0-9]+$/.test(sub.id));
    assert.equal(sub.latest_invoice.status,'paid');
    assert.equal(sub.latest_invoice.amount_paid,session.amount_total);
    console.log('Creator',cycle,'Stripe test invoice USD cents',session.amount_total);
    subscription=sub;
    return sub.id;
  }
  async function upgradeByTestApi(){
    // Apply exactly the change offered by Studio to this new test subscription.
    const flow=portal.flow.subscription_update_confirm;
    const item=subscription.items.data[0],price=config.prices.Workshop[cycle];
    assert.equal(flow.subscription,subscription.id);
    assert.equal(flow.items.length,1);
    assert.equal(flow.items[0].id,item.id);
    assert.equal(flow.items[0].price,price);
    assert.equal(flow.items[0].quantity,1);
    const now=Math.floor(Date.now()/1000);
    const preview=await api('invoices/create_preview',{customer,subscription:subscription.id,
      'subscription_details[items][0][id]':item.id,'subscription_details[items][0][price]':price,
      'subscription_details[proration_date]':now,'subscription_details[proration_behavior]':'always_invoice'});
    assert.equal(preview.livemode,false);
    assert.equal(preview.customer,customer);
    assert.equal(preview.currency,'usd');
    assert(preview.total>0&&preview.total<=100*(catalog.plans[2][cycle]-catalog.plans[1][cycle]));
    const upgraded=await api('subscriptions/'+subscription.id,{'items[0][id]':item.id,'items[0][price]':price,
      proration_date:now,proration_behavior:'always_invoice',payment_behavior:'error_if_incomplete','expand[]':'latest_invoice'});
    assert.equal(upgraded.livemode,false);
    assert.equal(upgraded.customer,customer);
    assert.equal(upgraded.id,subscription.id);
    assert.equal(upgraded.items.data[0].price.id,price);
    assert.equal(upgraded.latest_invoice.status,'paid');
    assert.equal(upgraded.latest_invoice.amount_paid,preview.total);
    console.log('Stripe test API · Workshop invoice preview and paid amount matched in USD cents',preview.total);
  }
  async function setEnding(ending){
    assert(stripeTest&&subscription&&subscription.customer===customer&&!subscription.livemode);
    const sub=await api('subscriptions/'+subscription.id,{cancel_at_period_end:String(ending)});
    assert.equal(sub.livemode,false);
    assert.equal(sub.customer,customer);
    assert.equal(sub.cancel_at_period_end,ending);
    assert.equal(sub.status,'active');
    return sub.items.data[0].current_period_end;
  }
  const load=n=>{
    if(n==='node:crypto')return require(n);
    if(n==='@aws-sdk/client-dynamodb')return {...sdk,DynamoDBClient:class{constructor(){return db;}}};
    if(n==='@aws-sdk/client-ssm')return {GetParameterCommand:class{},SSMClient:class{
      async send(){assert(config);return {Parameter:{Value:JSON.stringify(config)}};}
    }};
    // No provider, object storage, identity or other remote clients.
    return {S3Client:class{},LambdaClient:class{}};
  };
  const put=Item=>db.send(new sdk.PutItemCommand({TableName:members,Item}));
  try{
    for(const [TableName,keys] of [[members,['id']],[name,['pk','sk']]]){
      await db.send(new sdk.CreateTableCommand({TableName,BillingMode:'PAY_PER_REQUEST',
        AttributeDefinitions:keys.map(AttributeName=>({AttributeName,AttributeType:'S'})),
        KeySchema:keys.map((AttributeName,i)=>({AttributeName,KeyType:i?'RANGE':'HASH'}))}));
      created.push(TableName);
    }
    await put({id:{S:'!admission'},accepting:{BOOL:true}});
    for(const actor of [maker,neighbor])await put({id:{S:inviteKey(actor.email)},invited:{BOOL:true}});
    const out={},usage={};
    new Function('exports','require','process','fetch',Resources.Starter.Properties.Code.ZipFile)(out,load,{env},stripeFetch);
    new Function('exports','require','process',Usage.Properties.Code.ZipFile)(usage,load,{env:{...env,OAUTH_CLIENT:'desktop'}});
    async function request(actor,body,isUsage=false){
      const claims={sub:actor.id,iss:env.ISSUER,aud:isUsage?'desktop':env.OAUTH_CLIENT,token_use:'id',
        email_verified:true,email:actor.email,'cognito:username':actor.email};
      const res=await (isUsage?usage:out).handler({routeKey:isUsage?'GET /me/usage':'POST /starter',
        body:JSON.stringify(body),requestContext:{authorizer:{jwt:{claims}}},
        headers:{origin,authorization:'Bearer local.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.local'}});
      return {status:res.statusCode,json:JSON.parse(res.body)};
    }
    async function deliver(body,signature,secret){
      assert(stripeTest&&customer&&secret.startsWith('whsec_'));
      const event=JSON.parse(body);
      assert(event.livemode===false&&event.data.object.customer===customer&&event.type==='invoice.paid');
      config.webhook=secret;
      const res=await out.handler({routeKey:'POST /stripe-test',body,headers:{'stripe-signature':signature}});
      return res.statusCode;
    }
    return {actors,request,cleanup,payByTestApi,upgradeByTestApi,setEnding,deliver,sessionCount:()=>sessionCount,
      meter:async()=>{const r=await request(maker,undefined,true);assert.equal(r.status,200);return r.json;},
      checkout:()=>session,portal:()=>portal,
      member:async actor=>(await db.send(new sdk.GetItemCommand({TableName:members,ConsistentRead:true,Key:{id:{S:actor.id}}}))).Item};
  }catch(error){await cleanup();throw error;}
}
module.exports={sandbox};
