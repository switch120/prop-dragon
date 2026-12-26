'use strict';
const {DynamoDBClient,GetItemCommand,PutItemCommand,UpdateItemCommand,DeleteItemCommand}=require('@aws-sdk/client-dynamodb');
const {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand}=require('@aws-sdk/client-s3');
const {SSMClient,GetParameterCommand}=require('@aws-sdk/client-ssm');
const {createHash,randomUUID,randomBytes}=require('node:crypto');
const {identity}=require('../community/identity.cjs');
const {limits,keys,reserve}=require('../community/folders.cjs');
const {MODELS,STATE,MEMBERS,OWNER,ISSUER,WEB,DESKTOP,ORIGIN}=process.env;
const db=new DynamoDBClient({maxAttempts:2}),s3=new S3Client({maxAttempts:2});
const formats=require('../../shared/assets.mjs').assetFormats();
const partSize=3*1024*1024,scope='https://www.googleapis.com/auth/drive.readonly';
const S=S=>({S}),N=value=>({N:String(value)});
const reply=(statusCode,data)=>({statusCode,headers:{'cache-control':'no-store','content-type':'application/json'},body:JSON.stringify(data)});
const fail=(status=400,reason='Invalid request')=>reply(status,{error:reason});
const get=async(TableName,id)=>(await db.send(new GetItemCommand({TableName,Key:{id:S(id)},ConsistentRead:true}))).Item;
const codeString=v=>typeof v==='string'&&/^[\w-]{43}$/.test(v);
const parse=event=>{try{return JSON.parse(event.body);}catch{return null;}};
const hash=b=>createHash('sha256').update(b).digest('base64url');
let credential;
async function google(){
  if(!credential){
    const {Parameter}=await new SSMClient({}).send(new GetParameterCommand({Name:'/prop-dragon/pilot/drive',WithDecryption:true}));
    credential=JSON.parse(Parameter.Value);
  }
  return credential;
}
// Only a temporary authorization code crosses the unauthenticated callback.
// The initiating client alone has the verifier. Neither tokens nor the verifier
// are stored in DynamoDB or written to logs.
async function drive(actor,req){
  const now=Math.floor(Date.now()/1000),redirect_uri=ORIGIN+'/drive.html';
  if(req.op==='driveStart'){
    if(!codeString(req.challenge))return fail();
    const state=randomBytes(32).toString('base64url');
    const {client_id}=await google();
    await db.send(new PutItemCommand({TableName:STATE,Item:{id:S('oauth:'+state),member:S(actor),
      challenge:S(req.challenge),ttl:N(now+300)},ConditionExpression:'attribute_not_exists(id)'}));
    const search=new URLSearchParams({client_id,state,scope,redirect_uri,response_type:'code',
      code_challenge_method:'S256',code_challenge:req.challenge,access_type:'online',prompt:'select_account'});
    return reply(200,{state,url:'https://accounts.google.com/o/oauth2/v2/auth?'+search});
  }
  if(!codeString(req.state))return fail();
  const Key={id:S('oauth:'+req.state)};
  if(!actor){
    const code=req.error?'denied':req.code;
    if(typeof code!=='string'||!code||code.length>1200)return fail();
    await db.send(new UpdateItemCommand({TableName:STATE,Key,
      ConditionExpression:'#ttl > :now AND attribute_not_exists(grantCode)',UpdateExpression:'SET grantCode = :code',
      ExpressionAttributeNames:{'#ttl':'ttl'},ExpressionAttributeValues:{':now':N(now),':code':S(code)}}));
    return reply(200,{ok:true});
  }
  const pending=await get(STATE,Key.id.S);
  if(!codeString(req.verifier)||!pending||pending.member.S!==actor||Number(pending.ttl.N)<=now||
      hash(req.verifier)!==pending.challenge.S)return fail(403,'Connection expired');
  if(!pending.grantCode)return reply(200,{waiting:true});
  await db.send(new DeleteItemCommand({TableName:STATE,Key,ConditionExpression:'attribute_exists(grantCode)'}));
  if(pending.grantCode.S==='denied')return fail(403,'Drive connection cancelled');
  const result=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({...await google(),code:pending.grantCode.S,code_verifier:req.verifier,redirect_uri,grant_type:'authorization_code'})});
  const body=await result.json();
  if(!result.ok||!body.access_token||!body.scope?.split(' ').includes(scope))return fail(403,'Drive permission unavailable');
  return reply(200,{access:body.access_token,seconds:body.expires_in});
}
const clean=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=100&&!/[\x00-\x1f\/\\]/.test(v);
async function sync(member,r){
  const id='index:'+member.id,now=Date.now(),month=new Date(now).toISOString().slice(0,7);
  const saved=await get(STATE,id),data=saved?JSON.parse(saved.data.S):{projects:[],ledger:{
    account:'STORAGE#'+member.id,month,stored:0,upload:0,download:0,operations:0,revision:0}};
  const cap=limits(member.plan);
  if(data.ledger.month<month)Object.assign(data.ledger,{month,upload:0,download:0,operations:0});
  let revision=saved?.revision.S??'empty';
  const version=()=>revision+'-'+month+'-'+member.plan;
  if(r.op==='list'&&r.version===version())return reply(200,{unchanged:true});
  async function save(){
    revision=randomUUID();
    const text=JSON.stringify(data);
    if(Buffer.byteLength(text)>32000)throw Error('Allowance exceeded');
    await db.send(new PutItemCommand({TableName:STATE,Item:{id:S(id),data:S(text),revision:S(revision)},
      ...saved?{ConditionExpression:'revision=:previous',ExpressionAttributeValues:{':previous':saved.revision}}:
        {ConditionExpression:'attribute_not_exists(id)'}}));
  }
  const index=()=>reply(200,{version:version(),projects:data.projects.map(({id,name,files})=>({id,name,
    files:files.map(({id,name,size,sha,created,done})=>({id,name,size,sha,created,done}))})),
    plan:member.plan,limits:cap,usage:data.ledger});
  if(r.op==='list')return index();
  if(r.op==='create'){
    if(!clean(r.name)||data.projects.length>=40)return fail(400,'Check project name or project limit');
    if(data.projects.some(p=>p.name.toLowerCase()===r.name.toLowerCase()))return fail(409,'Choose another project name or link the existing project');
    data.projects.push({id:randomUUID(),owner:member.id,name:r.name,files:[]});
    await save();return index();
  }
  const project=data.projects.find(p=>p.id===r.project);
  if(!project)return fail(404);
  const {prefix}=keys(member,project);
  if(r.op==='begin'){
    if(!clean(r.name)||r.size>formats.limit(r.name)||!codeString(r.sha)||r.size<20||!Number.isSafeInteger(r.size)||r.size>cap.maxFile)return fail();
    if(project.files.some(f=>f.name.toLowerCase()===r.name.toLowerCase()))return fail(409,'File name already in use. Choose a new name.');
    data.ledger=reserve(member,project,data.ledger,'upload',r.size,now).next;
    const file={id:randomUUID(),name:r.name,size:r.size,sha:r.sha,created:now,parts:0,done:false};
    project.files.push(file);
    await save();return reply(200,{id:file.id});
  }
  const file=project.files.find(f=>f.id===r.file);
  if(!file)return fail(404);
  const total=Math.ceil(file.size/partSize);
  const object=i=>({Bucket:MODELS,Key:prefix+file.id+'/'+i});
  if(r.op==='remove'){
    // A removal never reclaims capacity until all pieces are gone.
    if(!file.removing){file.removing=true;await save();return sync(member,r);}
    await Promise.all(Array.from({length:total},(_,i)=>s3.send(new DeleteObjectCommand(object(i)))));
    project.files=project.files.filter(f=>f!==file);
    data.ledger.stored-=file.size;
    await save();return index();
  }
  if(file.removing||!Number.isInteger(r.n)||r.n<0||r.n>=total)return fail();
  const size=Math.min(partSize,file.size-r.n*partSize);
  if(r.op==='write'&&!file.done&&r.n===file.parts){
    if(typeof r.bytes!=='string')return fail();
    const bytes=Buffer.from(r.bytes,'base64');
    if(bytes.length!==size||(!r.n&&!formats.check(file.name,bytes,file.size)))return fail();
    const digest=createHash('sha256').update(bytes).digest('base64');
    try{await s3.send(new PutObjectCommand({...object(r.n),IfNoneMatch:'*',Body:bytes,ChecksumSHA256:digest}));}
    catch(e){
      if(e.$metadata?.httpStatusCode!==412)throw e;
      const {HeadObjectCommand}=require('@aws-sdk/client-s3');
      const head=await s3.send(new HeadObjectCommand({...object(r.n),ChecksumMode:'ENABLED'}));
      if(head.ChecksumSHA256!==digest)return fail(409,'Conflicting part');
    }
    file.parts++;file.done=file.parts===total;
    await save();return file.done?index():reply(200,{part:file.parts});
  }
  if(r.op==='read'&&file.done){
    data.ledger=reserve(member,project,data.ledger,'download',size,now).next;
    await save();
    const response=await s3.send(new GetObjectCommand(object(r.n)));
    return reply(200,{bytes:Buffer.from(await response.Body.transformToByteArray()).toString('base64')});
  }
  return fail();
}
exports.handler=async event=>{
  const actor=identity(event,event.requestContext.authorizer.jwt.claims.aud);
  if(!actor)return fail(403);
  const sub=actor.id;
  const m=await get(MEMBERS,sub);
  if(m?.status?.S!=='active'||m.email?.S!==actor.email||m.userName?.S!==actor.userName)return fail(403);
  const req=parse(event);
  if(!req||typeof req.op!=='string')return fail();
  if(['driveStart','driveFinish'].includes(req.op))return drive(sub,req);
  if(sub!==OWNER||m.role?.S!=='global-admin')return fail(403);
  return sync({id:sub,plan:m.plan.S,status:'active'},req);
};
exports.entry=async event=>{
  try{
    if(event.isBase64Encoded||!event.body||event.body.length>4250000)return fail();
    if(event.routeKey==='POST /callback'){
      if(event.headers?.origin!==ORIGIN||event.body.length>2000)return fail(403);
      const r=parse(event);
      if(!r)return fail();
      return await drive(null,{state:r.state,code:r.code,error:r.error});
    }
    const c=event.requestContext?.authorizer?.jwt?.claims;
    if(event.routeKey!=='POST /sync'||!c||!identity(event,c.aud))return fail(403);
    if(c.aud===DESKTOP)return await exports.protectedHandler(event);
    const site=event.headers?.origin;
    if(c.aud===WEB&&site&&(site===ORIGIN||site==='https://propdragon.app'))return await exports.handler(event);
    return fail(403);
  }catch(e){
    if(e.message==='Allowance exceeded')return fail(429,'Pilot allowance reached');
    if(e.name==='ConditionalCheckFailedException')return fail(409,'Folder changed. Refresh and try again.');
    return fail(503,'Service unavailable. Refresh and try again.');
  }
};
