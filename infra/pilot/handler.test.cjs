const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const template=require('./template.cjs')(),code=template.Resources.Backend.Properties.Code.ZipFile;
const OWNER=crypto.randomUUID(),ORIGIN='https://propdragon.app',ISSUER='test';
function fixture(role='global-admin',status='active'){
 const state=new Map(),files=new Map();
 class Command{constructor(input){this.input=input}}
 class DynamoDBClient{
  async send({input:r}){
   if(r.TableName==='members')return {Item:{email:{S:'demo@example.org'},userName:{S:'Google_123'},status:{S:status},role:{S:role},plan:{S:'Community'}}};
   if(r.Item){state.set(r.Item.id.S,r.Item);return {};}
   const Item=state.get(r.Key.id.S);
   if(r.UpdateExpression){if(!Item)throw Error();Item.grantCode=r.ExpressionAttributeValues[':code'];}
   return {Item};
  }
 }
 class S3Client{async send({input:r}){
  if(r.Body){files.set(r.Key,r.Body);return;}
  if(r.Key&&files.has(r.Key))return {Body:{transformToByteArray:async()=>files.get(r.Key)}};
  throw Error();
 }}
 class SSMClient{async send(){return {Parameter:{Value:'{"client_id":"client"}'}}}}
 const mock=k=>k.startsWith('@aws-sdk/')?new Proxy({DynamoDBClient,S3Client,SSMClient},{get:(o,k)=>o[k]||Command}):require(k);
 const out={};
 new Function('exports','require','process','fetch',code)(out,mock,{env:{ORIGIN,OWNER,ISSUER,WEB:'web',DESKTOP:'desktop',MEMBERS:'members',STATE:'state'}},
   async()=>({ok:true,json:()=>({access_token:'fake',scope:'https://www.googleapis.com/auth/drive.readonly',expires_in:3600})}));
 return async(body,c={},routeKey='POST /sync',origin=ORIGIN)=>{
   const claims={iss:ISSUER,sub:OWNER,aud:'web',token_use:'id',email_verified:true,email:'demo@example.org',
     'cognito:username':'Google_123',identities:[{providerName:'Google',providerType:'Google',userId:'123'}],...c};
   const authorization='Bearer header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.signature';
   const res=await out.entry({routeKey,headers:{origin,authorization},requestContext:{authorizer:{jwt:{claims}}},body:JSON.stringify(body)});
   return {status:res.statusCode,...JSON.parse(res.body)};
 };
}
test('pilot requires the verified owner and a signed installation for Desktop',async()=>{
 const api=fixture();
 for(const c of [{aud:'desktop'},{aud:'other'},{token_use:'access'},{sub:crypto.randomUUID()},{email_verified:'false'}])
   assert.equal((await api({op:'list'},c)).status,403);
 assert.equal((await api({op:'list'})).status,200);
});
test('private catalog isolates projects, reserves once and meters each read',async()=>{
 const api=fixture(),bytes=Buffer.alloc(80);
 bytes.write('glTF');bytes.writeUint32LE(2,4);bytes.writeUint32LE(bytes.length,8);
 const project=(await api({op:'create',name:'Harbor'})).projects[0].id;
 const begin={op:'begin',project,sha:crypto.createHash('sha256').update(bytes).digest('base64url'),name:'Test.glb',size:bytes.length};
 const file=(await api(begin)).id;
 assert.equal((await api(begin)).status,409);
 const read={op:'read',project,file,n:0};
 assert.equal((await api(read)).status,400);
 const write={...read,op:'write',bytes:bytes.toString('base64')};
 assert.equal((await api(write)).status,200);
 assert.equal((await api(write)).status,400);
 assert.equal((await api({...read,project:crypto.randomUUID()})).status,404);
 assert.equal((await api(read)).bytes,write.bytes);
 assert.equal((await api(read)).bytes,write.bytes);
 assert.equal((await api({op:'list'})).usage.download,160);
 assert.equal((await api({...read,op:'remove'})).usage.stored,0);
 assert.equal((await api(read)).status,404);
});
test('Drive consent belongs to one active member and grants no legacy storage access',async()=>{
 const api=fixture('member'),user={sub:crypto.randomUUID()};
 const verifier=crypto.randomBytes(32).toString('base64url');
 const challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 assert.equal((await fixture('member','disabled')({op:'driveStart',challenge},user)).status,403);
 assert.equal((await api({op:'list'},user)).status,403);
 const {state,status}=await api({op:'driveStart',challenge},user);
 assert.equal(status,200);
 await api({state,code:'sample'}, {}, 'POST /callback');
 const finish={op:'driveFinish',state,verifier};
 assert.equal((await api(finish,{sub:crypto.randomUUID()})).status,403);
 assert.equal((await api(finish,user)).access,'fake');
 assert.equal((await api({op:'create',name:'test'},user)).status,403);
});
test('Drive callback is code only, verifier required for exchange',async()=>{
 const api=fixture(),verifier=crypto.randomBytes(32).toString('base64url');
 const challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 const {state,url}=await api({op:'driveStart',challenge});
 const consent=new URL(url);
 assert.equal(consent.origin,'https://accounts.google.com');
 assert.equal(consent.searchParams.get('code_challenge'),challenge);
 assert.equal(consent.searchParams.get('scope'),'https://www.googleapis.com/auth/drive.readonly');
 assert.equal(consent.searchParams.get('access_type'),'online');
 assert.equal(consent.searchParams.get('redirect_uri'),ORIGIN+'/drive.html');
 assert.equal((await api({op:'driveFinish',state,verifier})).waiting,true);
 const cb=await api({state,code:'sample'}, {}, 'POST /callback');
 assert.deepEqual(cb,{status:200,ok:true});
 assert.equal((await api({op:'driveFinish',state,verifier:challenge})).status,403);
 assert.equal((await api({op:'driveFinish',state,verifier})).access,'fake');
});

test('conditional catalog reflects creates, upload progress and removal without transfer costs',async()=>{
 const api=fixture();
 const initial=await api({op:'list'});
 assert.ok(initial.version);
 assert.deepEqual(await api({op:'list',version:initial.version}),{status:200,unchanged:true});
 const created=await api({op:'create',name:'Soundstage'});
 const project=created.projects[0].id;
 const check=version=>api({op:'list',version});
 assert.equal((await check(initial.version)).version,created.version);
 const bytes=Buffer.alloc(64);
 bytes.write('RIFF');bytes.write('WAVE',8);
 const begin={op:'begin',project,name:'Sample.WAV',size:bytes.length,sha:crypto.createHash('sha256').update(bytes).digest('base64url')};
 assert.equal((await api({...begin,name:'script.js'})).status,400);
 assert.equal((await api({...begin,size:21*2**20})).status,400);
 const file=(await api(begin)).id,part={file,project,n:0};
 const waiting=await check(created.version);
 assert.equal(waiting.projects[0].files[0].done,false);
 assert.equal((await api({...part,op:'write',bytes:Buffer.alloc(64).toString('base64')})).status,400);
 assert.equal((await api({...part,op:'write',bytes:bytes.toString('base64')})).status,200);
 const ready=await check(waiting.version);
 assert.equal(ready.projects[0].files[0].done,true);
 assert.equal((await check(ready.version)).unchanged,true);
 assert.equal(ready.usage.operations,1);
 assert.equal(ready.usage.download,0);
 await api({op:'remove',project,file});
 const empty=await check(ready.version);
 assert.equal(empty.projects[0].files.length,0);
 assert.equal(empty.usage.stored,0);
});

test('deployed Lambda source accepts each Studio kind and preserves file contents through an in-memory bucket',async()=>{
 const api=fixture();
 const project=(await api({op:'create',name:'Studio'})).projects[0].id;
 for(const kind of ['animation','rig','sound']){
   const sound=kind==='sound',media=sound?Buffer.concat([Buffer.from('OggS'),Buffer.alloc(64)]):Buffer.alloc(0);
   const meta=kind==='animation'?{tracks:[],duration:1}:kind==='rig'?{joints:[{name:'Root',x:.2,y:.6,parent:-1}],body:'Biped'}:{};
   const json=Buffer.from(JSON.stringify({kind,title:'Test',notes:'Reference',meta,filename:sound?'source.ogg':undefined}));
   const header=Buffer.alloc(8);
   header.write('PDS1');header.writeUInt32LE(json.length,4);
   const bytes=Buffer.concat([header,json,media]),sha=crypto.createHash('sha256').update(bytes).digest('base64url');
   const file=(await api({op:'begin',project,sha,name:'Studio.pd'+kind,size:bytes.length})).id;
   const part={project,file,n:0};
   assert.equal((await api({...part,op:'write',bytes:bytes.toString('base64')})).status,200);
   assert.equal((await api({...part,op:'read'})).bytes,bytes.toString('base64'));
 }
});

test('only the canonical Studio host can receive sign-in and Drive grants',async()=>{
 const old='https://propdragon.aethercode.com',site='https://propdragon.app';
 const {Api,Browser,Edge}=template.Resources;
 assert.deepEqual(Edge.Properties.DistributionConfig.Aliases,['propdragon.app','www.propdragon.app']);
 const allowed=[site];
 assert.equal(template.Resources.Backend.Properties.Environment.Variables.ORIGIN,site);
 for(const api of [Api,require('../starter/template.cjs').Resources.Api]){
   assert.deepEqual(api.Properties.CorsConfiguration.AllowOrigins,allowed);
 }
 for(const key of ['CallbackURLs','LogoutURLs']){
   assert.deepEqual(Browser.Properties[key],allowed.flatMap(x=>[x+'/',x+'/studio']));
 }
 const call=fixture();
 assert.equal((await call({op:'list'},{},'POST /sync',site)).status,200);
 for(const other of [old,null,'https://www.propdragon.app',site+'.test','http://propdragon.app']){
   assert.equal((await call({op:'list'},{},'POST /sync',other)).status,403);
 }
 assert.equal((await call({op:'list'},{aud:'desktop'},'POST /sync',site)).status,403);
 assert.equal((await call({state:'x',code:'y'},{},'POST /callback',old)).status,403);
});
