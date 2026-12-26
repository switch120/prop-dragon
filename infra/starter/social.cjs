'use strict';
// Member opt-in is independent of Studio identity, generated-work preferences,
// private projects and the offline hosted-reuse registrar.
const {randomUUID,createHash}=require('node:crypto');
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const text=(s,n)=>typeof s==='string'&&s.trim()===s&&s.length<=n&&!/[\p{Cc}\p{Cf}\p{Cs}<>@]/u.test(s);
const hash=s=>createHash('sha256').update(s).digest('hex');
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const asBytes=(s,max)=>{
 if(typeof s!=='string'||s.length>Math.ceil(max/3)*4)return 0;
 const b=Buffer.from(s,'base64');
 return b.toString('base64')===s&&b.length<=max?b.length:0;
};
const terms='community-beta-1',freeLimit=5;
function valid(r){
 const shape=(...names)=>exact(r,['op','action',...names]);
 const target=uuid(r.id);
 switch(r.action){
 case 'browse':return shape('page')&&Number.isSafeInteger(r.page)&&r.page>=0&&r.page<100;
 case 'profile':return shape('name','bio','avatar','consent')&&text(r.name,42)&&r.name.length>=2&&text(r.bio,180)&&
   ['leaf','star','moon','flame','dragon'].includes(r.avatar)&&r.consent===terms;
 case 'hide':return shape();
 case 'publish':{
   if(!shape('title','model','mode','preview','parent','consent')||r.consent!==terms||
     !text(r.title,64)||!r.title||!['showcase','reuse'].includes(r.mode)||!(r.parent===''||uuid(r.parent))||
     (r.model?.vertices?asBytes(r.preview,51840)!==51840:r.preview!==''))return false;
   const m=r.model;
   if(exact(m,['vertices'])){
     const bytes=asBytes(m.vertices,243000);
     return bytes>=27&&bytes%27===0&&!r.parent;
   }
   return exact(m,['pack','finish','extra','offset'])&&[m.pack,m.extra].every(i=>Number.isInteger(i)&&i>=0&&i<60)&&
     Number.isInteger(m.finish)&&m.finish>=0&&m.finish<=5&&Number.isInteger(m.offset)&&m.offset>=0&&m.offset<=4;
 }
 case 'follow':case 'like':case 'save':return shape('id','on')&&target&&typeof r.on==='boolean';
 case 'withdraw':case 'approve':case 'review':case 'report':return shape('id')&&target;
 case 'resource':return shape('version','consent')&&r.consent===terms&&typeof r.version==='string'&&/^[a-f0-9]{64}$/.test(r.version);
 case 'wildlife':return shape('id','version','consent')&&typeof r.id==='string'&&/^(?:grove|field)-[a-z0-9-]{1,60}$/.test(r.id)&&
   r.consent===terms&&typeof r.version==='string'&&/^[a-f0-9]{64}$/.test(r.version);
 case 'reuse':return shape('id','version','consent')&&target&&r.consent===terms&&typeof r.version==='string'&&/^[a-f0-9]{64}$/.test(r.version);
 default:return false;
 }
}
function social({wildlife,parts,original,catalog,read,rows,transaction,S,N,fail,respond,MEMBERS}){
 const base='HOSTED#COMMUNITY-V1',key=sk=>catalog(base,sk);
 const meta=(kind,id)=>key('META#'+kind+'#'+id);
 const evidence=id=>key('DATA#'+id);
 const put=(k,fields,where={})=>({Put:{...where,TableName:k.TableName,Item:{...k.Key,...fields}}});
 const remove=k=>({Delete:k});
 const fresh={ConditionExpression:'attribute_not_exists(pk)'};
 const match=x=>({ConditionExpression:'revision=:rev',ExpressionAttributeValues:{':rev':x.revision}});
 const check=(k,x)=>({ConditionCheck:{...k,...match(x)}});
 const active=id=>({ConditionCheck:{TableName:MEMBERS,Key:{id:S(id)},ConditionExpression:'#s=:s',
   ExpressionAttributeNames:{'#s':'status'},ExpressionAttributeValues:{':s':S('active')}}});
 const decode=x=>x&&JSON.parse(x.entry.S);
 const write=(k,obj,old)=>old?{Update:{...k,...match(old),UpdateExpression:'SET entry=:entry, revision=:next',
    ExpressionAttributeValues:{...match(old).ExpressionAttributeValues,':entry':S(JSON.stringify(obj)),':next':S(randomUUID())}}}:
    put(k,{entry:S(JSON.stringify(obj)),revision:S(randomUUID()),amount:N(0)},fresh);
 const ok=data=>respond(200,{workspace:true,...data});
 const missing=()=>fail(404,'This item is no longer available.');
 const blocked=()=>fail(403,'You do not have access to this action.');
 const memberActive=async id=>(await read({TableName:MEMBERS,Key:{id:S(id)},ProjectionExpression:'#s',ExpressionAttributeNames:{'#s':'status'}}))?.status?.S==='active';
 const publicProfile=(obj,row)=>({id:obj.id,name:obj.name,bio:obj.bio,avatar:obj.avatar,followers:Number(row.amount.N)});
 return async(r,actor,member,catalogOnly)=>{
  const own='HOSTED#'+actor.id,privateKey=sk=>catalog(own,'SOCIAL#'+sk);
  const ref=privateKey('IDENTITY'),link=await read(ref),me=link?.creator.S;
  const mine=me?await read(meta('C',me)):null;
  const operation=r.action,now=Date.now(),entry=decode(mine);
  const apply=async changes=>{await transaction([member.check,...changes]);return ok({done:true});};
  // Count a first delivery, not a click. The durable per-version receipt and
  // monthly increment commit together with a check of the current membership.
  const unlimited=member.owner||['Creator','Workshop','Studio'].includes(member.plan);
  const month=new Date(now).toISOString().slice(0,7),meter=privateKey('MONTH#'+month);
  const allowance=async()=>{
    const used=Number((await read(meter))?.amount.N||0);
    return {month,limit:unlimited?null:freeLimit,remaining:unlimited?null:Math.max(0,freeLimit-used)};
  };
  const exhausted=()=>fail(429,'All '+freeLimit+' new model downloads used this month. Reopen a previous copy or return next month (UTC).');
  const increment=()=>({Update:{...meter,UpdateExpression:'ADD amount :one',
    ConditionExpression:'attribute_not_exists(amount) OR amount < :cap',
    ExpressionAttributeValues:{':one':N(1),':cap':N(freeLimit)}}});
  const deliver=async(changes,limited)=>{
    try{await apply(limited?[...changes,increment()]:changes);}
    catch(e){
      if(e.name==='TransactionCanceledException'&&limited&&e.CancellationReasons?.at(-1)?.Code==='ConditionalCheckFailed')return exhausted();
      throw e;
    }
  };
  // Only audio and texture chunks are eligible for this unmetered path.
  if(operation==='resource'){
    const part=parts.find(a=>a.version===r.version);
    if(!part||part.bytes>3800000)return missing();
    let bytes;
    try{bytes=await original(part,true);}catch{return fail(503,'Resource temporarily unavailable.');}
    if(bytes?.length!==part.bytes||hash(bytes)!==part.version)return fail(503,'Resource failed verification.');
    return ok({version:part.version,terms,bytes:bytes.toString('base64')});
  }
  if(operation==='wildlife'){
    const asset=wildlife.find(a=>a.id===r.id&&a.version===r.version);
    if(!asset||asset.bytes>4000000)return missing();
    const receipt=privateKey('RECEIVED#'+r.id+'#'+asset.version);
    const seen=await read(receipt),limited=!seen&&!unlimited;
    if(limited&&(await allowance()).remaining===0)return exhausted();
    let bytes;
    try{bytes=await original(asset);}catch{return fail(503,'Original temporarily unavailable. No download used.');}
    if(bytes?.length!==asset.bytes||hash(bytes)!==asset.version)return fail(503,'Original failed verification. No download used.');
    const denied=await deliver(seen?[]:[put(receipt,{version:S(asset.version),at:N(now),terms:S(terms)},fresh)],limited);
    if(denied)return denied;
    return ok({id:r.id,version:asset.version,terms,at:Number(seen?.at.N||now),bytes:bytes.toString('base64')});
  }
  if(operation==='profile'){
   const id=me||randomUUID(),profile={id,owner:actor.id,name:r.name,bio:r.bio,avatar:r.avatar,consent:terms,at:now};
   return apply([...(me?[]:[put(ref,{creator:S(id)},fresh)]),write(meta('C',id),profile,mine)]);
  }
  if(operation==='hide'){
   if(!mine)return missing();
   if((await rows(base,'META#P#')).some(x=>decode(x).creator===me))return fail(409,'Remove your listings before hiding your profile.');
   return apply([{Delete:{...meta('C',me),...match(mine)}},remove(ref)]);
  }
  if(operation==='browse'){
   // Small beta catalog. Keep heavy previews, private edges and model data
   // out of the metadata query. Always recheck entitlement at delivery.
   const receipts=r.page===0?await rows(own,'SOCIAL#RECEIVED#','sk'):[];
   const downloads=r.page===0?{...await allowance(),received:receipts.map(x=>x.sk.S.slice('SOCIAL#RECEIVED#'.length))}:undefined;
   if(catalogOnly)return ok({me:'',moderator:false,paid:unlimited,downloads,profiles:[],items:[],more:false});
   const records=await rows(base,'META#'),edges=await rows(own,'SOCIAL#EDGE#');
   const pins=new Set(edges.map(x=>x.sk.S.slice('SOCIAL#EDGE#'.length)));
   const people=records.filter(x=>x.sk.S.startsWith('META#C#'));
   const profiles=[];
   for(let i=0;i<people.length;i+=10)await Promise.all(people.slice(i,i+10).map(async x=>{
     const obj=decode(x);
     if(await memberActive(obj.owner))profiles.push({...publicProfile(obj,x),following:pins.has('follow#'+obj.id)});
   }));
   profiles.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
   const allowed=new Set(profiles.map(p=>p.id));
   const posts=records.filter(x=>x.sk.S.startsWith('META#P#')).map(x=>{
     const p=decode(x);
     if(!allowed.has(p.creator)||p.pending&&p.creator!==me&&!member.owner)return null;
     return {id:p.id,title:p.title,creator:p.creator,mode:p.mode,version:p.version,created:p.created,
       pending:p.pending,custom:p.custom,parent:p.parent,credits:p.credits||[],likes:Number(x.amount.N),uses:Number(x.uses?.N||0),
       liked:pins.has('like#'+p.id),saved:pins.has('save#'+p.id),reported:member.owner&&!!x.flag};
   }).filter(Boolean).sort((a,b)=>b.created-a.created||a.id.localeCompare(b.id));
   const start=r.page*12;
   const items=await Promise.all(posts.slice(start,start+12).map(async p=>{
     const card=await read(key('IMAGE#'+p.id));
     if(!card)return null;
     return p.custom?{...p,preview:card.pixels.S}:{...p,design:JSON.parse(card.design.S)};
   }));
   return ok({me:me||'',moderator:member.owner,paid:unlimited,downloads,profiles,items:items.filter(Boolean),more:posts.length>start+12});
  }
  if(operation==='publish'){
   if(!mine)return fail(409,'Create a member profile before sharing.');
   const listing=(await rows(base,'META#P#')).map(decode);
   if(listing.length>=240||listing.filter(p=>p.creator===me).length>=24)return fail(409,'The beta portfolio limit has been reached.');
   const id=randomUUID(),custom=!!r.model.vertices;
   const data=JSON.stringify(r.model),version=hash('pd-model-1\n'+data);
   const post={id,creator:me,title:r.title,version,created:now,mode:r.mode,custom,pending:custom,
     parent:r.parent,consent:r.consent};
   const changes=[{Update:{...meta('C',me),...match(mine),UpdateExpression:'SET revision=:next',
      ExpressionAttributeValues:{...match(mine).ExpressionAttributeValues,':next':S(randomUUID())}}},write(meta('P',id),post),
    put(key('IMAGE#'+id),custom?{pixels:S(r.preview)}:{design:S(JSON.stringify(r.mode==='reuse'?r.model:{pack:r.model.pack,finish:r.model.finish,extra:0,offset:0}))},fresh),put(evidence(id),{model:S(data)},fresh),
    put(privateKey('GRANT#'+id),{entry:S(JSON.stringify({...post,byline:entry.name}))},fresh)];
   if(r.parent){
     const row=await read(meta('P',r.parent)),parent=decode(row);
     const receipt=await read(privateKey('RECEIVED#'+r.parent));
     if(!parent||parent.pending||parent.mode!=='reuse'||parent.custom||!receipt||receipt.version.S!==parent.version)return blocked();
     const parentCreator=await read(meta('C',parent.creator));
     if(!parentCreator)return missing();
     if(parent.creator!==me)changes.push(check(meta('C',parent.creator),parentCreator),active(decode(parentCreator).owner));
     const source=(await read(evidence(r.parent)))?.model?.S;
     if(!source)return missing();
     const original=JSON.parse(source);
     const credits=[...(parent.credits||[]),{id:parent.id,version:parent.version,title:parent.title,byline:receipt.byline.S}];
     if(credits.length>8)return fail(409,'This remix chain has reached eight generations.');
     changes[1]=write(meta('P',id),{...post,credits});
     if(original.pack!==r.model.pack)return blocked();
     changes.push(check(meta('P',r.parent),row));
   }
   await apply(changes);
   return ok({id,version,pending:custom});
  }
  const follow=operation==='follow',addr=meta(follow?'C':'P',r.id),row=await read(addr),obj=decode(row);
  const edge=privateKey('EDGE#'+operation+'#'+r.id);
  if(!obj){
    if(r.on===false)return apply([remove(edge)]);
    return missing();
  }
  const profile=follow?row:await read(meta('C',obj.creator)),creator=decode(profile);
  if(!creator)return missing();
  const author=creator.owner===actor.id;
  if(operation==='withdraw'){
    if(!author&&!member.owner)return blocked();
    return apply([{Delete:{...addr,...match(row)}},remove(evidence(r.id)),remove(key('IMAGE#'+r.id)),
     put(key('REMOVED#'+r.id),{version:S(obj.version),at:N(now),by:S(actor.id)},fresh)]);
  }
  if(!author&&!await memberActive(creator.owner))return missing();
  const guards=[...(!author?[active(creator.owner)]:[]),...(!follow?[check(meta('C',creator.id),profile)]:[])];
  if(operation==='approve'||operation==='review'){
   if(!member.owner||!obj.custom||!obj.pending)return blocked();
   if(operation==='review')return ok({model:JSON.parse((await read(evidence(r.id))).model.S)});
   if(author)return blocked();
   return apply([...guards,write(addr,{...obj,pending:false,approved:now},row)]);
  }
  if(obj.pending)return missing();
  if(operation==='report')return apply([{Update:{...addr,...match(row),UpdateExpression:'SET flag=:flag',
    ExpressionAttributeValues:{...match(row).ExpressionAttributeValues,':flag':N(now)}}}]);
  if(operation==='reuse'){
   if(obj.mode!=='reuse'||obj.version!==r.version)return blocked();
   const model=(await read(evidence(r.id)))?.model?.S;
   if(!model||hash('pd-model-1\n'+model)!==obj.version)return missing();
   const receipt=privateKey('RECEIVED#'+r.id);
   const seen=await read(receipt);
   const byline=seen?.byline.S||creator.name;
   const changes=seen?[check(addr,row)]:[
     put(receipt,{version:S(obj.version),byline:S(byline),at:N(now),terms:S(terms)},fresh),
     {Update:{...addr,...match(row),UpdateExpression:'ADD uses :one',ExpressionAttributeValues:{...match(row).ExpressionAttributeValues,':one':N(1)}}}];
   const denied=await deliver([...guards,...changes],!seen&&!author&&!unlimited);
   if(denied)return denied;
   return ok({model:JSON.parse(model),receipt:{id:r.id,version:obj.version,title:obj.title,byline,terms,at:Number(seen?.at.N||now),parent:obj.parent,credits:obj.credits||[]}});
  }
  if(author&&operation!=='save')return blocked();
  const prior=await read(edge);
  if(!!prior===r.on)return ok({done:true});
  const relation=r.on?put(edge,{at:N(now)},fresh):{Delete:{...edge,ConditionExpression:'attribute_exists(pk)'}};
  if(operation==='save')return apply([...guards,check(addr,row),relation]);
  const guard=match(row);
  return apply([...guards,relation,{Update:{...addr,...guard,UpdateExpression:'ADD amount :delta',
    ExpressionAttributeValues:{...guard.ExpressionAttributeValues,':delta':N(r.on?1:-1)}}}]);
 };
}
module.exports={social,valid};
