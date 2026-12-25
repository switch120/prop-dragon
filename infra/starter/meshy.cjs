'use strict';
// Fixed-provider plugin. No generic MCP proxy or renderer-supplied URL, prompt,
// model, account ID, tool names or generation settings.
const crypto=require('node:crypto');
const origin='https://propdragon.aethercode.com';
const resource='https://mcp.meshy.ai/mcp',oauth='https://api.meshy.ai/openapi/oauth/';
const client_id=origin+'/meshy-client.json',redirect_uri=origin+'/meshy.html';
const random=()=>crypto.randomBytes(32).toString('base64url');
const digest=s=>crypto.createHash('sha256').update(s).digest('base64url');
const nonce=s=>typeof s==='string'&&/^[\w-]{43}$/.test(s);
const geometry='meshy-t3-preview',texture='meshy-n1',block=2*1024*1024;
const actions=['state','begin','finish','disconnect','quote','build','status','download','chunk'];
const taskId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
function valid(r,projectId,uuid){
 if(!actions.includes(r.action))return false;
 const n=Object.keys(r).length;
 if(['begin','state','disconnect'].includes(r.action))return n===2;
 if(r.action==='finish')return n===3&&nonce(r.state);
 if(!projectId(r.key)||r.key==='workshop'||!uuid(r.id))return false;
 if(r.action==='build')return n===7&&Number.isSafeInteger(r.credits)&&r.credits>0&&uuid(r.request)&&nonce(r.connection);
 if(r.action==='chunk')return n===5&&Number.isInteger(r.part)&&r.part>=0&&r.part<32;
 return n===4;
}
class PluginError extends Error {}
function check(value,message='Meshy returned an unexpected response. Check the connection.'){
 if(!value)throw new PluginError(message);
}
async function limited(response,max=1500000){
 const buffers=[];let size=0;
 for await(const bytes of response.body){
  size+=bytes.length;check(size<=max);buffers.push(bytes);
 }
 return Buffer.concat(buffers);
}
function rpcResult(text,id){
 const lines=text.trim().startsWith('{')?[text]:text.split(/\r?\n/).filter(s=>s.startsWith('data:')).map(s=>s.slice(5).trim());
 for(const line of lines){
  const row=JSON.parse(line);
  if(row.id!==id)continue;
  check(!row.error&&row.result&&!row.result.isError,'Meshy declined the request. Check your account, plan and available credits.');
  return row.result;
 }
 throw new PluginError('No matching Meshy response. Check task status before trying again.');
}
function mcp(token,signal){
 let session='',protocol='2025-06-18',id=0,ready;
 async function post(method,params,notification=false){
  const current=++id;
  const response=await fetch(resource,{method:'POST',signal,redirect:'error',headers:{
   'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+token,
   ...(method==='initialize'?{}:{'MCP-Protocol-Version':protocol}),...(session?{'Mcp-Session-Id':session}:{})
  },body:JSON.stringify({jsonrpc:'2.0',...notification?{}:{id:current},method,params})});
  check(response.status!==401,'Meshy sign-in expired. Disconnect and reconnect your Meshy account.');
  check(response.ok,'Meshy is unavailable. Check your account and retry.');
  if(notification){await response.body?.cancel();return;}
  if(method==='initialize')session=response.headers.get('mcp-session-id')||'';
  return rpcResult((await limited(response)).toString(),current);
 }
 async function initialize(){
  const result=await post('initialize',{protocolVersion:protocol,capabilities:{},clientInfo:{name:'Prop Dragon Studio',version:'0.20.0'}});
  check(['2025-03-26','2025-06-18','2025-11-25'].includes(result.protocolVersion));
  protocol=result.protocolVersion;
  await post('notifications/initialized',{},true);
 }
 return async (name,args={})=>{
  await (ready??=initialize());
  const result=await post('tools/call',{name,arguments:args});
  return result.structuredContent??JSON.parse(result.content.find(x=>x.type==='text').text);
 };
}
function price(balance,account,recovering=false){
 const g=balance.prices?.geometry?.[geometry],t=balance.prices?.texture?.[texture]?.['2k'];
 const d=balance.downloads,e=account.entitlements;
 check(Number.isSafeInteger(g)&&g>0&&Number.isSafeInteger(t)&&t>0&&Number.isFinite(balance.balance),'Meshy could not verify the price. No model requested.');
 const allowed=e?.can_download&&(!e.geometry_models?.length||e.geometry_models.some(m=>m.ai_model===geometry))&&
  (!e.texture?.models?.length||e.texture.models.includes(texture));
 const downloads=d?.unlimited?'Unlimited':d?d.period_left+d.extra_left:null;
 const reason=!allowed?'This plan does not offer the selected model or download.':
  downloads!=='Unlimited'&&!(downloads>0)?'No verified downloads remaining.':
  !recovering&&balance.balance<g+t?'Insufficient Meshy credits.':'';
 return {balance:balance.balance,credits:g+t,downloads,reason,tier:account.tier||'',email:account.email||''};
}
function assetUrl(value){
 const u=new URL(value);
 check(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
  (u.hostname==='assets.meshy.ai'||/^meshy-assets\.s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(u.hostname)));
 return u;
}
async function upload(call,bytes,signal){
 const ticket=await call('create_upload',{format:'jpg',purpose:'image',size_bytes:bytes.length});
 check(ticket.upload_method==='PUT'&&ticket.upload_id&&ticket.upload_headers);
 const headers=ticket.upload_headers;
 for(const key of Object.keys(headers))check(/^(content-type|content-length|if-none-match|x-amz-[\w-]+|content-md5|x-goog-[\w-]+)$/i.test(key));
 const put=await fetch(assetUrl(ticket.upload_url),{method:'PUT',headers,body:bytes,signal,redirect:'error'});
 check(put.ok,'Meshy could not receive this approved image. No model requested.');
 return ticket.upload_id;
}
async function part(url,index,signal){
 const start=index*block;
 const res=await fetch(assetUrl(url),{signal,redirect:'error',headers:{Range:'bytes='+start+'-'+(start+block-1),'Accept-Encoding':'identity'}});
 const range=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('content-range')||'');
 check(res.status===206&&range&&Number(range[1])===start,'Meshy file link expired or unavailable. Reopen the model.');
 const size=Number(range[3]);
 check(size>20&&size<=64*1024*1024,'Choose a GLB up to 64 MiB.');
 const data=await limited(res,block);
 check(data.length===Math.min(block,size-start)&&Number(range[2])===start+data.length-1);
 if(!index)check(data.toString('ascii',0,4)==='glTF'&&data.readUInt32LE(4)===2&&data.readUInt32LE(8)===size);
 return {bytes:data.toString('base64'),size};
}
let secret;
async function encryptionKey(){
 if(secret)return secret;
 const {SSMClient,GetParameterCommand}=require('@aws-sdk/client-ssm');
 const result=await new SSMClient({maxAttempts:1}).send(new GetParameterCommand({Name:'/prop-dragon/starter/meshy-encryption',WithDecryption:true}));
 const key=Buffer.from(result.Parameter.Value,'base64');check(key.length===32);
 return secret=key;
}
function vault(key,context){
 return {
  seal(data){
   const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
   cipher.setAAD(Buffer.from(context));
   return Buffer.concat([iv,cipher.update(JSON.stringify(data)),cipher.final(),cipher.getAuthTag()]).toString('base64');
  },
  open(value){
   const raw=Buffer.from(value,'base64'),cipher=crypto.createDecipheriv('aes-256-gcm',key,raw.subarray(0,12));
   cipher.setAAD(Buffer.from(context));cipher.setAuthTag(raw.subarray(-16));
   return JSON.parse(Buffer.concat([cipher.update(raw.subarray(12,-16)),cipher.final()]).toString());
  }
 };
}
async function tokens(fields,signal){
 const res=await fetch(oauth+'token',{method:'POST',redirect:'error',signal,body:new URLSearchParams({client_id,resource,...fields})});
 check(res.ok,'Meshy authorization expired or was declined. Reconnect your account.');
 const data=await res.json();
 check(data.access_token&&data.expires_in>0);
 return {access:data.access_token,refresh:data.refresh_token||fields.refresh_token,until:Date.now()+data.expires_in*1000};
}
function plugin({catalog,read,transaction,S,N,fail,respond,getStudy,picture,loadProjects,guard,master=encryptionKey}){
 const ok=data=>respond(200,{workspace:true,...data});
 const login=state=>catalog('HOSTED#MESHY#'+digest(state),'LOGIN');
 const ttl=ms=>N(Math.floor((Date.now()+ms)/1000));
 async function callback(event){
  if(event.headers?.origin!==origin||!event.body||event.body.length>6000)return fail(400,'Invalid callback.');
  const {state,code,iss}=JSON.parse(event.body);
  if(!nonce(state)||typeof code!=='string'||!code||code.length>4096||(iss&&iss!=='https://api.meshy.ai'))return fail(400,'Invalid response.');
  await transaction([{Update:{...login(state),UpdateExpression:'SET grantCode=:c',
    ConditionExpression:'attribute_exists(pk) AND attribute_not_exists(grantCode) AND pilotExpiresAt>:now',
    ExpressionAttributeValues:{':c':S(code),':now':ttl(0)}}}]);
  return ok({received:true});
 }
 async function handle(r,actor,member){
  const signal=AbortSignal.timeout(24000),pk='HOSTED#'+actor.id,auth=catalog(pk,'MESHY-AUTH');
  const link=await read(auth),action=r.action;
  if(action==='state')return ok({connected:!!link});
  const box=vault(await master(),pk);
  if(action==='begin'){
   check(!link,'Disconnect the current account first.');
   const state=random(),verifier=random();
   await transaction([member.check,{Put:{TableName:auth.TableName,Item:{...login(state).Key,
    ownerId:S(actor.id),sealed:S(box.seal({verifier})),pilotExpiresAt:ttl(600000)},ConditionExpression:'attribute_not_exists(pk)'}}]);
   const query=new URLSearchParams({client_id,redirect_uri,resource,response_type:'code',state,code_challenge_method:'S256',code_challenge:digest(verifier)});
   return ok({state,url:'https://www.meshy.ai/oauth/authorize?'+query});
  }
  const store=(data,connection)=>({Put:{TableName:auth.TableName,Item:{...auth.Key,sealed:S(box.seal(data)),connection:S(connection),revision:S(random())},
   ...(link?{ConditionExpression:'revision=:v',ExpressionAttributeValues:{':v':link.revision}}:{ConditionExpression:'attribute_not_exists(pk)'})}});
  if(action==='finish'){
   check(!link,'A Meshy account is already connected. Refresh to continue.');
   const addr=login(r.state),attempt=await read(addr);
   check(attempt?.ownerId.S===actor.id&&+attempt.pilotExpiresAt.N>Date.now()/1000,'Meshy sign-in expired. Start again.');
   if(!attempt.grantCode)return ok({waiting:true});
   await transaction([member.check,{Delete:{...addr,ConditionExpression:'attribute_exists(grantCode)'}}]);
   const data=await tokens({grant_type:'authorization_code',code:attempt.grantCode.S,redirect_uri,code_verifier:box.open(attempt.sealed.S).verifier},signal);
   await transaction([member.check,store(data,random())]);
   return ok({connected:true});
  }
  check(link,'Connect your Meshy account first.');
  const connection=link.connection.S;
  let data=box.open(link.sealed.S);
  if(action==='disconnect'){
   await transaction([member.check,{Delete:{...auth,ConditionExpression:'revision=:v',ExpressionAttributeValues:{':v':link.revision}}}]);
   const revoked=await fetch(oauth+'revoke',{method:'POST',signal,redirect:'error',body:new URLSearchParams({client_id,token:data.refresh||data.access})}).then(res=>res.ok,()=>false);
   return ok({connected:false,revoked});
  }
  const loaded=await loadProjects(pk);
  check(loaded.projects.some(p=>p.key===r.key),'Choose a saved project.');
  const source=await getStudy(pk,r.key,r.id);
  check(source?.type==='image'&&source.status==='ready'&&source.approved,'Approve a concept first.');
  const addr=catalog(pk,'MESHY#'+r.key+'#'+r.id),saved=await read(addr);
  const job=saved&&JSON.parse(saved.job.S);
  const write=async next=>transaction([member.check,guard(loaded.key,loaded.prior),
   {ConditionCheck:{...auth,ConditionExpression:'#link=:c',ExpressionAttributeNames:{'#link':'connection'},ExpressionAttributeValues:{':c':S(connection)}}},
   {Put:{TableName:addr.TableName,Item:{...addr.Key,job:S(JSON.stringify(next)),revision:S(random())},
    ...(saved?{ConditionExpression:'revision=:v',ExpressionAttributeValues:{':v':saved.revision}}:{ConditionExpression:'attribute_not_exists(pk)'})}}]);
  if(action==='chunk'){
   check(job?.link&&job.connection===connection&&job.until>Date.now(),'Reopen the Meshy model to renew its download link.');
   return ok(await part(box.open(job.link).url,r.part,signal));
  }
  if(data.until<Date.now()+45000){
   check(data.refresh,'Meshy sign-in expired. Disconnect and reconnect.');
   data=await tokens({grant_type:'refresh_token',refresh_token:data.refresh},signal);
   await transaction([member.check,store(data,connection)]);
  }
  const call=mcp(data.access,signal);
  const info=async()=>price(await call('get_balance'),await call('get_account'),!!job&&!job.task);
  const summary=j=>j&&({request:j.request,task:j.task,status:j.status,progress:j.progress||0,created:j.created});
  // OAuth grants rotate on reconnect. Bind a pending upload to the provider's
  // account response, never an address or identity supplied by the renderer.
  const accountEmail=q=>typeof q.email==='string'?q.email.trim().toLowerCase():'';
  const blocked=q=>{
   const email=accountEmail(q);
   if(job&&!job.task){
    if(Date.now()-job.created>=29*86400000)return 'Recovery expired. Check the existing request in Meshy.';
    if(job.connection!==connection&&(!email||!job.binding||box.open(job.binding).email!==email))
     return 'Reconnect the original Meshy account to recover this request.';
   }else if(!email)return 'Meshy could not verify the account email. No model requested.';
   return q.reason;
  };
  if(action==='quote'){
   const quote=await info();
   return ok({...quote,reason:blocked(quote),connection,job:summary(job)});
  }
  if(action==='build'){
   check(r.connection===connection,'Meshy account changed. Check the new price.');
   if(job?.task&&!['FAILED','CANCELED'].includes(job.status))return ok({job:summary(job)});
   const quote=await info(),reason=blocked(quote);
   check(!reason&&r.credits===quote.credits,reason||'Meshy price changed. Refresh before confirming.');
   const retry=job&&!job.task;
   if(retry)check(job.request===r.request,'Check the existing request in Meshy. No new job started.');
   const pending=retry?job:{request:r.request,connection,binding:box.seal({email:accountEmail(quote)}),created:Date.now(),status:'SUBMITTING',
    upload:await upload(call,Buffer.from(await picture(pk,r.key,r.id),'base64'),signal)};
   // Persist the exact request before the only billable MCP call. A lost
   // response can be recovered with the same provider idempotency key.
   if(!retry)await write(pending);
   const result=await call('image_to_3d',{request_id:pending.request,image_upload_id:pending.upload,
    ai_model:geometry,topology:'triangle',target_polycount:30000,texture_model:texture,should_texture:true});
   check(taskId(result.task_id),'Meshy is confirming the request. Recheck this concept.');
   const created={...pending,connection,status:'PENDING',task:result.task_id};delete created.upload;delete created.binding;
   await transaction([member.check,{Update:{...addr,UpdateExpression:'SET #job=:j, revision=:v',ConditionExpression:'#job=:old',ExpressionAttributeNames:{'#job':'job'},
    ExpressionAttributeValues:{':j':S(JSON.stringify(created)),':old':S(JSON.stringify(pending)),':v':S(random())}}}]);
   return ok({job:summary(created)});
  }
  check(job?.task,'No saved Meshy task for this concept.');
  if(action==='status'){
   const result=await call('get_task',{task_id:job.task});
   check(result.task_id===job.task&&['CREATING','RESULT_UNKNOWN','PENDING','IN_PROGRESS','SUCCEEDED','FAILED','CANCELED'].includes(result.status));
   const next={...job,status:result.status,progress:Math.min(100,Math.max(0,Number(result.progress)||0))};
   if(next.status!==job.status||next.progress!==job.progress)await write(next);
   return ok({job:summary(next)});
  }
  check(action==='download'&&job.status==='SUCCEEDED','Check Meshy task progress first.');
  if(!(job.link&&job.connection===connection&&job.until>Date.now()+90000)){
   const file=await call('download_model',{task_id:job.task,format:'glb'});
   const url=assetUrl(file.url).href;
   await write({...job,link:box.seal({url}),connection,until:Date.now()+3600000});
  }
  return ok({ready:true});
 }
 return {callback,handle:async(...args)=>{
  try{return await handle(...args);}
  catch(e){return fail(409,e instanceof PluginError?e.message:'Meshy did not confirm this operation. Refresh to check the saved task.');}
 }};
}
module.exports={plugin,valid,price,mcp,part,upload,vault};
