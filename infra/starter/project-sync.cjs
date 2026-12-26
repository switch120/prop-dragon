'use strict';
// The caller supplies a workspace key, never a member ID, bucket, or object
// key. Keep the original brief and gallery records intact during upgrades.
const {createHash,randomUUID}=require('node:crypto');
const block=2*1024*1024;
const digest=b=>createHash('sha256').update(b).digest('hex');
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const natural=n=>Number.isSafeInteger(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER-1;
const text=(s,n)=>typeof s==='string'&&s.length<=n&&!/[\p{Cc}\p{Cs}]/u.test(s);
const identifier=s=>typeof s==='string'&&/^(?:[a-f0-9]{64}|[a-f0-9-]{36})$/.test(s);
const labels=a=>Array.isArray(a)&&a.length<=40&&a.every(t=>text(t,80));
const only=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
const kinds=['model','sound','animation','rig','image','source'];
function validEntry(e){
  if(!only(e,['id','name','kind','tags','collections','review','note','preview','uses','facts','size','source','file','model','stamp'])||
    !identifier(e.id)||!text(e.name,160)||!e.name.trim()||/[\\/]/.test(e.name)||!kinds.includes(e.kind)||
    !labels(e.tags)||e.collections!==undefined&&!labels(e.collections)||!['','review','keep','replace'].includes(e.review)||!text(e.note,600)||
    !natural(e.uses)||!natural(e.size)||!['game','studio','import','foundation'].includes(e.source))return false;
  if(e.model!==undefined&&!identifier(e.model)||e.stamp!==undefined&&!hash(e.stamp))return false;
  if(e.preview!==undefined&&(!text(e.preview,8500)||!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(e.preview)))return false;
  const f=e.facts;
  if(f!==undefined&&(!only(f,['triangles','instances','textures','bones','clips'])||!labels(f.clips)||
    ![f.triangles,f.instances,f.textures,f.bones].every(natural)))return false;
  const a=e.file;
  return a===undefined||only(a,['name','size','parts'])&&text(a.name,160)&&!/[\\/]/.test(a.name)&&
    /\.(glb|wav|mp3|ogg|flac|m4a|mp4|mov|webm|png|jpe?g|webp|pdanimation|pdrig|pdsound|blend)$/i.test(a.name)&&
    natural(a.size)&&a.size>0&&a.size<=32*block&&a.size===e.size&&Array.isArray(a.parts)&&
    a.parts.length===Math.ceil(a.size/block)&&a.parts.every(hash);
}
function valid(r){
  const n=Object.keys(r).length;
  switch(r.action){
    case 'linkFolder':return n===4&&identifier(r.id)&&r.id.length===36;
    case 'list':return n===5&&typeof r.since==='string'&&r.since.length<=40&&(r.after===''||identifier(r.after));
    case 'history':return n===5&&identifier(r.id)&&natural(r.before);
    case 'put':return n===5&&hash(r.hash)&&typeof r.bytes==='string'&&r.bytes.length<=2796204;
    case 'get':return n===4&&hash(r.hash);
    case 'commit':return n===4&&Array.isArray(r.changes)&&r.changes.length>=1&&r.changes.length<=8&&
      new Set(r.changes.map(c=>c?.entry?.id)).size===r.changes.length&&
      r.changes.every(c=>only(c,['entry','base','nonce'])&&natural(c.base)&&identifier(c.nonce)&&validEntry(c.entry))&&
      Buffer.byteLength(JSON.stringify(r))<=98000;
    default:return false;
  }
}
function service({catalog,read,rows,db,QueryCommand,transaction,S,N,guard,loadProjects,respond,fail,limits}){
  const ok=data=>respond(200,{workspace:true,...data});
  const usageKey=pk=>catalog(pk,'PROJECT_USAGE');
  const prefix=key=>'SYNC#'+key+'#';
  const keyFor=(pk,key,h)=>pk.slice(7)+'/'+key+'/'+h;
  const object=async(action,Key,Body)=>{
    const {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand}=require('@aws-sdk/client-s3');
    const client=new S3Client({maxAttempts:2});
    const Command={put:PutObjectCommand,get:GetObjectCommand,remove:DeleteObjectCommand}[action];
    try{
      const result=await client.send(new Command({Bucket:process.env.PROJECT_BUCKET,Key,...(Body?{Body}:{})}));
      if(action==='get')return Buffer.from(await result.Body.transformToByteArray());
    }finally{client.destroy();}
  };
  async function purge(pk,key,member){
    const stem=prefix(key);
    const all=await rows(pk,stem,'sk,octets');
    // A deletion marker already fences new commits. Release only the rows
    // removed by this transaction, so interrupted cleanup is safe to resume.
    while(all.length){
      const batch=all.splice(0,40);
      const parts=batch.filter(i=>i.sk.S.startsWith(stem+'B#'));
      for(let i=0;i<parts.length;i+=5)await Promise.all(parts.slice(i,i+5).map(item=>
        object('remove',keyFor(pk,key,item.sk.S.slice(-64)))));
      const bytes=batch.reduce((n,item)=>n+Number(item.octets?.N||0),0);
      const drop=batch.map(item=>({Delete:{...catalog(pk,item.sk.S),ConditionExpression:'attribute_exists(pk)'}}));
      if(bytes)drop.push({Update:{...usageKey(pk),UpdateExpression:'SET revision=:v ADD octets :n',
        ExpressionAttributeValues:{':v':S(randomUUID()),':n':N(-bytes)}}});
      await transaction([member.check,...drop]);
    }
  }
  async function run(r,actor,member){
    const pk='HOSTED#'+actor.id,project=await loadProjects(pk);
    if(!project.projects.some(p=>p.key===r.key))return fail(404,'Open a saved Cloud project.');
    const check=guard(project.key,project.prior);
    const stem=prefix(r.key),key=id=>catalog(pk,stem+id);
    const put=(k,fields)=>({Put:{TableName:k.TableName,Item:{...k.Key,...fields}}});
    const fresh=(k,fields)=>{const op=put(k,fields);op.Put.ConditionExpression='attribute_not_exists(pk)';return op;};
    const index=key('INDEX'),usage=usageKey(pk),meter=await read(usage),cap=limits(member.plan);
    const month=new Date().toISOString().slice(0,7);
    const stored=Number(meter?.octets?.N||0);
    const used=name=>meter?.period?.S===month?Number(meter[name].N):0;
    const totals={stored,capacity:cap.storage,upload:used('incoming'),download:used('outgoing'),transfer:cap.download};
    function reserve(bytes,upload,download){
      if(bytes&&stored+bytes>cap.storage||totals.upload+upload>cap.upload||totals.download+download>cap.download)return;
      const op=put(usage,{period:S(month),revision:S(randomUUID()),octets:N(stored+bytes),
        incoming:N(totals.upload+upload),outgoing:N(totals.download+download)});
      Object.assign(op.Put,meter?{ConditionExpression:'revision=:v',ExpressionAttributeValues:{':v':meter.revision}}:
        {ConditionExpression:'attribute_not_exists(pk)'});
      return op;
    }
    const full=()=>fail(409,'Project storage or monthly transfer limit reached. Your local changes are safe.','capacity');
    if(r.action==='list'||r.action==='history'){
      const history=r.action==='history',revision=(await read(index))?.revision.S||'empty';
      if(!history&&!r.after&&r.since===revision)return ok({unchanged:true,revision,totals});
      const start=history?'V#'+r.id+'#':'A#',after=history?r.before&&String(r.before).padStart(16,'0'):r.after;
      const page=await db.send(new QueryCommand({TableName:index.TableName,ConsistentRead:true,Limit:history?15:64,
        KeyConditionExpression:'pk=:p AND begins_with(sk,:s)',ExpressionAttributeValues:{':p':S(pk),':s':S(stem+start)},
        ScanIndexForward:!history,...(after?{ExclusiveStartKey:key(start+after).Key}:{})}));
      const entries=page.Items.map(i=>JSON.parse(i.entry.S));
      return ok({revision,totals,entries,after:page.LastEvaluatedKey?(history?entries.at(-1).version:entries.at(-1).id):null});
    }
    const chunk=h=>key('B#'+h);
    if(r.action==='put'||r.action==='get'){
      const part=chunk(r.hash),prior=await read(part),path=keyFor(pk,r.key,r.hash);
      if(r.action==='get'){
        if(!prior?.ready?.BOOL)return fail(404,'Missing project file.');
        const charge=reserve(0,0,Number(prior.octets.N));
        if(!charge)return full();
        await transaction([member.check,check,charge]);
        const bytes=await object('get',path);
        if(digest(bytes)!==r.hash)return fail(409,'File integrity check failed.');
        return ok({bytes:bytes.toString('base64')});
      }
      const bytes=Buffer.from(r.bytes,'base64');
      if(!bytes.length||bytes.length>block||digest(bytes)!==r.hash||bytes.toString('base64')!==r.bytes)return fail(400,'Invalid project upload.');
      if(prior?.ready?.BOOL)return ok({stored:true});
      const charge=reserve(prior?0:bytes.length,bytes.length,0);
      if(!charge)return full();
      await transaction([member.check,check,charge,...prior?[]:[fresh(part,{octets:N(bytes.length)})]]);
      await object('put',path,bytes);
      try{
        await transaction([member.check,check,{Update:{...part,ConditionExpression:'attribute_exists(pk)',
          UpdateExpression:'SET ready=:t',ExpressionAttributeValues:{':t':{BOOL:true}}}}]);
      }catch(error){
        if(await read(catalog(pk,'DELETED#'+r.key)))await object('remove',path);
        throw error;
      }
      return ok({stored:true});
    }
    const actions=[],entries=[],parts=new Map();
    let bytes=0;
    for(const {base,entry,nonce} of r.changes){
      const current=key('A#'+entry.id),old=await read(current),previous=old&&JSON.parse(old.entry.S);
      if(previous?.nonce===nonce){entries.push(previous);continue;}
      if((previous?.version||0)!==base)return ok({conflict:previous||null,id:entry.id});
      const file=entry.file;
      if(file)for(const [i,h] of file.parts.entries()){
        if(!parts.has(h))parts.set(h,await read(chunk(h)));
        const part=parts.get(h);
        if(!part?.ready?.BOOL||Number(part.octets.N)!==Math.min(block,file.size-i*block))
          return fail(409,'Incomplete upload. Retry syncing.');
      }
      const version=base+1,next={...entry,nonce,version,updated:Date.now()};
      const payload=JSON.stringify(next),length=Buffer.byteLength(payload);
      bytes+=length;
      actions.push(put(current,{entry:S(payload)}),
        fresh(key('V#'+entry.id+'#'+String(version).padStart(16,'0')),{entry:S(payload),octets:N(length)}));
      entries.push(next);
    }
    if(actions.length){
      const charge=reserve(bytes,0,0);
      if(!charge)return full();
      await transaction([member.check,check,charge,put(index,{revision:S(randomUUID())}),...actions]);
    }
    return ok({entries});
  }
  return {run,purge};
}
module.exports={valid,service};
