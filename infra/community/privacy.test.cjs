'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

const source=readFileSync(join(__dirname,'privacy.cjs'),'utf8');
const env={MEMBERS:'members',CATALOG:'catalog',ISSUER:'https://issuer.test/pool',OAUTH_CLIENT:'app'};
const sub='11111111-1111-4111-8111-111111111111';
const prior='22222222-2222-4222-8222-222222222222';
const claims={iss:env.ISSUER,aud:env.OAUTH_CLIENT,token_use:'id',sub,
  email:'Owner@example.invalid',email_verified:true,'cognito:username':'Google_123',
  identities:[{providerName:'Google',providerType:'Google',userId:'123'}]};
const token=body=>'Bearer header.'+Buffer.from(JSON.stringify(body)).toString('base64url')+'.fixture';
const S=value=>({S:value});
const active={status:S('active'),email:S('owner@example.invalid'),userName:S('Google_123')};
const pk=S('MEMBER#'+sub);
const key={pk,sk:S('PREFERENCE')};
const pref=(privateOnly,revision)=>({privateOnly:{BOOL:privateOnly},revision:S(revision)});
const ok=(privateOnly,revision)=>({status:200,body:{privateOnly,revision,reuseEnabled:false}});
const denied={status:403,body:{error:'forbidden'}};
const conflict={status:409,body:{error:'revision_conflict'}};
const unavailable={status:503,body:{error:'unavailable'}};
const patch={privateOnly:true,revision:'0'};
const canceled=index=>Object.assign(Error(claims.email),{name:'TransactionCanceledException',
  CancellationReasons:[0,1,2].map(i=>({Code:i===index?'ConditionalCheckFailed':'None',Item:active}))});

// Exercise the actual function without loading AWS credentials or a live SDK.
function fixture(send){
  const calls=[],logs=[],exports={};
  class DynamoDBClient {
    async send(command){calls.push(command);return send(command);}
  }
  class TransactGetItemsCommand{constructor(input){this.read=input.TransactItems;}}
  class TransactWriteItemsCommand{constructor(input){this.write=input.TransactItems;this.token=input.ClientRequestToken;}}
  const sdk={DynamoDBClient,TransactGetItemsCommand,TransactWriteItemsCommand};
  const logger=new Proxy({},{get:()=>((...args)=>logs.push(args))});
  new Function('require','exports','process','console',source)(name=>{
    if(name==='./identity.cjs'){
      const module={};
      new Function('module','process',readFileSync(join(__dirname,'identity.cjs'),'utf8'))(module,{env});
      return module.exports;
    }
    if(name==='node:crypto')return require(name);
    assert.equal(name,'@aws-sdk/client-dynamodb');return sdk;
  },exports,{env},logger);
  async function call(data,overrides={},raw=claims){
    const response=await exports.handler({
      routeKey:data===undefined?'GET /me/generation':'PATCH /me/generation',
      requestContext:{authorizer:{jwt:{claims:{...claims,email_verified:'true',identities:'[flattened]'}}}},
      headers:{authorization:token(raw)},body:JSON.stringify(data),...overrides
    });
    assert.deepEqual(response.headers,{'content-type':'application/json','cache-control':'no-store'});
    assert.deepEqual(logs,[]);
    return {status:response.statusCode,body:JSON.parse(response.body)};
  }
  return {call,calls};
}

test('both routes require matching Gateway and Google-backed Cognito ID claims before storage access',async()=>{
  const {call,calls}=fixture();
  for(const data of [undefined,patch]){
    for(const bad of [{iss:'wrong'},{aud:'wrong'},{sub:'invalid'},{email_verified:'false'},
      {email:'malformed'},{token_use:'access'},{'cognito:username':'local_123'}]){
      const raw={...claims,...bad};
      assert.deepEqual(await call(data,{requestContext:{authorizer:{jwt:{claims:raw}}}},raw),denied);
    }
    for(const delta of [{sub:prior},{email:'other@example.invalid'},{email_verified:false},{identities:[]},
      {identities:[{...claims.identities[0],userId:'456'}]},{identities:[{...claims.identities[0],providerType:'Other'}]}]){
      assert.deepEqual(await call(data,{}, {...claims,...delta}),denied);
    }
    for(const headers of [{},{authorization:'Bearer a.b.c'},{authorization:token(claims)+','+token(claims)}]){
      assert.deepEqual(await call(data,{headers}),denied);
    }
    assert.deepEqual(await call(data,{requestContext:{}}),denied);
  }
  assert.equal(calls.length,0);
});

test('GET reads only the caller and their preference in a single snapshot and omits all private identifiers',async()=>{
  let preference;
  const {call,calls}=fixture(()=>({Responses:[{Item:{...active,role:S('global-admin')}},{Item:preference}]}));
  assert.deepEqual(await call(undefined,{queryStringParameters:{id:prior}}),ok(false,'0'));
  assert.deepEqual(calls[0].read,[
    {Get:{TableName:env.MEMBERS,Key:{id:S(sub)},ProjectionExpression:'#s,email,userName',
      ExpressionAttributeNames:{'#s':'status'}}},
    {Get:{TableName:env.CATALOG,Key:key,ProjectionExpression:'privateOnly,revision'}}
  ]);
  preference={...pref(true,prior),...key,updatedAt:S('sensitive'),reuseEnabled:{BOOL:true}};
  assert.deepEqual(await call(),ok(true,prior));
});

test('GET blocks absent, suspended or mismatched members and fails closed for damaged preferences',async()=>{
  for(const member of [undefined,{...active,status:S('suspended')},{...active,email:S('changed@example.invalid')},
    {...active,userName:S('google_456')}]){
    assert.deepEqual(await fixture(()=>({Responses:[{Item:member},{Item:pref(true,prior)}]})).call(),denied);
  }
  for(const row of [{},pref('true',prior),pref(false,'0'),pref(false,'invalid')]){
    assert.deepEqual(await fixture(()=>({Responses:[{Item:active},{Item:row}]})).call(),unavailable);
  }
});

test('PATCH accepts only a boolean veto and a valid expected revision, with no grant or identity fields',async()=>{
  const {call,calls}=fixture();
  const invalid={status:400,body:{error:'invalid_request'}};
  for(const data of [null,[],{},false,{privateOnly:true},{revision:'0'},{...patch,revision:0},
    {...patch,revision:'bad'},{...patch,privateOnly:'false'},{...patch,privateOnly:1},{...patch,privateOnly:null},
    ...['id','sub','ownerId','role','grant','reuse','reuseEnabled','marketingOptIn','__proto__'].map(k=>({...patch,[k]:true}))]){
    assert.deepEqual(await call(data),invalid);
  }
  for(const overrides of [{body:undefined},{body:'{'},{body:' '.repeat(257)+JSON.stringify(patch)},{isBase64Encoded:true}]){
    assert.deepEqual(await call(patch,overrides),invalid);
  }
  assert.deepEqual(await call(patch,{routeKey:'POST /me/generation'}),{status:404,body:{error:'not_found'}});
  assert.equal(calls.length,0);
});

test('PATCH atomically checks active membership, sets the veto and appends an audit event without creating consent',async()=>{
  const {call,calls}=fixture(()=>({}));
  let previous='0';
  for(const value of [true,false,false]){
    const result=await call({privateOnly:value,revision:previous});
    const {write,token}=calls.at(-1);
    assert.match(token,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
    assert.notEqual(token,previous);
    assert.deepEqual(result,ok(value,token));
    const updatedAt=write[1].Put.Item.updatedAt;
    assert.equal(new Date(updatedAt.S).toISOString(),updatedAt.S);
    const values={...pref(value,token),updatedAt};
    const guard=previous==='0'?{ConditionExpression:'attribute_not_exists(pk)'}:
      {ConditionExpression:'revision = :prior',ExpressionAttributeValues:{':prior':S(previous)}};
    assert.deepEqual(write,[
      {ConditionCheck:{TableName:env.MEMBERS,Key:{id:S(sub)},
        ConditionExpression:'#s = :s AND email = :email AND userName = :username',
        ExpressionAttributeNames:{'#s':'status'},ExpressionAttributeValues:{
          ':s':active.status,':email':active.email,':username':active.userName}}},
      {Put:{TableName:env.CATALOG,Item:{...key,...values},...guard}},
      {Put:{TableName:env.CATALOG,Item:{pk,sk:S('PRIVACY#'+updatedAt.S+'#'+token),...values},
        ConditionExpression:'attribute_not_exists(pk)'}}
    ]);
    previous=token;
  }
  assert.equal(calls.length,3);
});

test('two writers racing from the same revision cannot overwrite each other or replay a stale create',async()=>{
  let stored;
  const {call}=fixture(({write,read})=>{
    if(read)return {Responses:[{Item:active},{Item:stored}]};
    const request=write[1].Put;
    const expected=request.ExpressionAttributeValues?.[':prior'].S;
    if(stored?.revision.S!==expected)throw canceled(1);
    stored=request.Item;
    return {};
  });
  const start=await call(patch);
  assert.deepEqual(await call({...patch,privateOnly:false}),conflict);
  const revision=start.body.revision;
  const duel=await Promise.all([call({privateOnly:true,revision}),call({privateOnly:false,revision})]);
  assert.deepEqual(duel.map(r=>r.status).sort(),[200,409]);
  assert.deepEqual(duel.find(r=>r.status===409),conflict);
  assert.deepEqual(await call(),duel.find(r=>r.status===200));
  assert.deepEqual(await call({privateOnly:false,revision}),conflict);
});

test('membership races are forbidden and storage errors never expose records or request details',async()=>{
  for(const [problem,answer] of [[canceled(0),denied],[canceled(1),conflict],[canceled(2),unavailable],
    [Object.assign(Error(token(claims)),{name:'TransactionCanceledException'}),unavailable]]){
    assert.deepEqual(await fixture(()=>{throw problem;}).call(patch),answer);
  }
  const {call}=fixture(()=>{throw Object.assign(Error(token(claims)),{Item:active});});
  assert.deepEqual(await call(),unavailable);
  assert.deepEqual(await call(patch),unavailable);
});
