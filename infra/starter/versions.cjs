'use strict';
// Version 1 is the immutable Copper design. Each later version claims the
// next number atomically. No mutable pointer and no destructive rollback.
const number=n=>Number.isSafeInteger(n)&&n>=1&&n<1000000000;
const prefix=key=>'VERSION#'+key+'#';
const suffix=n=>String(n).padStart(9,'0');
// Private immutable chunks are reusable only within a member's partition.
// A revision is visible only after every chunk has been persisted.
const block=262144;
const digest=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const validWork=w=>w&&Object.keys(w).length===3&&Number.isSafeInteger(w.bytes)&&w.bytes>0&&
  Array.isArray(w.hashes)&&w.hashes.length===Math.ceil(w.bytes/block)&&w.hashes.length<=240&&w.hashes.every(digest)&&
  Array.isArray(w.counts)&&w.counts.length===5&&w.counts.every(n=>Number.isInteger(n)&&n>=0&&n<=10000);
function validVersion(r){
  const count=Object.keys(r).length;
  if(['putPieces','getPieces'].includes(r.op))return count===3&&Array.isArray(r.pieces)&&r.pieces.length>0&&
    r.pieces.length<=8&&r.pieces.every(r.op==='getPieces'?digest:s=>typeof s==='string'&&s.length>0&&s.length<=349528);
  if(r.op==='history')return count===2||count===3&&(number(r.before)||number(r.after));
  if(!number(r.base))return false;
  if(r.op==='rollback')return count===4&&number(r.target)&&r.target<r.base;
  const checkpoint='checkpoint' in r,files='work' in r;
  return r.op==='revise'&&count===5+Number(files)+Number(checkpoint)&&(!files||validWork(r.work))&&
    (!checkpoint||r.checkpoint===true)&&Array.isArray(r.parts)&&r.parts.length<=24&&
    typeof r.note==='string'&&r.note.length<=100&&!/[\p{Cc}\p{Cs}]/u.test(r.note);
}
async function versions({r,original,desktop,member,pk,db,QueryCommand,catalog,read,transaction,design,output,ok,fail,S}){
  const piece=h=>catalog(pk,'PIECE#'+h);
  const size=async h=>Number((await read({...piece(h),ProjectionExpression:'octets'}))?.octets?.N);
  const missing=()=>fail(404,'Version files incomplete. Reopen My Creations and retry.');
  if(r.op==='getPieces'){
    const pieces=await Promise.all(r.pieces.map(async h=>(await read(piece(h)))?.payload?.B));
    return pieces.every(Boolean)?ok({pieces:pieces.map(b=>Buffer.from(b).toString('base64'))}):missing();
  }
  if(r.op==='putPieces'){
    const chunks=new Map(),hashes=[];
    for(const text of r.pieces){
      const bytes=Buffer.from(text,'base64');
      if(bytes.length>block||bytes.toString('base64')!==text)return fail(400,'Invalid file data.');
      const h=require('node:crypto').createHash('sha256').update(bytes).digest('hex');
      chunks.set(h,bytes);hashes.push(h);
    }
    const puts=[];
    let total=0;
    await Promise.all([...chunks].map(async([h,bytes])=>{
      if(await size(h))return;
      const {TableName,Key}=piece(h);
      total+=bytes.length;
      puts.push({Put:{TableName,Item:{...Key,payload:{B:bytes},octets:{N:String(bytes.length)}},
        ConditionExpression:'attribute_not_exists(pk)'}});
    }));
    if(total)try{
      await transaction([member.check,{Update:{...catalog(pk,'FILE_USAGE'),UpdateExpression:'ADD octets :n',
        ConditionExpression:'attribute_not_exists(octets) OR octets<=:max',
        ExpressionAttributeValues:{':max':{N:String(268435456-total)},':n':{N:String(total)}}}},...puts]);
    }catch(e){
      if(e.CancellationReasons?.[1]?.Code==='ConditionalCheckFailed')return fail(409,'Private version storage is full (256 MiB).','capacity');
      if(e.name==='TransactionCanceledException')return fail(409,'Concurrent upload. Retry saving.');
      throw e;
    }
    return ok({hashes});
  }
  const root=JSON.parse(original);
  const stem=prefix(r.key),key=n=>catalog(pk,stem+suffix(n));
  const list=async(limit,before)=>{
    const result=await db.send(new QueryCommand({TableName:key(1).TableName,ConsistentRead:true,Limit:limit,
      KeyConditionExpression:'pk=:p AND sk BETWEEN :a AND :z',ScanIndexForward:false,
      ExpressionAttributeValues:{':p':S(pk),':a':S(stem+suffix(2)),':z':S(stem+suffix((before||1000000000)-1))}}));
    return result.Items.map(row=>JSON.parse(row.snapshot.S));
  };
  const first={version:1,parts:root.parts,surface:'Copper',note:'Original model',at:Number(r.key.split('#')[0])};
  if(r.op==='history'){
    if(r.after){
      const latest=(await list(1))[0]||first;
      return ok({rows:latest.version>r.after?[latest]:[],before:0});
    }
    const rows=r.before&&r.before<=2?[]:await list(20,r.before);
    const before=rows.length===20?rows.at(-1).version:0;
    if(!before)rows.push(first);
    return ok({rows,before});
  }
  const current=(await list(1))[0]||first;
  const originalHash=require('node:crypto').createHash('sha256').update(output({model:root}).bytes,'base64').digest('hex');
  const present=v=>({key:r.key,originalHash,revision:v,...output({model:{title:root.title,parts:v.parts}})});
  if(r.op==='creation'||r.op==='restore')return ok(present(current));
  const conflict=()=>fail(409,'A newer version exists. Open version history to load it.');
  if(r.base!==current.version||r.base>=999999999)return conflict();
  const next={version:r.base+1,at:Date.now(),surface:desktop?'Desktop':'Web'};
  if(r.op==='rollback'){
    const target=r.target===1?first:JSON.parse((await read(key(r.target)))?.snapshot?.S||'null');
    if(!target)return fail(404,'Version unavailable.');
    next.parts=target.parts;next.work=target.work;
    next.note='Restored v'+r.target;
    next.restored=r.target;
  }else{
    if(r.parts.length!==root.parts.length||r.parts.some((part,i)=>!Array.isArray(part)||part[0]!==root.parts[i][0]||
      typeof part[1]!=='string'||!/^[0-9a-f]{6}$/i.test(part[1])))return fail(400,'Invalid parts.');
    try{next.parts=design(JSON.stringify({title:root.title,parts:r.parts})).parts;}
    catch{return fail(400,'Check part positions and sizes.');}
    next.work=r.work??current.work;
    if(r.work){
      const {hashes,bytes}=r.work;
      for(let i=0;i<hashes.length;i+=16){
        const sizes=await Promise.all(hashes.slice(i,i+16).map(size));
        if(sizes.some((n,j)=>n!==Math.min(block,bytes-(i+j)*block)))return missing();
      }
    }
    if(r.checkpoint)next.checkpoint=true;
    if(!r.checkpoint&&JSON.stringify(next.work?.hashes)===JSON.stringify(current.work?.hashes)&&JSON.stringify(next.parts)===JSON.stringify(current.parts))return fail(400,'No changes to save.');
    next.note=r.note.trim()||'Updated model';
  }
  const entry=key(next.version);
  try{
    await transaction([member.check,{Put:{TableName:entry.TableName,Item:{...entry.Key,snapshot:S(JSON.stringify(next))},
      ConditionExpression:'attribute_not_exists(pk)'}}]);
  }catch(e){
    if(e.name==='TransactionCanceledException'&&e.CancellationReasons?.[1]?.Code==='ConditionalCheckFailed')return conflict();
    throw e;
  }
  return ok(present(next));
}
module.exports={validVersion,versions};
