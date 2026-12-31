const {test}=require('node:test'),assert=require('node:assert/strict');
const {change}=require('./live.cjs');
test('only committed changes produce minimal, non-recursive hints',()=>{
  const saved={statusCode:200,body:'{}'},r={op:'projectSync',key:'pd-one',action:'commit',changes:[{name:'private'}]};
  assert.deepEqual(change(r,saved),{kind:'assets',key:'pd-one'});
  assert.equal(change(r,{statusCode:409}),undefined);
  assert.equal(change(r,{...saved,body:'{"conflict":true}'}),undefined);
  for(const action of ['put','get','history','list'])assert.equal(change({...r,action},saved),undefined);
  for(const op of ['workspace','creation','gallery','library','account','history'])assert.equal(change({op},saved),undefined);
  for(const op of ['model','concept','duplicate','rollback','revise'])assert.deepEqual(change({op},saved),{kind:'creations'});
  assert.deepEqual(change({op:'saveProject'},saved),{kind:'projects'});
});
test('publish is server only and Cognito subscription must match the complete channel',()=>{
  const {Live,StudioChannel}=require('./template.cjs').Resources;
  const config=Live.Properties.EventConfig;
  assert.deepEqual(config.DefaultPublishAuthModes,[{AuthType:'AWS_IAM'}]);
  assert.deepEqual(config.DefaultSubscribeAuthModes,[{AuthType:'AMAZON_COGNITO_USER_POOLS'}]);
  const handler=new Function('ctx','util',StudioChannel.Properties.CodeHandlers.split('function onSubscribe(ctx) {')[1].split('}')[0]);
  const check=(path,token_use='id')=>handler({identity:{sub:'one',claims:{token_use}},info:{channel:{path}}},{unauthorized(){throw Error('Denied');}});
  check('/studio/one');
  const linked=path=>handler({identity:{sub:'two',claims:{token_use:'id',pd_member:'one'}},
    info:{channel:{path}}},{unauthorized(){throw Error('Denied');}});
  linked('/studio/one');
  assert.throws(()=>linked('/studio/two'));
  for(const path of ['/studio/two','/studio/*','/studio/one/*','/studio/one/'])assert.throws(()=>check(path));
  assert.throws(()=>check('/studio/one','access'));
});
test('standalone Lambda signs a minimal IAM event without installed third-party modules',async()=>{
  const bundle=require('./template.cjs').Resources.Starter.Properties.Code.ZipFile;
  const host='example.appsync-api.us-east-1.amazonaws.com',id='11111111-1111-1111-1111-111111111111';
  const env={AWS_REGION:'us-east-1',AWS_ACCESS_KEY_ID:'fixture',AWS_SECRET_ACCESS_KEY:'fixture',AWS_SESSION_TOKEN:'session',EVENT_HOST:host};
  const load=name=>{
    if(name.endsWith('client-ssm'))return {SSMClient:class{}};
    if(name.endsWith('client-dynamodb'))return {DynamoDBClient:class{}};
    assert.ok(require('node:module').isBuiltin(name),name);return require(name);
  };
  const sent=[];
  const send=async(url,args)=>{
    sent.push({url,...args});return Response.json({successful:[{identifier:'one'}]});
  };
  const result=new Function('require','exports','process','fetch',bundle+';return live;')(load,{}, {...process,env},send);
  assert.equal(await result.publish(id,{kind:'projects'}),1);
  assert.equal(sent[0].url,'https://'+host+'/event');
  assert.match(sent[0].headers.authorization,/^AWS4-HMAC-SHA256 .*us-east-1\/appsync\/aws4_request/);
  assert.deepEqual(JSON.parse(sent[0].body),{channel:'/studio/'+id,events:['{"kind":"projects"}']});
});
