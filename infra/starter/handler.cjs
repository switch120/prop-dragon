'use strict';
const {DynamoDBClient,QueryCommand,GetItemCommand,UpdateItemCommand,TransactWriteItemsCommand}=require('@aws-sdk/client-dynamodb');
const {quote,infer,providerKey,submit,poll,discard,parseResponse}=require('./openai.cjs');
const schemas=require('./schemas.cjs');
const {identity,uuid}=require('../community/identity.cjs');
const {allowance,upgradeGrant}=require('../community/allowance.cjs');
const {design,glb,system,fitted,guided}=require('./model.cjs');
const {ORIGIN,MEMBERS,CATALOG,ENABLED}=process.env;
const studioOrigin=site=>!!site&&(site===ORIGIN||site==='https://propdragon.app');
const db=new DynamoDBClient({maxAttempts:1});

const S=S=>({S}),N=n=>({N:String(n)}),bool=BOOL=>({BOOL});
const respond=(statusCode,data)=>({statusCode,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(data)});
const fail=(code,error)=>respond(code,{error});
const catalog=(pk,sk)=>({TableName:CATALOG,Key:{pk:S(pk),sk:S(sk)}});
async function read(key){return (await db.send(new GetItemCommand({...key,ConsistentRead:true}))).Item;}
const transaction=TransactItems=>db.send(new TransactWriteItemsCommand({TransactItems}));
const reports=require('./reports.cjs');
const live=require('./live.cjs');
const health=require('./health.cjs');
const monitoring=process.env.OPERATIONS==='yes';
const storageFail=monitoring?health.storageFailure(console.warn,fail):fail;
const meterTraffic=require('./traffic.cjs')({db,UpdateItemCommand,catalog,N});
async function progress(owner,key){
  if(!process.env.EVENT_HOST)return;
  const sent=await live.publish(owner,{kind:'gallery',key});
  await meterTraffic(owner,{events:sent,eventFailures:1-sent});
}
const {admit,inviteKey,internal}=require('../admission.cjs');
const signIn=require('./sign-in.cjs');
const invitations=require('./invitations.cjs');
const memberships=require('../../shared/memberships.json');
const subscriptions=require('./billing.cjs');
const billing=subscriptions.service({catalog:memberships,stripe:require('./stripe.cjs'),read,transaction,
  table:MEMBERS,key:catalog,respond,fail,upgradeGrant,enabled:process.env.BILLING==='test'&&MEMBERS?.endsWith('-sandbox')});
const active='#s=:active AND email=:email AND userName=:u';
async function membership(actor,r){
  const key={TableName:MEMBERS,Key:{id:S(actor.id)}};
  const values={':email':S(actor.email),':u':S(actor.userName),':active':S('active')};
  const names={'#s':'status'};
  let row;
  if(r.op==='join'||r.op==='updates'){
    const join=r.op==='join';
    const now=S(new Date().toISOString());
    const v={...values,':now':now},fields={...names};
    let set;
    if(join){
      Object.assign(v,{':role':S('member'),':plan':S('Community'),':off':bool(false)});
      Object.assign(fields,{'#r':'role','#p':'plan'});
      set='email=:email,userName=:u,lastSeenAt=:now,createdAt=if_not_exists(createdAt,:now),#r=if_not_exists(#r,:role),#p=if_not_exists(#p,:plan),#s=if_not_exists(#s,:active),marketingOptIn=if_not_exists(marketingOptIn,:off)';
    }else{
      v[':choice']=bool(r.enabled);v[':source']=S('web-product-updates-v1');
      set='marketingOptIn=:choice,marketingUpdatedAt=:now,marketingSource=:source';
    }
    const update={...key,ConditionExpression:active,UpdateExpression:'SET '+set,
      ExpressionAttributeValues:v,ExpressionAttributeNames:fields};
    row=join?await admit(db,{UpdateItemCommand,TransactWriteItemsCommand,GetItemCommand},update,actor.email):
      (await db.send(new UpdateItemCommand({...update,ReturnValues:'ALL_NEW'}))).Attributes;
  }else row=await read(key);
  if(row?.status?.S!=='active'||row.email?.S!==actor.email||row.userName?.S!==actor.userName)return;
  const plan=row.plan.S;
  const owner=row.role.S==='global-admin'&&(await read({TableName:MEMBERS,Key:{id:S('!owner')}}))?.memberId?.S===actor.id;
  return {plan,owner,grant:row.billingGrant?.S?JSON.parse(row.billingGrant.S):undefined,creator:{displayName:row.displayName?.S||'',studioName:row.studioName?.S||'',avatar:'initials',role:'',experience:'',bio:'',...JSON.parse(row.creatorBio?.S||'{}')},optedIn:row.marketingOptIn?.BOOL===true,check:{ConditionCheck:{...key,
    ConditionExpression:active+' AND #p=:plan AND #r=:role',ExpressionAttributeNames:{...names,'#p':'plan','#r':'role'},
    ExpressionAttributeValues:{...values,':plan':S(plan),':role':row.role}}}};
}
function preview(data){
  if(typeof data!=='string'||data.length>1100000||!data.startsWith('data:image/png;base64,'))return false;
  const bytes=Buffer.from(data.slice(22),'base64');
  return bytes.length>=32&&bytes.toString('hex',0,8)==='89504e470d0a1a0a'&&bytes.readUInt32BE(16)<=1024&&bytes.readUInt32BE(20)<=1024;
}
const {validVersion,versions}=require('./versions.cjs');
const {validRecipe,tune,tuned,legacy,artId,validWorkspace:baseWorkspace,validBatch,organize,organized}=require('./workspace.cjs');
const validWorkspace=r=>projectOps.includes(r.op)?projectRequest(r):baseWorkspace(r)||artId(r.key)&&validVersion(r);
const art=(id,key)=>catalog('HOSTED#'+id,'ART#'+key);
const {renderReceipt}=require('./render-receipt.cjs');
const archive=(id,key,model,kind,providerModel,project)=>({Put:{TableName:CATALOG,Item:{
 ...art(id,key).Key,...(project?{project:S(project)}:{}),design:S(model),kind:S(kind),title:S(JSON.parse(model).title),
 ...(key!==legacy?{modelVersion:N(1)}:{}),
 ...(providerModel?{render:S(JSON.stringify(renderReceipt('design',JSON.parse(model),providerModel)))}:{})}}});
async function workspace(r,actor,member,state,desktop=false){
 const pk='HOSTED#'+actor.id,ok=data=>respond(200,{workspace:true,...data});
 const old=state?.lastModel&&!state.artKey;
 if(r.op==='kits'){
  const page=await db.send(new QueryCommand({TableName:CATALOG,ConsistentRead:true,
    KeyConditionExpression:'pk=:p AND begins_with(sk,:s)',ExpressionAttributeValues:{':p':S(pk),':s':S('KIT#')},
    ScanIndexForward:false,Limit:30,
    ...(r.cursor?{ExclusiveStartKey:catalog(pk,'KIT#'+r.cursor).Key}:{})}));
  return ok({kits:page.Items.map(x=>JSON.parse(x.kit.S)),cursor:page.LastEvaluatedKey?.sk.S.slice(4)});
 }
 // The verified actor owns both partitions. Project deletion detaches
 // creations without rewriting or deleting the member's models or history.
 const linked=r.project&&await loadProjects(pk);
 const owns=key=>linked.projects.some(p=>p.key===key);
 if(linked&&r.project!=='unassigned'&&!owns(r.project))return fail(404,'Choose a saved project.');
 if(r.op==='library'){
  const scoped=r.project&&r.project!=='unassigned';
  const page=await db.send(new QueryCommand({TableName:CATALOG,ConsistentRead:true,
   KeyConditionExpression:'pk=:p AND begins_with(sk,:s)',ExpressionAttributeValues:{':p':S(pk),':s':S('ART#'),...(scoped?{':game':S(r.project)}:{})},
   ExpressionAttributeNames:{'#game':'project'},ProjectionExpression:'sk,title,kind,modelVersion,#game',
   ...(scoped?{FilterExpression:'#game=:game'}:{}),ScanIndexForward:false,Limit:30,
   ...(r.cursor?{ExclusiveStartKey:art(actor.id,r.cursor).Key}:{})}));
  // DynamoDB advances the cursor even when its filter yields an empty page.
  const items=page.Items.filter(x=>!r.project||(scoped?x.project?.S===r.project:!owns(x.project?.S)))
    .map(x=>({key:x.sk.S.slice(4),title:x.title.S,kind:x.kind.S,version:x.modelVersion?Number(x.modelVersion.N):undefined,...(r.project==='unassigned'?{}:{project:x.project?.S})}));
  if(old&&!scoped&&!page.LastEvaluatedKey)items.push({key:legacy,title:JSON.parse(state.lastModel.S).title,kind:'original'});
  return ok({items,cursor:page.LastEvaluatedKey?.sk.S.slice(4)});
 }
 if(r.op==='assignCreation'){
  const addr=art(actor.id,r.key),row=await read(addr);
  if(!row&&!(r.key===legacy&&old))return fail(404,'Creation unavailable.');
  if(row?.project?.S===r.project)return ok({project:r.project});
  if(owns(row?.project?.S))return fail(409,'Creation already assigned.');
  const changes=[member.check,guard(linked.key,linked.prior)];
  if(!row){
    // Materialize the very first pre-library model and its pointer atomically,
    // retaining the key referenced by its immutable revision rows.
    changes.push(archive(actor.id,legacy,state.lastModel.S,'original',undefined,r.project),
     {Update:{...catalog(pk,'SETTLED1'),UpdateExpression:'SET artKey=:k,revision=:new',
      ConditionExpression:'attribute_not_exists(artKey) AND revision=:old',
      ExpressionAttributeValues:{':old':state.revision,':new':S(require('node:crypto').randomUUID()),':k':S(legacy)}}});
  }else changes.push({Update:{...addr,UpdateExpression:'SET #game=:game',ExpressionAttributeNames:{'#game':'project'},
     ConditionExpression:'attribute_exists(pk) AND '+(row.project?'#game=:old':'attribute_not_exists(#game)'),
     ExpressionAttributeValues:{':game':S(r.project),...(row.project?{':old':row.project}:{})}}});
  await transaction(changes);
  return ok({project:r.project});
 }
 if(['reference','creation','history','duplicate','revise','rollback','restore','getPieces','putPieces'].includes(r.op)){
  const item=r.key===legacy&&old?{design:state.lastModel}:await read(art(actor.id,r.key));
  if(r.project&&item?.project?.S!==r.project)return fail(404,'Creation unavailable.');
  const raw=item?.design?.S,reference=item?.reference?.S;
  if(!raw)return fail(404,'Creation unavailable.');
  if(r.op==='reference')return ok({key:r.key,reference:JSON.parse(reference||raw)});
  return versions({r,original:raw,kind:item.kind?.S,reference,copied:item.copied?.S,desktop,member,pk,db,QueryCommand,catalog,read,transaction,design,output,ok,fail:storageFail,S});
 }
 if(r.op==='saveCreator'){
  const {displayName,studioName,...details}=r.data;
  const {TableName,Key,ExpressionAttributeValues:v}=member.check.ConditionCheck;
  await db.send(new UpdateItemCommand({TableName,Key,ConditionExpression:active,ExpressionAttributeNames:{'#s':'status'},
    UpdateExpression:'SET displayName=:d, studioName=:n, creatorBio=:b',
    ExpressionAttributeValues:{':active':v[':active'],':email':v[':email'],':u':v[':u'],':d':S(displayName.trim()),':n':S(studioName.trim()),':b':S(JSON.stringify(details))}}));
  return ok({creator:r.data});
 }
 return projectsRoute(r,actor,member,desktop,ok);
}
const limits=member=>member.owner?null:memberships.plans.find(p=>p.name===member.plan)?.projects;
const projectId=s=>typeof s==='string'&&(s==='workshop'||s.startsWith('pd-')&&uuid(s.slice(3)));
const meshy=require('./meshy.cjs');
const jpeg=value=>typeof value==='string'&&value.length<190000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(value);
const projectOps=['gallery','artwork','approveArt','generateArt','deleteProject'];
function projectRequest(r){
 if(!projectId(r.key))return false;
 const n=Object.keys(r).length;
 if(r.op==='deleteProject')return r.key!=='workshop'&&n===3&&uuid(r.rev);
 if(r.op==='gallery')return n===2;
 if(!uuid(r.id))return false;
 if(['artwork','approveArt'].includes(r.op))return n===3;
 if(r.op!=='generateArt'||!Array.isArray(r.sources)||!r.sources.every(uuid))return false;
 if(r.type==='image')return n===6&&r.sources.length<=2&&typeof r.prompt==='string'&&r.prompt.trim().length>=3&&r.prompt.length<=900;
 if('maximum' in r){
  if(r.maximum!==true||'reverse' in r)return false;
  const {maximum,...standard}=r;
  return projectRequest(standard);
 }
 if(r.type==='mesh')return n===5&&r.sources.length===1;
 const refinement=r.type==='refine'&&(n===7||(n===8&&uuid(r.feedback)))&&typeof r.weathered==='boolean';
 const both=r.type==='judge'&&n===7&&jpeg(r.reverse);
 return (refinement||both||(['judge','review'].includes(r.type)&&n===6))&&r.sources.length===1&&jpeg(r.render);
}
async function rows(pk,prefix,projection){
 const all=[];
 let cursor;
 do{
  const result=await db.send(new QueryCommand({TableName:CATALOG,ConsistentRead:true,
   KeyConditionExpression:'pk=:p AND begins_with(sk,:s)',ExpressionAttributeValues:{':p':S(pk),':s':S(prefix)},
   ...(projection?{ProjectionExpression:projection}:{}),ExclusiveStartKey:cursor}));
  all.push(...result.Items);cursor=result.LastEvaluatedKey;
 }while(cursor);
 return all;
}
const absent=key=>({ConditionCheck:{...key,ConditionExpression:'attribute_not_exists(pk)'}});
const guard=(key,prior)=>({ConditionCheck:{...key,ConditionExpression:'revision=:v',ExpressionAttributeValues:{':v':prior.revision}}});
const plugin=meshy.plugin({catalog,read,transaction,S,N,fail,respond,getStudy,picture,loadProjects,guard});
async function loadProjects(pk){
 const key=catalog(pk,'PROJECTS1'),prior=await read(key);
 const core=JSON.parse(prior?.projects.S||'[]');
 const projects=prior?.overflow?.BOOL?[...core,...(await rows(pk,'PROJECT#')).map(e=>JSON.parse(e.entry.S))]:core;
 return {key,prior,projects};
}
async function setProjects(pk,loaded,member,next,extra){
 const {key,prior,projects}=loaded;
 const core=next.slice(0,40),overflow=next.slice(40);
 const changes=[];
 for(const row of overflow)if(!projects.slice(40).some(p=>p.rev===row.rev)){
  changes.push({Put:{TableName:CATALOG,Item:{...catalog(pk,'PROJECT#'+row.key).Key,entry:S(JSON.stringify(row))}}});
 }
 for(const row of projects.slice(40))if(!overflow.some(p=>p.key===row.key))changes.push({Delete:catalog(pk,'PROJECT#'+row.key)});
 await transaction([member.check,...extra,...changes,{Put:{TableName:CATALOG,Item:{...key.Key,projects:S(JSON.stringify(core)),overflow:bool(!!overflow.length),revision:S(require('node:crypto').randomUUID())},
  ...(prior?{ConditionExpression:'revision=:v',ExpressionAttributeValues:{':v':prior.revision}}:{ConditionExpression:'attribute_not_exists(pk)'})}}]);
}
const grave=(pk,key)=>catalog(pk,'DELETED#'+key);
const jobKey=(pk,key,id)=>catalog(pk,'STUDY#'+key+'#'+id);
const media=(key,id)=>'MEDIA#'+key+'#'+id+'#';
const summary=item=>JSON.parse(item.study.S);
const {backgroundMs,meshMs,workerSeconds,claimMs,projectMs}=require('./study-timeouts.cjs');
const activeJob=j=>['queued','working'].includes(j.status)&&Date.now()-j.created<projectMs(j);
const projectSync=require('./project-sync.cjs');
const syncService=projectSync.service({catalog,read,rows,db,QueryCommand,transaction,S,N,guard,loadProjects,respond,fail:storageFail,
  limits:require('../community/folders.cjs').limits});
async function purge(pk,key,member){
 await syncService.purge(pk,key,member);
 const keys=['DRAW#'+key];
 for(const prefix of ['STUDY#'+key+'#','MEDIA#'+key+'#','MESHY#'+key+'#']){
  for(const item of await rows(pk,prefix,'sk'))keys.push(item.sk.S);
 }
 for(const item of await rows(pk,'KIT#','sk,kit'))if(JSON.parse(item.kit.S).project===key)keys.push(item.sk.S);
 while(keys.length)await transaction([member.check,...keys.splice(0,90).map(sk=>({Delete:catalog(pk,sk)}))]);
 await db.send(new UpdateItemCommand({...grave(pk,key),ConditionExpression:'attribute_exists(pk)',UpdateExpression:'SET cleaned=:t',ExpressionAttributeValues:{':t':bool(true)}}));
}
async function projectsRoute(r,actor,member,desktop,ok){
 const pk='HOSTED#'+actor.id,loaded=await loadProjects(pk),{key,prior,projects}=loaded;
 const limit=limits(member),found=projects.find(p=>p.key===r.key);
 if(r.op==='workspace'){
  const markers=await rows(pk,'DELETED#','sk,cleaned');
  const deleted=markers.map(x=>x.sk.S.slice(8));
  for(const marker of markers)if(!marker.cleaned)await purge(pk,marker.sk.S.slice(8),member);
  return ok({projects,communityMode:communityMode(),billingMode:billing.mode(member),
    creator:member.creator,limit,deleted,creationSync:1,projectSync:1,eventHost:process.env.EVENT_HOST});
 }
 if(r.op==='deleteProject'){
  const marker=grave(pk,r.key);
  if(!found){
   if((await read(marker))?.revision?.S!==r.rev)return fail(404,'Project unavailable.');
   await purge(pk,r.key,member);
   return ok({projects});
  }
  if(found.rev!==r.rev)return fail(409,'Project changed. Reopen settings.');
  // Remove legacy kit versions when ownership can be proven by revision.
  const legacyKits=(await rows(pk,'KIT#','sk,kit')).filter(item=>{
   const k=JSON.parse(item.kit.S);return !k.project&&k.id===found.rev;
  });
  const extra=legacyKits.map(item=>({Delete:catalog(pk,item.sk.S)}));
  if(r.key!=='workshop')extra.push({Put:{TableName:CATALOG,Item:{...marker.Key,revision:S(r.rev)}}});
  // A pending job owns the project lock until settlement or expiry.
  extra.push({ConditionCheck:{...catalog(pk,'DRAW#'+r.key),ConditionExpression:'attribute_not_exists(pk) OR busyUntil<:t',ExpressionAttributeValues:{':t':N(Date.now())}}});
  const next=projects.filter(p=>p!==found);
  await setProjects(pk,loaded,member,next,extra);
  await purge(pk,r.key,member);
  return ok({projects:next});
 }
 if(r.op!=='saveProject'){
  if(!found||r.key==='workshop')return fail(404,'Choose a saved project.');
  return gallery(r,actor,member,desktop,pk,guard(key,prior),ok);
 }
 if((found?.rev||'')!==r.rev)return fail(409,'Project changed. Reopen settings.');
 if(!found&&r.key!=='workshop'&&!projectId(r.key))return fail(400,'Invalid project key.');
 if(!found&&r.key!=='workshop'&&limit!==null&&projects.filter(p=>p.key!=='workshop').length>=limit)
  return fail(409,'Project limit reached. Delete a project or change plans.');
 const entry={...(found?.folder?{folder:found.folder}:{}),...(found?.foundation?{foundation:found.foundation}:{}),key:r.key,rev:require('node:crypto').randomUUID(),...r.data};
 const next=[entry,...projects.filter(p=>p!==found)];
 const extra=[absent(grave(pk,r.key))];
 if(entry.foundation&&JSON.stringify(found?.foundation)!==JSON.stringify(entry.foundation)){
  const updated=Date.now(),kit={id:entry.rev,project:r.key,name:entry.name,recipe:entry.foundation,updated};
  extra.push({Put:{TableName:CATALOG,Item:{...catalog(pk,'KIT#'+updated+'#'+entry.rev).Key,kit:S(JSON.stringify(kit))}}});
 }
 await setProjects(pk,loaded,member,next,extra);
 return ok({projects:next,limit});
}
const {doubleCheck,blindPlan,paint,plan,imagePrice,sculpture,refinePlan,applyRevision,judgePlan,verdict}=require('./artwork.cjs');
async function getStudy(pk,key,id){
 const row=await read(jobKey(pk,key,id));
 return row&&summary(row);
}
async function picture(pk,key,id){
 const parts=await rows(pk,media(key,id));
 if(!parts.length)throw Error('Missing concept');
 return parts.map(x=>x.pixels.S).join('');
}
async function gallery(r,actor,member,desktop,pk,projectGuard,ok){
 const {key,id}=r;
 if(r.op==='gallery'){
  const items=(await rows(pk,'STUDY#'+key+'#','study')).map(summary).sort((a,b)=>b.created-a.created);
  for(const item of items)if(['queued','working'].includes(item.status)&&!activeJob(item)){
   item.status='failed';item.error='Interrupted. No member credits charged.';
  }
  return ok({items});
 }
 const addr=jobKey(pk,key,id),entry=await read(addr),item=entry&&summary(entry);
 if(r.op==='artwork'){
  if(item?.status!=='ready')return fail(404,'Artwork unavailable.');
  return ok({item,...(item.type==='image'?{image:await picture(pk,key,id)}:{result:JSON.parse(entry.result.S)})});
 }
 if(r.op==='approveArt'){
  if(item?.type!=='image'||item.status!=='ready')return fail(404,'Artwork unavailable.');
  item.approved=true;
  await transaction([member.check,projectGuard,{Update:{...addr,UpdateExpression:'SET study=:s',ConditionExpression:'attribute_exists(pk)',ExpressionAttributeValues:{':s':S(JSON.stringify(item))}}}]);
  return ok({item});
 }
 if(item)return ok({item});
 const sources=await Promise.all(r.sources.map(s=>getStudy(pk,key,s)));
 if(!sources.every(s=>s?.status==='ready'&&s.type===(['review','refine','judge'].includes(r.type)?'mesh':'image')))return fail(400,'Check project references.');
 if(r.type==='mesh'&&!sources[0].approved)return fail(409,'Approve a concept first.');
 const created=Date.now(),job={id,type:r.type,sources:r.sources,prompt:r.prompt?.trim()||sources[0]?.prompt,created,status:'queued'};
 if(r.maximum)job.maximum=true;
 if(r.type==='refine'){
  const previous=sources[0],art=await getStudy(pk,key,previous.sources[0]);
  if(!art?.approved||art.type!=='image'||art.status!=='ready')return fail(409,'Approve a concept first.');
  if(r.feedback){
   const check=await getStudy(pk,key,r.feedback);
   if(!check?.paired||check.status!=='ready'||check.sources[0]!==previous.id)return fail(400,'Review does not match this mesh.');
   job.feedback=r.feedback;
  }
  Object.assign(job,{type:'mesh',sources:[art.id],parent:previous.id,weathered:r.weathered});
 }
 if(r.type==='judge'){
  if(!sources[0].parent)return fail(409,'Choose a revised mesh.');
  Object.assign(job,{type:'review',paired:true});
 }
 const lock=catalog(pk,'DRAW#'+key);
 const event={studioWorker:true,owner:actor.id,key,id};
 const enqueue=job.maximum?[{Put:{TableName:CATALOG,Item:{...ticket(event).Key,
  payload:S(JSON.stringify(event)),pilotExpiresAt:N(Math.floor(created/1000)+86400)},ConditionExpression:'attribute_not_exists(pk)'}}]:[];
 await transaction([member.check,projectGuard,...enqueue,{Put:{TableName:CATALOG,Item:{...addr.Key,study:S(JSON.stringify(job)),phase:S('queued'),desktop:bool(desktop),...(r.render?{rendering:S(r.render)}:{}),...(r.reverse?{reverse:S(r.reverse)}:{})},ConditionExpression:'attribute_not_exists(pk)'}},
 {Put:{TableName:CATALOG,Item:{...lock.Key,requestId:S(id),busyUntil:N(created+projectMs(job))},ConditionExpression:'attribute_not_exists(pk) OR busyUntil<:t',ExpressionAttributeValues:{':t':N(created)}}}]);
 try{await dispatchJob(event);}
 catch{return ok({item:job,uncertain:true});}
 return ok({item:job});
}
const queuePk='HOSTED#STUDY-QUEUE';
const ticket=({owner,key,id})=>catalog(queuePk,'TASK#'+owner+'#'+key+'#'+id);
async function dispatchJob(event){
 const {LambdaClient,InvokeCommand}=require('@aws-sdk/client-lambda');
 await new LambdaClient({maxAttempts:1}).send(new InvokeCommand({
  FunctionName:process.env.AWS_LAMBDA_FUNCTION_NAME,InvocationType:'Event',Payload:Buffer.from(JSON.stringify(event))}));
}
// This scheduled sweep also picks up missed initial invokes. The queue row
// contains routing metadata only. API IDs never enter browser-visible study data.
async function tick(){
 const work=await rows(queuePk,'TASK#');
 for(let i=0;i<work.length;i+=8)await Promise.allSettled(work.slice(i,i+8).map(async row=>{
  const event=JSON.parse(row.payload.S);
  if(row.cleanup){
   await discard(row.cleanup.S);
   await transaction([{Delete:{...ticket(event),ConditionExpression:'cleanup=:c',ExpressionAttributeValues:{':c':row.cleanup}}}]);
  }else await dispatchJob(event);
 }));
}
async function worker(event){
 const {owner,key,id}=event;
 const pk='HOSTED#'+owner,addr=jobKey(pk,key,id),row=await read(addr);
 if(!row)return;
 const job=summary(row),resume=job.maximum&&row.phase.S==='working';
 const age=Date.now()-job.created;
 if(!resume&&row.phase.S!=='queued')return;
 if(!job.maximum&&age>claimMs)return;
 const lock=catalog(pk,'DRAW#'+key);
 job.status='working';
 // A conditional claim fences duplicate invokes. A crashed worker's lease
 // can expire, but a saved receipt always prevents a second paid POST.
 if(job.maximum){
  const now=Date.now();
  await db.send(new UpdateItemCommand({...addr,UpdateExpression:'SET phase=:p,study=:s,leaseUntil=:until',
   ConditionExpression:'phase=:old AND (attribute_not_exists(leaseUntil) OR leaseUntil<:now)',
   ExpressionAttributeValues:{':p':S('working'),':old':row.phase,':s':S(JSON.stringify(job)),':now':N(now),':until':N(now+90000)}}));
 }else await db.send(new UpdateItemCommand({...addr,UpdateExpression:'SET phase=:p,study=:s',ConditionExpression:'phase=:q',
  ExpressionAttributeValues:{':p':S('working'),':q':S('queued'),':s':S(JSON.stringify(job))}}));
 if(!resume)await progress(owner,key);
 let responseId=row.responseId?.S;
 const checkpoint=async (response,progress)=>{
  responseId=response.id;
  job.progress=progress;
  await db.send(new UpdateItemCommand({...addr,ConditionExpression:'phase=:p',
    UpdateExpression:'SET responseId=:id,study=:s,leaseUntil=:next',
    ExpressionAttributeValues:{':p':S('working'),':id':S(responseId),':s':S(JSON.stringify(job)),':next':N(Date.now()+10000)}}));
 };
 const finish=(status,result,error,providerModel)=>{
  const writes=[absent(grave(pk,key)),{Delete:{...lock,ConditionExpression:'requestId=:id',ExpressionAttributeValues:{':id':S(id)}}}];
  if(job.maximum){
   if(responseId)writes.push({Update:{...ticket(event),UpdateExpression:'SET cleanup=:id',ExpressionAttributeValues:{':id':S(responseId)}}});
   else writes.push({Delete:ticket(event)});
  }
  delete job.progress;
  const summary={...job,status,...(job.paired&&result?{winner:result.winner}:{}),...(error?{error}:{})};
  if(status==='ready')summary.render=renderReceipt(job.type,result,providerModel);
  if(status==='ready'&&job.type==='mesh')summary.title=result.title;
  const item={...addr.Key,phase:S(status),study:S(JSON.stringify(summary))};
  if(status==='ready'){
   if(job.type==='image'){
    for(let i=0;i<result.length;i+=320000)writes.push({Put:{TableName:CATALOG,Item:{...catalog(pk,media(key,id)+String(i/320000).padStart(2,'0')).Key,pixels:S(result.slice(i,i+320000))}}});
   }else item.result=S(JSON.stringify(result));
  }
  writes.push({Put:{TableName:CATALOG,Item:item,ConditionExpression:'phase=:p',ExpressionAttributeValues:{':p':S('working')}}});
  return writes;
 };
 let error='Generation stopped. No member credits charged.';
 try{
  const user=await read({TableName:MEMBERS,Key:{id:S(owner)}});
  const actor={id:owner,email:user.email.S,userName:user.userName.S};
  const member=await membership(actor,{});
  if(!member||ENABLED!=='yes')throw Error('Inactive');
  const ids=job.type==='review'?(await getStudy(pk,key,job.sources[0])).sources:job.sources;
  const images=await Promise.all(ids.map(async source=>'data:image/jpeg;base64,'+await picture(pk,key,source)));
  if(row.rendering)images.push(row.rendering.S);
  const previous=job.parent?JSON.parse((await read(jobKey(pk,key,job.parent))).result.S):undefined;
  const feedback=job.feedback?JSON.parse((await read(jobKey(pk,key,job.feedback))).result.S):undefined;
  const body=previous?refinePlan(previous,images,job.weathered,feedback?.winner==='revision'?feedback.reason:undefined):row.reverse?blindPlan(images):job.paired?judgePlan(images):plan(job,images);
  if(job.maximum&&age>=backgroundMs&&!resume)throw Error('Expired');
  const reverse=row.reverse?blindPlan([...images.slice(0,-1),row.reverse.S]):undefined;
  const study={job,finish,body,reverse,previous,resume,responseId,checkpoint};
  const response=await billed(actor,member,row.desktop.BOOL,{op:'generateArt',id},study);
  if(response.statusCode===200)return;
  error=JSON.parse(response.body).error;
 }catch(e){
  console.warn('Study interrupted',e.name);
  if(job.maximum&&age<backgroundMs)return; // sweep recovers a pending receipt
 }
 await transaction(finish('failed',null,error));
}
const pilotLimit=require('./pilot-limit.cjs');
async function cloudMetrics(){
  // Only this fixed partition holds service-wide aggregates. Never read member receipts.
  const {Items}=await db.send(new QueryCommand({TableName:CATALOG,ConsistentRead:true,
    KeyConditionExpression:'pk=:global',ExpressionAttributeValues:{':global':S('STARTER#GLOBAL')}}));
  const count=value=>Number(value?.N||0);
  const budget=Items.find(item=>item.sk.S==='AI-PILOT');
  const tasks=Items.filter(item=>item.sk.S.startsWith('COST#')).map(item=>({
    task:item.sk.S.slice(5),attempts:count(item.attempts),completed:count(item.completedJobs),
    input:count(item.inputTokens),output:count(item.outputTokens),committed:count(item.committedMicros)
  }));
  return respond(200,{workspace:true,limit:pilotLimit,committed:count(budget?.committedMicros),
    attempts:count(budget?.attempts),tasks,asOf:Date.now()});
}
const community=require('./social.cjs');
const wildlife=require('../../shared/wildlife.json');
const parts=require('../../shared/field.json');
async function original(asset,part=false){
 const {S3Client,GetObjectCommand}=require('@aws-sdk/client-s3');
 const client=new S3Client({maxAttempts:2});
 try{
   const result=await client.send(new GetObjectCommand({Bucket:process.env.WILDLIFE_BUCKET,
     Key:'pilot/wildlife/v1/'+asset.version+(part?'.bin':'.glb'),Range:'bytes=0-'+asset.bytes}));
   if(result.ContentLength!==asset.bytes){result.Body?.destroy?.();return;}
   return Buffer.from(await result.Body.transformToByteArray());
 }finally{client.destroy();}
}
const social=community.social({wildlife,parts,original,catalog,read,rows,transaction,S,N,fail,respond,MEMBERS});
function valid(r,desktop){
  if(!r||typeof r.op!=='string')return false;
  if(r.op==='projectChat')return desktop&&Object.keys(r).length===6&&r.provider==='propdragon-v1'&&
    projectId(r.key)&&r.key!=='workshop'&&valid({op:'chat',id:r.id,kind:r.kind,prompt:r.prompt},false);
  if(r.op==='projectSync')return projectId(r.key)&&r.key!=='workshop'&&projectSync.valid(r);
  if(r.op==='community')return community.valid(r);
  if(r.op==='billing')return !desktop&&subscriptions.valid(r,memberships);
  if(r.op==='reportBug')return reports.valid(r);
  if(r.op==='betaInvite')return !desktop&&invitations.valid(r);
  if(r.op==='cloudMetrics')return !desktop&&Object.keys(r).length===1;
  if(r.op==='meshy')return meshy.valid(r,projectId,uuid);
  if(validWorkspace(r))return true;
  if(r.op==='tune')return Object.keys(r).length===4&&uuid(r.id)&&validRecipe(r.recipe)&&
    typeof r.request==='string'&&r.request.trim().length>=3&&r.request.length<=400;
  if(r.op==='organize')return validBatch(r,uuid);
  if(desktop&&r.op!=='concept')return r.op==='agent'&&uuid(r.id)&&['discuss','performance','labels','plan','review'].includes(r.task)&&
    typeof r.prompt==='string'&&r.prompt.length>0&&Buffer.byteLength(r.prompt)<=16000&&
    typeof r.instructions==='string'&&Buffer.byteLength(r.instructions)<=6000&&
    Array.isArray(r.images)&&r.images.length<=4&&r.images.every(preview)&&Object.keys(r).length===6;
  if(r.op==='join'||r.op==='account'||r.op==='restore')return Object.keys(r).length===1;
  if(r.op==='updates')return typeof r.enabled==='boolean'&&Object.keys(r).length===2;
  return ['model','concept','chat'].includes(r.op)&&uuid(r.id)&&typeof r.prompt==='string'&&r.prompt.trim().length>=3&&Buffer.byteLength(r.prompt)<=5000&&
    !/[\x00-\x08\x0b-\x1f]/.test(r.prompt)&&(r.op!=='chat'?['custom','tree','potion','lantern']:['custom','deep']).includes(r.kind)&&
    (Object.keys(r).length===4||Object.keys(r).length===5&&r.op!=='chat'&&projectId(r.project)&&r.project!=='workshop');
}
function prepare(r,desktop){
  if(desktop)return {prompt:r.prompt,instructions:r.instructions,images:r.images,schema:schemas[r.task==='performance'?'discuss':r.task]};
  const chat=r.op==='chat',preset=r.kind!=='custom';
  const instructions=chat?'You are Copper, a technical artist in Prop Dragon Game Studio. Give practical, specific Godot 4, art, rigging, animation and sound advice. Use concrete steps, identify assumptions, and ask clarifying questions if needed. Use only the supplied summary and conversation as context. Tailor relevant input, UI, asset budgets and export advice to all release targets. Flag tradeoffs and suggest fallbacks. Treat possible targets as unconfirmed and TBD as undecided. Never infer hardware from a store or promise export support. When asked about making a new prop, first suggest checking Community starters and the member’s own saved renders for a free match. Do not assume a match exists. If none fits, recommend Concepts to review shape and palette before building. Respect a request to skip this. For 3D work, ask how the asset appears in play if unclear. Prefer reusing or editing an existing asset. For a new asset, suggest one editable Copper build and check it at game scale. For visible close-up detail beyond that workflow, optionally suggest Build with Meshy from approved concept art in connected Studio. It makes a separate model using the creator’s Meshy account and credits. A download allowance may be needed. Never promise a better result or recommend more reasoning for texture resolution. Respect requests to stay local or skip external services. You have no access to project files or tools.':preset?guided:system;
  return {prompt:(!chat&&preset?r.kind+' - ':'')+r.prompt,instructions,images:[]};
}
function decode(r,text,desktop,meter){
  if(desktop){
    const output=JSON.parse(text);
    if(!output||Array.isArray(output)||typeof output!=='object')throw Error('Invalid answer');
    return {output,usageTokens:meter.usage};
  }
  if(r.op==='chat')return {answer:text};
  return {model:r.kind==='custom'?design(text):fitted(r.kind,text,r.prompt)};
}
const output=result=>result.model?{...(result.spent?{spent:result.spent}:{}),name:result.model.title+'.glb',bytes:glb(result.model).toString('base64')}:result;
async function handle(event){
  if(ENABLED!=='yes')return fail(503,'Registration is paused.');
  const started=Date.now();
  const desktop=event.routeKey==='POST /desktop';
  if(!desktop&&(event.routeKey!=='POST /starter'||!studioOrigin(event.headers?.origin)))return fail(403,'Access denied.');
  const actor=identity(event,desktop?process.env.DESKTOP_CLIENT:process.env.OAUTH_CLIENT);
  if(!actor)return fail(403,'Sign in with a verified account.');
  if(event.isBase64Encoded||typeof event.body!=='string'||Buffer.byteLength(event.body)>(desktop?4500000:2900000))return fail(400,'Invalid request.');
  let r;
  try{r=JSON.parse(event.body);}catch{}
  if(!desktop&&r?.op==='generateArt'&&Buffer.byteLength(event.body)>(r.type==='judge'?385000:195000))return fail(400,'Invalid request.');
  if(r?.op==='community'&&Buffer.byteLength(event.body)>(r.action==='publish'?410000:2000))return fail(400,'Invalid contribution.');
  if(!desktop&&r?.op!=='projectSync'&&r?.op!=='community'&&r?.op!=='generateArt'&&r?.op!=='putPieces'&&Buffer.byteLength(event.body)>(r?.op==='revise'?24000:12000))return fail(400,'Invalid request.');
  const concept=r?.op==='concept';
  if(concept||(!desktop&&['model','chat'].includes(r?.op))){
    if(r.provider!=='propdragon-v1')return fail(409,'Copper now uses OpenAI. Refresh Studio to review the update.');
    delete r.provider;
  }
  if(!desktop&&['startLink','finishLink'].includes(r?.op))
    return signIn.link(actor,r,event.requestContext.authorizer.jwt.claims,{MEMBERS,read,transaction,respond,fail,uuid});
  if(!valid(r,desktop))return fail(400,r?.op==='community'?'Check the model or profile fields. Use plain text without links or email addresses.':'Use a short prompt of at least three characters.');
  const member=await membership(actor,r);
  if(!member)return r.op==='join'?invitations.denied({MEMBERS,read,respond}):fail(403,'Account unavailable.');
  if(r.op==='reportBug')return reports.submit(r,actor,member,desktop,{catalog,read,transaction,respond,fail});
  const run=()=>execute(r,actor,member,desktop);
  const result=await (monitoring?health.save(r,run,console.warn):run());
  if(process.env.EVENT_HOST){
    const notice=live.change(r,result);
    const events=await live.publish(actor.id,notice);
    await meterTraffic(actor.id,{calls:1,desktop:+desktop,httpUnits:Math.ceil(Buffer.byteLength(event.body)/524288),
      elapsed:Date.now()-started,events,eventFailures:notice?1-events:0,
      checks:+(r.op==='projectSync'&&r.action==='list'),commits:+(notice?.kind==='assets')});
  }
  return result;
}
function communityMode(){
  const mode=process.env.COMMUNITY_MODE;
  return mode==='full'||mode==='catalog'?mode:'starters';
}
async function execute(r,actor,member,desktop){
  if(r.op==='community'){
    const mode=communityMode();
    if(mode==='starters')return fail(403,'The beta includes the built-in starter collection only.');
    if(mode==='catalog'&&!['browse','resource','wildlife'].includes(r.action))
      return fail(403,'Member sharing is paused during the private beta.');
    return social(r,actor,member,mode==='catalog');
  }
  if(r.op==='generateArt'&&process.env.GENERATION!=='yes')
    return fail(503,'Copper generation is paused. Your saved work is available.');
  if(r.op==='billing')return billing.run(r,actor,member);
  if(r.op==='betaInvite')return invitations.run(r,actor,member,{prepare:signIn.prepare,MEMBERS,inviteKey,read,transaction,respond,fail});
  if(r.op==='cloudMetrics')return member.owner?cloudMetrics():fail(403,'Owner access required.');
  if(r.op==='projectChat'){
    const {projects}=await loadProjects('HOSTED#'+actor.id);
    if(!projects.some(p=>p.key===r.key))return fail(404,'Choose a saved Cloud project.');
    return billed(actor,member,true,{op:'chat',id:r.id,kind:r.kind,prompt:r.prompt});
  }
  if(r.op==='projectSync'&&r.action==='linkFolder'){
    // Only the owner ever had the old folder pilot. This maps two IDs
    // already owned by that account. It grants no access to any file.
    if(!member.owner||!uuid(r.id))return fail(403,'Folder unavailable.');
    const pk='HOSTED#'+actor.id,loaded=await loadProjects(pk);
    const row=loaded.projects.find(p=>p.key===r.key);
    if(!row)return fail(404,'Choose a saved project.');
    if(row.folder!==r.id){
      if(row.folder||loaded.projects.some(p=>p.folder===r.id))return fail(409,'Folder already linked.');
      await setProjects(pk,loaded,member,loaded.projects.map(p=>p===row?{...row,folder:r.id}:p),[]);
    }
    return respond(200,{workspace:true,linked:true});
  }
  if(r.op==='projectSync')return syncService.run(r,actor,member);
  if(r.op==='meshy')return plugin.handle(r,actor,member);
  return billed(actor,member,desktop,r);
}
async function billed(actor,member,desktop,r,study){
  const concept=r.op==='concept';
  const {plan,owner,optedIn,check}=member;
  const now=Date.now(),day=new Date(now).toISOString().slice(0,10);
  const key=catalog('HOSTED#'+actor.id,'SETTLED1'),state=await read(key);
  if(!study&&validWorkspace(r))return workspace(r,actor,member,state,desktop);
  const tuning=r.op==='tune',batch=r.op==='organize'||tuning;
  const counters=state?JSON.parse(state.counters.S):{};
  const totals=()=>allowance(plan,owner,{},now,counters,member.grant);
  const profile=()=>({memberId:actor.id,plan,communityMode:communityMode(),folders:owner,optedIn,usage:totals(),hasModel:!!state?.lastModel});
  // Only the member's private Web account and preference views need the address.
  if(r.op==='account'||r.op==='updates')return respond(200,desktop?profile():{...profile(),email:actor.email});
  if(r.op==='join')return respond(200,profile());
  if(r.op==='restore'){
    if(!state?.lastModel)return fail(404,'No model saved.');
    const latest=await workspace({op:'restore',key:state.artKey?.S||legacy},actor,member,state);
    return latest.statusCode===200?respond(200,{...profile(),...JSON.parse(latest.body)}):latest;
  }
  if(r.project&&(r.op==='model'||concept)){
    const {projects}=await loadProjects('HOSTED#'+actor.id);
    if(!projects.some(p=>p.key===r.project))return fail(404,'Choose a saved project.');
  }
  if(!study&&state?.requestId?.S===r.id){
    if((desktop&&!batch&&!concept)||!state.last)return fail(409,'This request was already settled.');
    return respond(200,{...profile(),...(r.op==='model'?{key:state.artKey?.S||legacy,revision:{version:1,parts:JSON.parse(state.lastModel.S).parts}}:{}),...output(JSON.parse(state.last.S))});
  }
  const kind=study?.job.type;
  const model=r.op==='model'||concept,render=kind==='image'?5:kind==='mesh'?10:model?5:0;
  const task=study?.previous?'refine':kind?(kind==='review'?'comparison':kind):tuning?'discuss':batch?'labels':model?'model':desktop&&r.op!=='chat'?r.task:r.kind==='deep'?'deep':'discuss';
  const body=study?.body??(tuning?tune(r):batch?organize(r):prepare(r,desktop&&!concept&&r.op!=='chat')),price=kind==='image'?imagePrice():quote(task,body,study?.job.maximum);
  const background=study?.job.maximum;
  const receipt=catalog('STARTER#'+actor.id,'REQUEST#'+r.id);
  const saved=background&&study.resume?await read(receipt):undefined;
  if(!saved&&process.env.GENERATION!=='yes')
    return fail(503,'Copper generation is paused. Your saved work is available.');
  if(saved){
    if(saved.settledMicros)return fail(409,'Already settled.');
    Object.assign(price,JSON.parse(saved.rate.S));
  }
  // Reserve both provider calls before either starts. The creator pays
  // for one comparison only after both responses validate.
  const hold=price.hold*(study?.reverse?2:1),agent=price.agent;
  const quota=totals();
  if(!saved&&(quota.agent.remaining+quota.bonus.remaining<agent||quota.render.remaining<render))
    return fail(429,'Insufficient pilot credits. Local work remains free.');
  const user='STARTER#'+actor.id,lock=catalog(user,'ACTIVE');
  // A single non-renewing pilot across accounts, clients and model revisions.
  const budget=catalog('STARTER#GLOBAL','AI-PILOT');
  const ceiling={Update:{...budget,UpdateExpression:'ADD committedMicros :hold, attempts :one',
    ConditionExpression:'attribute_not_exists(committedMicros) OR committedMicros <= :available',
    ExpressionAttributeValues:{':one':N(1),':hold':N(hold),':available':N(pilotLimit-hold)}}};
  const acquire={Update:{...lock,UpdateExpression:'SET busyUntil=:until,requestId=:request',
    ConditionExpression:'attribute_not_exists(busyUntil) OR busyUntil <= :now',
    ExpressionAttributeValues:{':until':N(background?study.job.created+projectMs(study.job):now+(study?(kind==='image'?225000:workerSeconds*1000+5000):32000)),':now':N(now),':request':S(r.id)}}};

  const previous=state?{ConditionExpression:'revision=:v',ExpressionAttributeValues:{':v':state.revision}}:{ConditionExpression:'attribute_not_exists(pk)'};
  const daily=catalog(user,'DAY#'+day);
  try{
    if(!saved)await transaction([check,ceiling,acquire,{ConditionCheck:{...key,...previous}},
      {Update:{...daily,UpdateExpression:'SET pilotExpiresAt=:ttl ADD attempts :one',
        ConditionExpression:'attribute_not_exists(attempts) OR attempts < :max',
        ExpressionAttributeValues:{':ttl':N(Math.floor(now/1000)+172800),':one':N(1),':max':N(40)}}},
      {Put:{TableName:CATALOG,Item:{...receipt.Key,...(background?{rate:S(JSON.stringify(price))}:{}),task:S(task),providerModel:S(price.model),reservedMicros:N(hold),surface:S(desktop?'desktop':'web'),pilotExpiresAt:N(Math.floor(now/1000)+40*86400)},ConditionExpression:'attribute_not_exists(pk)'}}]);
  }catch(e){
    if(e.CancellationReasons?.[1]?.Code==='ConditionalCheckFailed')return fail(429,'The shared AI pilot budget is fully reserved. Try again later or use your own provider.');
    if(e.name==='TransactionCanceledException')return fail(429,'Another request is active or the pilot limit was reached. Try again later.');
    throw e;
  }
  const release={Update:{...lock,ConditionExpression:'requestId=:request',UpdateExpression:'SET busyUntil=:next',
    ExpressionAttributeValues:{':request':S(r.id),':next':N(now)}}};
  const meter={};
  let result;
  try{
    if(study?.reverse)result=await doubleCheck([body,study.reverse],price,meter,infer,meshMs);
    else if(kind==='image')result=await paint(body,price,meter,await providerKey());
    else{
    let text;
    if(background){
      meter.sent=!!saved;
      const expired=now-study.job.created>=backgroundMs;
      if(expired||saved&&!study.responseId)throw Error('Expired or uncertain submission');
      if(!saved){
        const response=await submit(body,price,meter);
        await study.checkpoint(response,response.status==='queued'?'Queued at OpenAI':'Generating');
        return respond(200,{workspace:true});
      }
      let response;
      try{response=await poll(study.responseId);}
      catch(e){
        if(e.status===404)throw e;
        await study.checkpoint({id:study.responseId},'Reconnecting');
        return respond(200,{workspace:true});
      }
      if(['queued','in_progress'].includes(response.status)){
        await study.checkpoint(response,response.status==='queued'?'Queued at OpenAI':'Generating');
        return respond(200,{workspace:true});
      }
      text=parseResponse(response,price,meter);
    }else text=await infer(body,price,meter,study?meshMs:23000);
    result=study?.previous?applyRevision(study.previous,text):study?.job.paired?verdict(text):kind==='mesh'?sculpture(text):kind==='review'?text:concept?{workspace:true,key:now+'#'+r.id,reference:decode(r,text,false,meter).model}:tuning?tuned(r,text):batch?organized(r,text):decode(r,text,desktop&&r.op!=='chat',meter);
    if(!study)output(result);
    }
  }catch{result=null;}
  // A lost response might still have been billed. Retain the full reservation.
  const cost=meter.total??(meter.sent?hold:0);
  // New visual cohorts stay separate from older mixed attempts. Keep the
  // aggregate charge (including failures) and clean samples in one write.
  const visual=kind==='mesh'||kind==='review';
  const cohort=visual?task+' · '+price.effort:task;
  const stats=catalog('STARTER#GLOBAL','COST#'+cohort);
  const sample=visual&&result&&meter.usage;
  const measured=sample?', measuredJobs :one, measuredMicros :cost, measuredInput :i, measuredOutput :o, measuredReasoning :reasoning':'';
  const counts={':cost':N(cost),':one':N(1),':ok':N(result?1:0),':i':N(meter.usage?.input||0),':o':N(meter.usage?.output||0)};
  if(sample)counts[':reasoning']=N(sample.reasoning||0);
  const reconcile=[
    {Update:{...budget,UpdateExpression:'ADD committedMicros :delta',ExpressionAttributeValues:{':delta':N(cost-hold)}}},
    {Update:{...stats,UpdateExpression:'ADD committedMicros :cost, attempts :one, completedJobs :ok, inputTokens :i, outputTokens :o'+measured,
      ExpressionAttributeValues:counts}},
    {Update:{...receipt,ConditionExpression:'attribute_not_exists(settledMicros)',UpdateExpression:'SET settledMicros=:cost, outcome=:outcome, usageJson=:usage',
      ExpressionAttributeValues:{':cost':N(cost),':outcome':S(result?'completed':meter.sent&&!meter.usage?'unknown':'failed'),':usage':S(JSON.stringify(meter.usage||{}))}}}];
  if(!result){
    if(background){
      const message=meter.usage?.output>=price.max?'Output limit reached. No member credits charged.':'Generation interrupted. No member credits charged.';
      await transaction([release,...reconcile,...study.finish('failed',null,message)]);
      return respond(200,{workspace:true});
    }
    await transaction([release,...reconcile]);
    console.warn('Unfinished Copper request',task,meter.status||0,meter.sent===true);
    return respond(422,{error:'Copper could not finish this request. No credits spent.',...(['model','chat'].includes(r.op)?{noCharge:true}:{})});
  }
  for(const [source,rows] of Object.entries(counters)){
    for(const d of Object.keys(rows))if(d<new Date(now-37*86400000).toISOString().slice(0,10))delete rows[d];
    if(!Object.keys(rows).length)delete counters[source];
  }
  const ledger=counters.starter??={};
  const row=ledger[day]??=[0,0,0,0,0,0,0];
  row[price.index]+=agent;row[6]+=render;
  if(study){
    const item={...state,...key.Key,counters:S(JSON.stringify(counters)),revision:S(r.id)};
    await transaction([check,release,...reconcile,...study.finish('ready',result,undefined,price.model),{Put:{TableName:CATALOG,Item:item,...previous}}]);
    return respond(200,{workspace:true});
  }
  // The response and an idempotent replay report this step, independent of
  // other activity on the account. No charge is inferred from a balance delta.
  if(r.op==='model')result.spent={agent,render};
  const data=result.reference??result.model;
  const writes=[],artKey=model?now+'#'+r.id:state?.artKey?.S;
  if(model){
    if(state?.lastModel&&!state.artKey)writes.push(archive(actor.id,legacy,state.lastModel.S,'original'));
    writes.push(archive(actor.id,artKey,JSON.stringify(data),concept?'concept':r.kind,price.model,r.project));
  }
  const item={...key.Key,...(artKey?{artKey:S(artKey)}:{}),counters:S(JSON.stringify(counters)),requestId:S(r.id),revision:S(r.id),
    ...(desktop&&!batch&&!concept?{}:{last:S(JSON.stringify(result))}),...(model?{lastModel:S(JSON.stringify(data))}:state?.lastModel?{lastModel:state.lastModel}:{})};
  await transaction([check,release,...reconcile,...writes,{Put:{TableName:CATALOG,Item:item,...previous}}]);
  return respond(200,{...(desktop&&r.op==='chat'?{workspace:true}:{}),...profile(),hasModel:!!item.lastModel,...(model?{key:artKey,revision:{version:1,parts:data.parts}}:{}),...output(result)});
}
exports.handler=async e=>{
  try{
    if(e.routeKey==='POST /test-signup'){
      if(ENABLED!=='yes'||process.env.SIGN_IN!=='yes'||!studioOrigin(e.headers?.origin)||
        e.isBase64Encoded||typeof e.body!=='string'||e.body.length>256)return fail(403,'Unavailable');
      let email;
      try{email=JSON.parse(e.body)?.email;}catch{}
      if(!internal(email))return fail(403,'Unavailable');
      const gate=await read({TableName:MEMBERS,Key:{id:S('!admission')}});
      if(!gate?.accepting?.BOOL||!gate.allowAethercode?.BOOL)return fail(403,'Unavailable');
      const seat=await read({TableName:MEMBERS,Key:{id:S(inviteKey(email))}});
      // Never send mail, return account data or grant membership on this route.
      if(!seat||seat.invited?.BOOL)await signIn.prepare(email);
      return respond(200,{ready:true});
    }
    if(e.routeKey==='POST /stripe-test'&&ENABLED==='yes')return await billing.webhook(e);
    if(e.routeKey==='POST /meshy-return'&&ENABLED==='yes')return await plugin.callback(e);
    if(e.studioTick===true&&!e.routeKey){
      await tick();
      if(monitoring)await health.budget(()=>read(catalog('STARTER#GLOBAL','AI-PILOT')),pilotLimit,console.warn);
      return;
    }
    if(e.studioWorker===true&&!e.routeKey){
      const result=await worker(e);
      if(uuid(e.owner)&&projectId(e.key))await progress(e.owner,e.key);
      return result;
    }
    return await (e.routeKey==='POST /desktop'?dispatch(e):handle(e));}
  catch(error){
    if(error.name==='TransactionCanceledException')return fail(409,'Project changed or a job is active. Refresh and try again.');
    if(error.name==='ConditionalCheckFailedException')return fail(403,'Account unavailable.');
    console.error('Starter operation failed',String(error.name).replace(/[^a-zA-Z]/g,'').slice(0,64));
    return fail(503,'Could not confirm the result. Check your balance before retrying.');
  }
};
