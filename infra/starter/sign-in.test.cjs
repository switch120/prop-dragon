'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const template=require('./template.cjs');
test('email linking requires both proofs, keeps the original ledger and cannot recycle a seat',
  {skip:!process.env.PD_LOCAL_DYNAMO},async()=>{
  const sdk=require('@aws-sdk/client-dynamodb');
  const db=new sdk.DynamoDBClient({endpoint:'http://127.0.0.1:'+(process.env.PD_DYNAMO_PORT||48181),
    region:'us-east-1',credentials:{accessKeyId:'local',secretAccessKey:'local'}});
  const env={POOL:'pool',WEB:'web',DESKTOP:'desk',MEMBERS:'Links'+Date.now(),SIGN_IN:'yes'};
  const TableName=env.MEMBERS;
  await db.send(new sdk.CreateTableCommand({TableName,BillingMode:'PAY_PER_REQUEST',
    AttributeDefinitions:[{AttributeName:'id',AttributeType:'S'}],KeySchema:[{AttributeName:'id',KeyType:'HASH'}]}));
  const prepared=[];
  const load=name=>{
    if(name==='@aws-sdk/client-dynamodb')return {...sdk,DynamoDBClient:class{constructor(){return db;}}};
    if(name==='@aws-sdk/client-cognito-identity-provider')return {
      AdminCreateUserCommand:class{constructor(input){this.input=input;}},
      CognitoIdentityProviderClient:class{async send({input}){prepared.push(input);}}};
    return require(name);
  };
  const {link}=new Function('require','process','module',require('node:fs').readFileSync(require.resolve('./sign-in.cjs'),'utf8')+
    ';return module.exports;')(load,{env},{});
  const token={};
  new Function('require','process','exports',template.Resources.Token.Properties.Code.ZipFile)(load,{env},token);
  const {uuid}=require('../community/identity.cjs');
  const read=async key=>(await db.send(new sdk.GetItemCommand({...key,ConsistentRead:true}))).Item;
  const helpers={MEMBERS:TableName,uuid,read,transaction:TransactItems=>db.send(new sdk.TransactWriteItemsCommand({TransactItems})),
    respond:(status,data)=>data,fail:status=>status};
  const id=randomUUID(),email='creator@example.test',alias=randomUUID();
  const original={id,subject:id,userName:'google_123',method:'Google',email};
  const secondary={id:alias,subject:alias,email,userName:email,method:'email'};
  const Key=id=>({id:{S:id}});
  const member={...Key(id),email:{S:email},userName:{S:original.userName},status:{S:'active'},role:{S:'member'},
    plan:{S:'Studio'},marketingOptIn:{BOOL:true}};
  const put=Item=>db.send(new sdk.PutItemCommand({TableName,Item}));
  await put(member);
  const auth_time=Math.floor(Date.now()/1000);
  const start=()=>link(original,{op:'startLink'},{auth_time},helpers);
  const {secret}=await start();
  assert.deepEqual(prepared,[{UserPoolId:'pool',Username:email,MessageAction:'SUPPRESS',UserAttributes:[{Name:'email',Value:email}]}]);
  const nonce=createHash('sha256').update(secret).digest('base64url');
  const finish=(actor=secondary,claims={auth_time,nonce})=>link(actor,{op:'finishLink',member:id,secret},claims,helpers);
  const issue=async()=> (await token.handler({userPoolId:'pool',callerContext:{clientId:'web'},userName:email,
    request:{userAttributes:{email,email_verified:'true',sub:alias}},response:{}})).response.claimsOverrideDetails?.claimsToAddOrOverride;
  assert.equal(await issue(),undefined);
  assert.equal(await finish(original),403);
  assert.equal(await finish(secondary,{auth_time,nonce:'wrong'}),403);
  assert.equal(await finish(secondary,{auth_time:auth_time-800,nonce}),403);
  assert.equal(await finish({...secondary,email:'different@example.test'}),403);
  const other=randomUUID();
  await put({...member,...Key(other)});
  assert.equal(await finish({...secondary,id:other,subject:other}),403);
  const pending=await read({TableName,Key:Key(id)});
  await put({...pending,status:{S:'suspended'}});
  assert.equal(await finish(),403);
  await put(pending);
  assert.deepEqual(await finish(),{linked:true});
  assert.equal(await finish(),403);
  assert.deepEqual(await issue(),{pd_member:id,pd_username:original.userName});
  assert.deepEqual(await read({TableName,Key:Key(id)}),member);
  assert.equal((await read({TableName,Key:Key(alias)})).role,undefined);
});
