'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHmac, randomUUID} = require('node:crypto');
const template = require('./template.cjs');
const site = 'https://propdragon.aethercode.com', access = 'https://www.aethercode.com';
const email = 'maker+beta@example.test';
const config = {token:'synthetic',listId:72};
const secret = 'c'.repeat(32);

test('isolated deployment is closed by default and keeps credentials out of the public handler',()=>{
  assert.equal(template.Parameters.Open.Default,'no');
  assert.equal(template.Parameters.Sync.Default,'no');
  assert.ok(Buffer.byteLength(JSON.stringify(template)) < 51200);
  const r = template.Resources;
  assert.equal(r.Subscribers.DeletionPolicy,'Retain');
  assert.equal(r.Worker.Properties.ReservedConcurrentExecutions,1);
  assert.doesNotMatch(JSON.stringify(r.SignupRole),/ssm:|Members|Scan/);
  assert.doesNotMatch(JSON.stringify(r.EventsRole),/ses:|Members/);
  assert.deepEqual(r.Api.Properties.CorsConfiguration.AllowOrigins,[site,'https://propdragon.app',access]);
  assert.doesNotMatch(JSON.stringify(template),/\/aethercode\/support/);
  for (const id of ['Signup','Events','Worker']) {
    assert.deepEqual(r[id].Properties.Code.ZipFile['Fn::FindInMap'],['Bundles','Newsletter','Code']);
  }
  new Function('require','exports',template.Mappings.Bundles.Newsletter.Code);
});

const local = (name,cb)=>test(name,{skip:!process.env.PD_LOCAL_DYNAMO},async()=>{
  const sdk = require('@aws-sdk/client-dynamodb');
  const {store,subscriber,S,address} = require('./store.cjs');
  const {signup} = require('./signup.cjs');
  const {webhook,drain} = require('./mailtrap.cjs');
  const {reconcile} = require('./worker.cjs');
  const db = new sdk.DynamoDBClient({region:'us-east-1',maxAttempts:1,
    endpoint:'http://127.0.0.1:'+(Number(process.env.PD_DYNAMO_PORT)||48181),
    credentials:{accessKeyId:'local',secretAccessKey:'local'}});
  const table = 'weekly-'+randomUUID(), directory = 'members-'+randomUUID();
  const {AttributeDefinitions,KeySchema,GlobalSecondaryIndexes} = template.Resources.Subscribers.Properties;
  for (const [TableName,attrs] of [[table,{AttributeDefinitions,GlobalSecondaryIndexes}],[directory,{AttributeDefinitions:AttributeDefinitions.slice(0,1)}]]) {
    await db.send(new sdk.CreateTableCommand({TableName,KeySchema,BillingMode:'PAY_PER_REQUEST',...attrs}));
  }
  let time = 1800000000000;
  const advance = ms=>time+=ms;
  const data = store(db,table,()=>time);
  const messages = [];
  async function send(to,subject,body) {assert.ok(body.includes('https://propdragon.app/#confirm-newsletter='));messages.push({to,subject,token:body.match(/confirm-newsletter=([\w-]+)/)[1]});}
  const service = signup(data,send,true);
  const api = (route,body,origin=site)=>({routeKey:'POST /'+route,headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(body),requestContext:{http:{sourceIp:'192.0.2.10'}}});
  const post = (change={},origin)=>service.handle(api('subscribe',{email,weekly:true,website:'',...change},origin));
  const confirm = (token,origin)=>service.handle(api('confirm',{token},origin));
  const current = ()=>data.get(subscriber(email));
  const hook = (event,sign=secret,details={})=>{
    const body = JSON.stringify({events:[{event,email,event_id:event+time,timestamp:time/1000,...details}]});
    return webhook(data,{body,headers:{'mailtrap-signature':createHmac('sha256',sign).update(body).digest('hex')}},secret);
  };
  const bridge = ()=>reconcile(db,data,directory,1799999999999,service.challenge);
  const save = (opted,status='active')=>db.send(new sdk.PutItemCommand({TableName:directory,
    Item:{id:S('member'),email:S(email),role:S('member'),status:S(status),
      marketingOptIn:{BOOL:opted},marketingUpdatedAt:S(new Date(time).toISOString()),marketingSource:S('web-product-updates-v1')}}));
  try {
    await cb({db,data,address,closed:signup(data,send,false),service,api,advance,messages,post,confirm,current,hook,
      sync:fetcher=>drain(db,data,config,fetcher),bridge,save,directory,sdk});
  } finally { db.destroy(); }
});

local('proof is one time, is not public, and never subscribes',async({closed,api,messages,current})=>{
  const check={deliveryCheck:'example@aethercode.com'};
  assert.equal((await closed.handle({...api('subscribe',check),...check})).statusCode,503);
  assert.equal((await closed.handle(check)).statusCode,202);
  await assert.rejects(closed.handle(check));
  const c = api('confirm',{token:messages[0].token});
  assert.equal((await closed.handle(c)).statusCode,200);
  assert.equal((await closed.handle(c)).statusCode,410);
  assert.equal(messages.length,1);
  assert.equal(await current(),undefined);
});
local('only explicit requests with valid origin and input can send. Confirmation expires and is never automatic',
  async({post,confirm,current,messages,advance,data,db,sdk})=>{
    assert.equal((await post({},'https://evil.test')).statusCode,403);
    assert.equal((await post({weekly:false},'https://propdragon.app')).statusCode,400);
    for(const bad of [{weekly:false},{weekly:'yes'},{weekly:undefined},{website:'bot'},{extra:true},
      {email:'a@b'},{email:'bad@example.test\nBcc:x'},{email:'x..y@example.test'}]) {
      assert.equal((await post(bad)).statusCode,400);
    }
    assert.equal(messages.length,0);
    await post({email:email.toUpperCase()},access);
    assert.equal(await current(),undefined);
    assert.equal(messages[0].to,email);
    const items = JSON.stringify((await db.send(new sdk.ScanCommand({TableName:data.TableName}))).Items);
    assert.ok(!items.includes(messages[0].token) && !items.includes('192.0.2.10'));
    assert.equal((await confirm('x')).statusCode,400);
    advance(86400000);
    assert.equal((await confirm(messages[0].token)).statusCode,410);
    await post({},access);
    assert.equal((await confirm(messages[1].token,'https://propdragon.app')).statusCode,200);
    assert.equal((await confirm(messages[1].token)).statusCode,410);
    assert.equal((await current()).consentSource.S,'access-request');
    await post();
    assert.equal(messages.length,2);
  });
local('provider outages retry. List operations are scoped. Signed opt-out cannot be reversed by a stale link',
  async({post,messages,confirm,current,hook,sync,advance})=>{
    for(let i=0;i<3;i++) assert.equal((await post()).statusCode,202);
    assert.equal(messages.length,2);
    await confirm(messages[0].token);
    await assert.rejects(sync(async()=>new Response('',{status:503})));
    assert.equal((await current()).state.S,'active');
    advance(125000);
    let calls=0;
    const contact = list_ids=>Response.json({data:{email,list_ids,status:'subscribed'}});
    await sync(async (url,opts)=>{
      calls++;
      assert.equal(url,'https://mailtrap.io/api/contacts/maker%2Bbeta%40example.test');
      assert.equal(opts.headers.Authorization,'Bearer synthetic');
      assert.equal(opts.redirect,'error');
      assert.deepEqual(JSON.parse(opts.body),{contact:{email,list_ids_included:[72]}});
      return contact([9,72]);
    });
    assert.equal(calls,1);
    assert.equal((await current()).queue,undefined);
    assert.equal((await hook('unsubscribe','bad')).statusCode,401);
    await hook('soft bounce');
    assert.equal((await current()).state.S,'active');
    await hook('unsubscribe');
    const first = await current();
    await hook('unsubscribe');
    assert.equal(first.version.S,(await current()).version.S);
    assert.equal(first.state.S,'blocked');
    await sync(async (_,opts)=>{
      if (!opts.method) return contact([9,72]);
      assert.deepEqual(JSON.parse(opts.body),{contact:{email,list_ids_excluded:[72]}});
      return contact([9]);
    });
    assert.equal((await confirm(messages[1].token)).statusCode,410);
    await post();
    assert.equal(messages.length,2);
  });
local('a bounce during an add wins and remains queued for removal',async({post,confirm,messages,hook,sync,current})=>{
  await post();
  await confirm(messages[0].token);
  await sync(async()=>{
    await hook('bounce');
    return Response.json({data:{email,list_ids:[72],status:'subscribed'}});
  });
  assert.equal((await current()).state.S,'blocked');
  assert.equal((await current()).queue.S,'mailtrap');
});
local('provider suppression is sticky and a missing contact is never created on removal',
  async({post,messages,confirm,sync,current})=>{
    await post();
    await confirm(messages[0].token);
    await sync(async (_,opts)=>{
      assert.equal(JSON.parse(opts.body).contact.unsubscribed,undefined);
      return Response.json({data:{email,status:'unsubscribed',list_ids:[]}});
    });
    assert.equal((await current()).state.S,'blocked');
    await sync(async (_,opts)=>{
      assert.equal(opts.method,undefined);
      return new Response(null,{status:404});
    });
    assert.equal((await current()).queue,undefined);
    await post();
    assert.equal(messages.length,1);
  });
local('a signed topic withdrawal suppresses delivery without a global unsubscribe',
  async({post,messages,confirm,hook,current})=>{
    await post();
    await confirm(messages[0].token);
    const topics = status=>hook('subscription preferences update',secret,
      {unsubscribed:false,subscription_topics:[{subscription_topic_id:9617,status}]});
    await topics('subscribed');
    assert.equal((await current()).state.S,'active');
    await topics('unsubscribed');
    assert.equal((await current()).state.S,'blocked');
    await topics('subscribed');
    assert.equal((await current()).state.S,'blocked');
  });
local('a withdrawal between request and confirmation wins even before the next worker run',
  async({bridge,save,current,messages,advance,confirm,post})=>{
    await save(true);
    await bridge();
    advance(500);
    await save(false);
    advance(500);
    assert.equal((await confirm(messages[0].token)).statusCode,200);
    await bridge();
    assert.equal((await current()).state.S,'off');
    // A fresh request after that withdrawal can still be confirmed.
    advance(500);
    await post();
    await confirm(messages[1].token);
    await bridge();
    assert.equal((await current()).state.S,'active');
  });
local('member opt-in requires mailbox confirmation. Withdrawal, suspension and spam stay separate from access',
  async({bridge,save,current,messages,advance,confirm,hook,db,directory,sdk,post})=>{
    await save(true);
    await bridge();
    await bridge();
    assert.equal(messages.length,1);
    assert.equal(await current(),undefined);
    advance(1000);
    await save(false);
    await bridge();
    assert.equal((await confirm(messages[0].token)).statusCode,410);
    advance(1000);
    await save(true);
    await bridge();
    advance(1000);
    await confirm(messages[1].token);
    await bridge();
    assert.equal((await current()).state.S,'active');
    advance(1000);
    await save(false,'suspended');
    await bridge();
    assert.equal((await current()).state.S,'off');
    advance(1000);
    await save(true);
    await bridge();
    advance(1000);
    await confirm(messages.at(-1).token);
    await hook('spam');
    await bridge();
    const {Item} = await db.send(new sdk.GetItemCommand({TableName:directory,Key:{id:{S:'member'}}}));
    assert.equal(Item.marketingOptIn.BOOL,false);
    assert.equal(Item.status.S,'active');
    assert.equal(Item.role.S,'member');
  });

const contact = (status,lists=[],topic='subscribed')=>Response.json({data:{email,status,list_ids:lists,
  subscription_topics:[{domain_id:1325086,subscription_topic_id:9617,status:topic}]}});
local('return needs fresh proof, provider clearance and Weekly membership. Replays cannot undo it',
  async({post,confirm,messages,hook,current,sync,advance})=>{
    await post();
    await post();
    await confirm(messages[0].token);
    advance(3600000);
    const original={event_id:'original'};
    await hook('unsubscribe',secret,original);
    const blocked=await current();
    await post();
    assert.match(messages.at(-1).subject,/return/);
    assert.equal((await current()).version.S,blocked.version.S);
    assert.equal((await confirm(messages[1].token)).statusCode,410);
    const token=messages.at(-1).token;
    assert.equal((await confirm(token)).statusCode,200);
    assert.equal((await confirm(token)).statusCode,410);
    for(const [status,topic] of [['unsubscribed','subscribed'],['subscribed','unsubscribed']]){
      await sync(async(_,opts)=>{
        assert.equal(opts.method,undefined);
        return contact(status,[4],topic);
      });
      assert.equal((await current()).state.S,'renewing');
      advance(301000);
    }
    await sync(async(_,opts)=>{
      if (!opts.method) return contact('subscribed',[4]);
      assert.deepEqual(JSON.parse(opts.body),{contact:{email,list_ids_included:[72]}});
      return contact('subscribed',[4,72]);
    });
    await hook('unsubscribe',secret,original);
    assert.equal((await current()).state.S,'active');
    assert.equal((await current()).queue,undefined);
    await hook('unsubscribe');
    assert.equal((await current()).state.S,'blocked');
  });

for (const event of ['spam','bounce']) local('delayed '+event+' overrides an opt-out, even with a pending return',
  async({post,confirm,messages,hook,current,advance})=>{
    await post();
    await confirm(messages[0].token);
    await hook('unsubscribe');
    await post();
    assert.equal(messages.length,2);
    await hook(event);
    assert.equal((await confirm(messages[1].token)).statusCode,410);
    advance(3600000);
    await hook('unsubscribe');
    await post();
    assert.equal(messages.length,2);
    assert.equal((await current()).consentSource.S,'mailtrap-'+event);
  });

local('only an explicit new member preference after withdrawal can ask again. Newer withdrawals cancel it',
  async({post,confirm,messages,hook,current,advance,save,bridge})=>{
    await post();
    await confirm(messages[0].token);
    await hook('subscription preferences update',secret,{subscription_topics:[{subscription_topic_id:44,status:'unsubscribed'}]});
    assert.equal((await current()).state.S,'active');
    await hook('unsubscribe');
    advance(5000);
    await save(true);
    await bridge();
    await bridge();
    assert.equal(messages.length,2);
    advance(5000);
    await save(false);
    await bridge();
    assert.equal((await confirm(messages[1].token)).statusCode,410);
    assert.equal((await current()).state.S,'blocked');
  });

local('fresh rejoin restores only an isolated voluntary unsubscribe, once even if PATCH times out',
  async({post,confirm,messages,hook,current,sync,advance})=>{
    await post();
    await confirm(messages[0].token);
    await hook('unsubscribe');
    advance(2000);
    await post();
    await confirm(messages[1].token);
    const row=await current();
    const data={email,updated_at:Number(row.changedAt.N)-1000,status:'unsubscribed',list_ids:[],
      subscription_topics:[{domain_id:1325086,subscription_topic_id:9617,status:'subscribed'}]};
    for (const unsafe of [{list_ids:[4]}, {updated_at:Number(row.changedAt.N)+1},
      {subscription_topics:[]}, {subscription_topics:[...data.subscription_topics,{subscription_topic_id:42}]}]) {
      await sync(async(_,opts)=>{
        assert.equal(opts.method,undefined);
        return Response.json({data:{...data,...unsafe}});
      });
      advance(301000);
    }
    let writes=0;
    await assert.rejects(sync(async(_,opts)=>{
      if (!opts.method) return Response.json({data});
      assert.deepEqual(JSON.parse(opts.body),{contact:{email,unsubscribed:false}});
      writes++;
      throw Error('Timeout');
    }));
    assert.equal(writes,1);
    assert.ok((await current()).restoreAttemptedAt);
    advance(301000);
    await sync(async(_,opts)=>{
      assert.equal(opts.method,undefined);
      return Response.json({data});
    });
    assert.equal((await current()).state.S,'renewing');
    advance(301000);
    await sync(async(_,opts)=>contact('subscribed',opts.method?[72]:[]));
    assert.equal((await current()).state.S,'active');
  });

local('a hard block between the contact lookup and the one-time restoration prevents the write',
  async({post,confirm,messages,hook,current,sync,advance})=>{
    await post();
    await confirm(messages[0].token);
    await hook('unsubscribe');
    advance(10000);
    await post();
    await confirm(messages[1].token);
    await sync(async(_,opts)=>{
      assert.equal(opts.method,undefined);
      await hook('spam');
      return Response.json({data:{email,updated_at:1800000000000,status:'unsubscribed',list_ids:[],
        subscription_topics:[{domain_id:1325086,subscription_topic_id:9617,status:'subscribed'}]}});
    });
    assert.equal((await current()).consentSource.S,'mailtrap-spam');
  });

local('provider must report a cleared suppression on a separate read before Weekly is restored',
  async({post,confirm,messages,hook,current,sync,advance})=>{
    await post();
    await confirm(messages[0].token);
    await hook('unsubscribe');
    advance(1000);
    await post();
    await confirm(messages[1].token);
    let restored=false;
    await sync(async(_,opts)=>{
      if (!opts.method) return Response.json({data:{email,updated_at:1800000000000,status:'unsubscribed',list_ids:[],
        subscription_topics:[{domain_id:1325086,subscription_topic_id:9617,status:'subscribed'}]}});
      assert.deepEqual(JSON.parse(opts.body),{contact:{email,unsubscribed:false}});
      restored=true;
      return contact('subscribed');
    });
    assert.ok(restored);
    assert.equal((await current()).state.S,'renewing');
    advance(301000);
    await sync(async(_,opts)=>{
      if(!opts.method) return contact('subscribed');
      assert.deepEqual(JSON.parse(opts.body),{contact:{email,list_ids_included:[72]}});
      return contact('subscribed',[72]);
    });
    assert.equal((await current()).state.S,'active');
  });
