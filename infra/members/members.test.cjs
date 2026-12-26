'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {bootstrap}=require('./bootstrap.cjs');

const template=require('./template.cjs');
const js=template.split('        ZipFile: |\n')[1].split('\n      Handler:')[0].replace(/^ {10}/gm,'');
const env={TABLE:'pilot',ISSUER:'https://issuer.test/pool',OAUTH_CLIENT:'client'};
const subject='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const email='test@example.invalid';
const identities=[{providerName:'Google',providerType:'Google',userId:'123'}];
const user={iss:env.ISSUER,aud:env.OAUTH_CLIENT,token_use:'id',sub:subject,email,
  email_verified:'true','cognito:username':'google_123',identities};
const bearer=raw=>'Bearer header.'+Buffer.from(JSON.stringify(raw)).toString('base64url')+'.fixture';
const S=v=>({S:v});
const member={id:S(subject),email:S(email),role:S('member'),plan:S('Community'),status:S('active'),
  createdAt:S('2026-01-01'),lastSeenAt:S('2026-01-02'),userName:S('google_123')};
const admin={...member,role:S('global-admin')};
const preferences={displayName:S('Sky'),studioName:S('Sun'),notifyReviews:{BOOL:false}};

// Exercise the exact inline function. The mock captures DynamoDB requests
// without any live AWS clients, credentials or external services.
function fixture(...answers){
  const calls=[],exports={};
  class DynamoDBClient {
    async send(action) {
      calls.push(action);
      const value=answers.shift();
      if (!value) throw Error('unexpected operation');
      if(value instanceof Error)throw value;
      return value;
    }
  }
  const sdk={DynamoDBClient};
  for (const name of ['UpdateItem','Scan','GetItem','TransactWriteItems']){
    sdk[name+'Command']=class {constructor(input){this.name=name;this.input=input;}};
  }
  new Function('require','exports','process',js)(lib=>{
    if(lib==='node:crypto')return require(lib);
    assert.equal(lib,'@aws-sdk/client-dynamodb');return sdk;
  },exports,{env});
  async function call(routeKey='GET /me',patch,claims={},extra={}){
    const response=await exports.handler({routeKey,requestContext:{authorizer:{jwt:{claims:{...user,...claims}}}},
      headers:{authorization:bearer({...user,...claims})},body:JSON.stringify(patch),...extra});
    assert.equal(response.headers['cache-control'],'no-store');
    return {status:response.statusCode,...JSON.parse(response.body)};
  }
  return {call,calls};
}

test('every HTTP route requires our Cognito authorizer and no bootstrap route exists',()=>{
  assert.equal((template.match(/Type: AWS::ApiGatewayV2::Route\n/g)||[]).length,4);
  assert.equal((template.match(/AuthorizationType: JWT\n      AuthorizerId: !Ref MemberAuth/g)||[]).length,4);
  assert.match(template,/Audience: \[!Ref ClientId\]/);
  assert.doesNotMatch(template,/dynamodb:(?:\*|DeleteItem|PutItem)|RouteKey: [^\n]*(?:bootstrap|owner)/);
});

test('rejects missing, unverified, non-Google and wrong audience identities before DynamoDB',async()=>{
  const {call,calls}=fixture();
  for (const bad of [{email_verified:false},{email_verified:'false'},{iss:'bad'},{aud:'bad'},{sub:'x'},
    {token_use:'access'},{'cognito:username':'native'},{identities:[]},{identities:[{providerName:'GoogleX'}]},
    {identities:[{...identities[0],userId:'789'}]}]){
    assert.equal((await call('GET /me',null,bad)).status,401);
  }
  assert.equal((await call('GET /me',null,{}, {requestContext:{},headers:{role:'global-admin'}})).status,401);
  for (const authorization of [undefined,'Bearer malformed',bearer(user)+','+bearer(user),bearer({...user,sub:other})]){
    assert.equal((await call('GET /me',null,{}, {headers:{authorization}})).status,401);
  }
  assert.equal(calls.length,0);
});

test('GET /me handles common Gateway claim shapes, defaults only once and exposes no internal fields',async()=>{
  for (const shape of [identities,JSON.stringify(identities),'[{userId=123, providerName=Google, primary=true}]']){
    const {call,calls}=fixture({Attributes:member});
    const result=await call('GET /me',{role:'global-admin'},{identities:shape,email_verified:true},
      {headers:{authorization:bearer(user)}});
    assert.equal(result.status,200);
    assert.equal(result.member.marketingOptIn,false);
    assert.equal(result.member.marketingUpdatedAt,null);
    assert.equal(result.member.displayName,'');
    assert.equal(result.member.studioName,'');
    assert.equal(result.member.notifyReviews,true);
    assert.equal(result.member.role,'member');
    assert.ok(!('userName' in result.member));
    const req=calls[0].input;
    assert.deepEqual(req.Key,{id:S(subject)});
    assert.equal(req.ExpressionAttributeValues[':defaultRole'].S,'member');
    assert.equal(req.ExpressionAttributeValues[':off'].BOOL,false);
    for(const name of ['#role','#status','#plan','marketingOptIn']) assert.ok(req.UpdateExpression.includes(name+'=if_not_exists('));
    assert.doesNotMatch(req.UpdateExpression,/displayName|studioName|notifyReviews/);
    assert.equal(req.ConditionExpression,'#status = :active AND email = :email AND userName = :username');
  }
});

test('marketing decisions remain separate from settings, with source and time',async()=>{
  const saved={...member,...preferences};
  const {call,calls}=fixture({Attributes:saved},{Attributes:saved});
  for(const patch of [null,{}, {marketingOptIn:'yes'}, {marketingOptIn:true,plan:'Studio'}, {role:'global-admin'},
    {marketingOptIn:false,displayName:''},{notifyReviews:true,marketingOptIn:true}]){
    assert.equal((await call('PATCH /me',patch)).status,400);
  }
  assert.equal(calls.length,0);
  for(const choice of [true,false]){
    const result=await call('PATCH /me',{marketingOptIn:choice});
    assert.equal(result.status,200);
    assert.equal(result.member.notifyReviews,false);
    assert.equal(result.member.displayName,'Sky');
    const req=calls.at(-1).input;
    assert.doesNotMatch(req.UpdateExpression,/displayName|studioName|notifyReviews/);
    assert.equal(req.ExpressionAttributeValues[':choice'].BOOL,choice);
    assert.equal(req.ExpressionAttributeValues[':source'].S,'desktop-updates-v1');
    assert.ok(Date.parse(req.ExpressionAttributeValues[':now'].S));
    assert.doesNotMatch(req.ConditionExpression,/attribute_not_exists/);
    assert.deepEqual(req.Key,{id:S(subject)});
  }
});

test('personal settings update only specified fields on the existing active caller and persist on login',async()=>{
  const saved={...member,...preferences,marketingOptIn:{BOOL:true},marketingUpdatedAt:S('2026-01-02')};
  const {call,calls}=fixture({Attributes:saved},{Attributes:saved},{Attributes:{...saved,studioName:S('')}});
  const patch={displayName:'  Sky  ',studioName:'\u3000Sun ',notifyReviews:false};
  const result=await call('PATCH /me',patch);
  assert.equal(result.status,200);
  assert.equal(result.member.displayName,'Sky');
  assert.equal(result.member.studioName,'Sun');
  assert.equal(result.member.notifyReviews,false);
  assert.equal(result.member.marketingOptIn,true);
  assert.equal(result.member.marketingUpdatedAt,'2026-01-02');
  const req=calls[0].input;
  assert.deepEqual(req.Key,{id:S(subject)});
  assert.equal(req.ConditionExpression,'#status = :active AND email = :email AND userName = :username');
  assert.equal(req.UpdateExpression,'SET #displayName=:displayName, #studioName=:studioName, #notifyReviews=:notifyReviews');
  assert.deepEqual(req.ExpressionAttributeNames,{'#status':'status','#displayName':'displayName',
    '#studioName':'studioName','#notifyReviews':'notifyReviews'});
  assert.deepEqual(req.ExpressionAttributeValues,{':active':S('active'),':username':member.userName,':email':member.email,
    ':displayName':S('Sky'),':studioName':S('Sun'),':notifyReviews':{BOOL:false}});
  assert.deepEqual(await call('GET /me'),result);
  const cleared=await call('PATCH /me',{studioName:'   '});
  assert.equal(cleared.member.studioName,'');
  assert.equal(cleared.member.notifyReviews,false);
  assert.equal(calls[2].input.UpdateExpression,'SET #studioName=:studioName');
  assert.deepEqual(calls[2].input.ExpressionAttributeValues[':studioName'],S(''));
});

test('names accept their full trimmed Unicode limits including JSON-escaped astral characters',async()=>{
  const {call,calls}=fixture({Attributes:member},{Attributes:member});
  const body='{"displayName":" '+'\\ud83d\\udc32'.repeat(60)+' ","studioName":"'+
    '\\ud83d\\udc32'.repeat(80)+'"}';
  assert.equal((await call('PATCH /me',null,{}, {body})).status,200);
  assert.equal(calls[0].input.ExpressionAttributeValues[':displayName'].S,'🐲'.repeat(60));
  assert.equal(calls[0].input.ExpressionAttributeValues[':studioName'].S,'🐲'.repeat(80));
  assert.equal((await call('PATCH /me',{displayName:'',notifyReviews:true})).status,200);
  assert.equal(calls[1].input.ExpressionAttributeValues[':displayName'].S,'');
  assert.equal(calls[1].input.ExpressionAttributeValues[':notifyReviews'].BOOL,true);
});

test('invalid settings, attempted identity changes and control characters fail before any database call',async()=>{
  const {call,calls}=fixture();
  for(const patch of [[],false,'invalid',{displayName:123},{studioName:null},{displayName:{}},{notifyReviews:'false'},
    {notifyReviews:1},{displayName:'🐲'.repeat(61)},{studioName:'a'.repeat(81)},{displayName:'bad\n'},
    {studioName:'a\u0000b'},{displayName:'\u007f'},{studioName:'\u009f'},{displayName:'\ud83d'},
    ...['plan','role','id','status','email','userName','lastSeenAt','createdAt','marketingSource','marketingUpdatedAt',
      'constructor','__proto__'].map(field=>({notifyReviews:true,[field]:'x'}))]){
    assert.equal((await call('PATCH /me',patch)).status,400,JSON.stringify(patch));
  }
  assert.equal(calls.length,0);
});

test('suspension and identity mismatch cannot become active accounts through a new login',async()=>{
  for (const [status,error] of [['suspended','suspended'],['active','identity_mismatch']]){
    const denied=Object.assign(Error(email),{name:'ConditionalCheckFailedException',Item:{...member,status:S(status)}});
    assert.deepEqual(await fixture(denied).call(),{status:403,error});
  }
  assert.deepEqual(await fixture(Error(email)).call(),{status:503,error:'unavailable'});
});

test('the directory requires a current admin record, even with fabricated group claims',async()=>{
  for(const row of [member,{...admin,status:S('suspended')},{...admin,userName:S('google_321')},undefined]){
    const {call,calls}=fixture({Item:row});
    assert.equal((await call('GET /admin/members',null,{'cognito:groups':['global-admin']})).status,403);
    assert.equal(calls.length,1);
    assert.equal(calls[0].input.ConsistentRead,true);
  }
});

test('admin list is bounded and excludes preferences and the bootstrap marker, with validated continuation',async()=>{
  const {call,calls}=fixture({Item:admin},{Items:[member,{...member,...preferences,id:S(other)}],LastEvaluatedKey:{id:S(other)}},
    {Item:admin},{Items:[]},{Item:admin});
  const first=await call('GET /admin/members');
  assert.equal(first.members[0].id,subject);
  for(const row of first.members) for(const field of Object.keys(preferences)) assert.ok(!(field in row));
  assert.equal(calls[1].input.Limit,50);
  assert.match(calls[1].input.FilterExpression,/attribute_exists/);
  const next=cursor=>call('GET /admin/members',null,{}, {queryStringParameters:{cursor}});
  assert.equal((await next(first.cursor)).cursor,null);
  assert.deepEqual(calls[3].input.ExclusiveStartKey,{id:S(other)});
  assert.equal((await next('bad cursor')).status,400);
  assert.equal(calls.length,5);
});

test('admin cannot edit self, role, identity, consent, unknown statuses or arbitrary plans',async()=>{
  for (const [id,patch] of [[subject,{status:'suspended'}],[other,{role:'global-admin'}],[other,{marketingOptIn:true}],
    [other,{displayName:'x'}],[other,{studioName:'x'}],[other,{notifyReviews:false}],
    [other,{plan:'custom'}],[other,{plan:'Studio',id:other}],[other,{status:'deleted'}],['!owner',{status:'active'}]]){
    const {call,calls}=fixture({Item:admin});
    assert.equal((await call('PATCH /admin/members/{id}',patch,{}, {pathParameters:{id}})).status,400);
    assert.equal(calls.length,1);
  }
});

test('admin mutation checks both live records atomically and returns current saved details',async()=>{
  const change={plan:'Creator',status:'suspended'};
  const saved={...member,...preferences,id:S(other),plan:S(change.plan),status:S(change.status)};
  const {call,calls}=fixture({Item:admin},{},{Item:saved});
  const modify=fn=>fn('PATCH /admin/members/{id}',change,{}, {pathParameters:{id:other}});
  const result=await modify(call);
  assert.equal(result.member.status,'suspended');
  for(const field of Object.keys(preferences)) assert.ok(!(field in result.member));
  const [{ConditionCheck:check},{Update:update}]=calls[1].input.TransactItems;
  assert.deepEqual(check.Key,{id:S(subject)});
  assert.match(check.ConditionExpression,/#role=:admin/);
  assert.match(check.ConditionExpression,/#status = :active/);
  assert.deepEqual(update.Key,{id:S(other)});
  assert.equal(update.ConditionExpression,'#role=:member');
  assert.equal(update.ExpressionAttributeValues[':member'].S,'member');
  assert.equal(calls[2].input.ConsistentRead,true);
  const conflict=Object.assign(Error(email),{name:'TransactionCanceledException'});
  assert.equal((await modify(fixture({Item:admin},conflict).call)).status,409);
});

const config={account:'123456789012',profile:'example',region:'us-east-1',stack:'pilot',subject,email};
function cloud(overrides={}){
  const calls=[];
  const output={TableName:'pilot',UserPoolId:'us-east-1_pilot'};
  const attrs={sub:subject,email,email_verified:'true',identities:JSON.stringify(identities)};
  const replies={
    'get-caller-identity':{Account:config.account,Arn:'operator'},
    'describe-stacks':{Stacks:[{Outputs:Object.entries(output).map(([OutputKey,OutputValue])=>({OutputKey,OutputValue}))}]},
    'get-item':{Item:member},
    'admin-get-user':{Enabled:true,Username:'google_123',UserStatus:'EXTERNAL_PROVIDER',
      UserAttributes:Object.entries(attrs).map(([Name,Value])=>({Name,Value}))},
    'transact-write-items':{},...overrides
  };
  function aws(service,action,payload){
    calls.push({service,action,payload});
    if(action==='transact-write-items')replies['get-item']={Item:admin};
    return replies[action];
  }
  return {calls,aws};
}

test('operator bootstrap atomically guards a single owner and exact active member',()=>{
  const {calls,aws}=cloud();
  bootstrap(config,aws);
  const writes=calls.find(c=>c.action==='transact-write-items').payload.TransactItems;
  assert.equal(writes[0].Put.Item.id.S,'!owner');
  assert.equal(writes[0].Put.ConditionExpression,'attribute_not_exists(id)');
  assert.deepEqual(writes[1].Update.Key,{id:S(subject)});
  assert.match(writes[1].Update.ConditionExpression,/#role=:member AND #status=:active AND email=:email AND userName=:username/);
  assert.equal(writes[1].Update.ExpressionAttributeValues[':admin'].S,'global-admin');
  assert.equal(calls.at(-1).action,'get-item');
});

test('bootstrap fails closed on wrong account, subject, address, Cognito status or missing row',()=>{
  for(const [args,replies] of [[{account:'999999999999'},{}],[{email:'other@example.invalid'},{}],[{subject:other},{}],
    [{},{'admin-get-user':{Enabled:false,UserAttributes:[]}}],[{},{'get-item':{}}],[{},{'get-item':{Item:admin}}]]){
    const {calls,aws}=cloud(replies);
    assert.throws(()=>bootstrap({...config,...args},aws));
    assert.ok(!calls.some(c=>c.action==='transact-write-items'));
  }
});

test('first Desktop membership requires a claim against the shared email and admission rows',async()=>{
  const absent=Object.assign(Error(),{name:'ConditionalCheckFailedException'});
  const denied=Object.assign(Error(),{name:'TransactionCanceledException',CancellationReasons:[{Code:'ConditionalCheckFailed'}]});
  assert.deepEqual(await fixture(absent,denied,{}).call(),{status:403,error:'invitation_required'});
  const {call,calls}=fixture(absent,{},{Attributes:member});
  assert.equal((await call()).status,200);
  const [gate,claim,create]=calls[1].input.TransactItems;
  assert.equal(gate.ConditionCheck.Key.id.S,'!admission');
  assert.equal(claim.Update.Key.id.S,require('../admission.cjs').inviteKey(email));
  assert.equal(claim.Update.ExpressionAttributeValues[':id'].S,subject);
  assert.equal(create.Update.ConditionExpression,'attribute_not_exists(id)');
});

test('only verified native and matching Apple identities may enter the same admission gate',async()=>{
  const native={'cognito:username':email,identities:undefined};
  const apple={'cognito:username':'signinwithapple_abc.12',identities:[
    {providerName:'SignInWithApple',providerType:'SignInWithApple',userId:'abc.12'}]};
  for(const claims of [native,apple]){
    const {call,calls}=fixture({Attributes:member});
    assert.equal((await call('GET /me',null,{...claims,email_verified:false})).status,401);
    assert.equal((await call('GET /me',null,{...claims,email:'another@example.test','cognito:username':email})).status,401);
    assert.equal((await call('GET /me',null,{...claims,pd_member:other})).status,401);
    assert.equal(calls.length,0);
    assert.equal((await call('GET /me',null,{...claims,sub:other,pd_member:subject,pd_username:'google_123'})).status,200);
    assert.equal(calls[0].input.Key.id.S,subject);
    assert.equal(calls[0].input.ExpressionAttributeValues[':username'].S,'google_123');
  }
});
