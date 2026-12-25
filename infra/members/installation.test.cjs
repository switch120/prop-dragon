'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {prepare,signer}=require('../../desktop/installation.cjs');
const {Resources}=require('../community/template.cjs');
const members=require('./template.cjs');
const source=members.split('        ZipFile: |\n')[1].split('\n      Handler:')[0].replace(/^ {10}/gm,'');
const store={isAsyncEncryptionAvailable:async()=>true,encryptStringAsync:async s=>Buffer.from(s),
  decryptStringAsync:async b=>({result:b.toString()})};

test('each deployed API requires a fresh enrolled proof covering host, path, query, token, method and body',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'pd-install-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const pub=await prepare(dir,store);
  assert.equal(pub.length,59);
  assert.equal(await prepare(dir,store),pub);
  const sign=signer(dir,store);
  assert.match(members,/Handler: index.protectedHandler/);
  for(const name of ['Privacy','Usage']){
    const props=Resources[name].Properties;
    assert.equal(props.Handler,'index.protectedHandler');
    assert.deepEqual(props.Environment.Variables.DESKTOP_KEYS,{Ref:'DesktopKeys'});
    assert.deepEqual(props.Environment.Variables.PROOFS,{Ref:'ProofTable'});
  }
  for(const code of [source,Resources.Privacy.Properties.Code.ZipFile,Resources.Usage.Properties.Code.ZipFile]){
    const seen=new Set(),env={DESKTOP_KEYS:pub,PROOFS:'fixture'};
    class DynamoDBClient{async send({input}){
      assert.equal(input.TableName,'fixture');
      assert.equal(input.ConditionExpression,'attribute_not_exists(id)');
      const id=input.Key.id.S;
      if(seen.has(id))throw Object.assign(Error(),{name:'ConditionalCheckFailedException'});
      seen.add(id);
    }}
    const sdk={DynamoDBClient,UpdateItemCommand:class{constructor(input){this.input=input;}}};
    const handler={};
    new Function('require','exports','process',code)(name=>name==='node:crypto'?require(name):sdk,handler,{env});
    handler.handler=async()=>({statusCode:200});
    const check=async(event,status)=>assert.equal((await handler.protectedHandler(event)).statusCode,status);
    const authorization='Bearer fixture',domainName='example.execute-api.us-east-1.amazonaws.com';
    const url='https://'+domainName+'/me?cursor=aaa';
    const event={body:'{}',headers:{authorization},rawPath:'/me',rawQueryString:'cursor=aaa',requestContext:{domainName,http:{method:'PATCH'}}};
    await check(event,403);
    const proof=await sign(url,'PATCH',authorization,event.body);
    event.headers['x-prop-installation']=proof;
    for(const change of [{rawPath:'/admin'},{rawQueryString:'cursor=b'},{body:'{"other":1}'},{isBase64Encoded:true},
      {headers:{...event.headers,authorization:'Bearer other'}},{requestContext:{domainName,http:{method:'GET'}}},
      {requestContext:{...event.requestContext,domainName:'other'}}])await check({...event,...change},403);
    env.DESKTOP_KEYS='unknown';
    await check(event,403);
    env.DESKTOP_KEYS=pub;
    assert.equal(seen.size,0);
    await check(event,200);
    await check(event,403);
  }
});
