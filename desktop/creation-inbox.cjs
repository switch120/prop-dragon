'use strict';
// Local handoff only. The host supplies both roots. A request carries intent,
// never credentials, game bytes, arbitrary paths or permission to apply edits.
const {createHash,randomUUID}=require('node:crypto');
const {constants}=require('node:fs');
const {lstat,realpath,open,mkdir,link,unlink,opendir}=require('node:fs/promises');
const {isAbsolute,join,sep}=require('node:path');
const ttl=24*60*60*1000, maxBytes=8192, maxRequests=64;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fields=new Set(['version','id','project','createdAt','creation','revision','intent','mode','scene','node','position','rotation','scale']);
const text=(s,max)=>typeof s==='string'&&s.length>0&&s.length<=max&&s===s.trim()&&
  !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/.test(s);
const relative=s=>text(s,512)&&!/[\\:]/.test(s)&&s.split('/').every(part=>part&&!part.startsWith('.')&&part===part.trim());
const vec=(a,max)=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<=max);
function valid(r,project,id){
  if(!r||typeof r!=='object'||Array.isArray(r)||!Object.keys(r).every(k=>fields.has(k)))return false;
  if(r.version!==1||r.project!==project||r.id!==id||!Number.isSafeInteger(r.createdAt)||r.createdAt<1||
     !text(r.creation,160)||!text(r.intent,1200))return false;
  if('revision' in r&&(!Number.isSafeInteger(r.revision)||r.revision<1))return false;
  if('mode' in r&&!['files','place','replace'].includes(r.mode))return false;
  if('scene' in r&&(r.mode==='files'||!relative(r.scene)||!r.scene.endsWith('.tscn')))return false;
  if('node' in r&&(!r.scene||r.node!=='.'&&!relative(r.node)))return false;
  if('position' in r&&(r.mode!=='place'||!vec(r.position,100000)))return false;
  if('rotation' in r&&(r.mode!=='place'||!vec(r.rotation,360)))return false;
  return !('scale' in r)||r.mode==='place'&&Number.isFinite(r.scale)&&r.scale>=0.001&&r.scale<=1000;
}
function check(ok){
  if(!ok)throw Error('Unable to verify the Copper import inbox.');
}
function owned(info){
  return info.uid===process.getuid()&&!(info.mode&0o077);
}
async function directory(root,appData,create=false){
  check(isAbsolute(root)&&root!==sep&&isAbsolute(appData)&&await realpath(root)===root&&
    await realpath(appData)===appData&&appData!==root&&!appData.startsWith(root+sep));
  const app=await lstat(appData);
  check(app.isDirectory()&&app.uid===process.getuid()&&!(app.mode&0o022)&&(await lstat(root)).isDirectory());
  const project=createHash('sha256').update(root).digest('hex');
  const inbox=join(appData,'Copper imports'),dir=join(inbox,project);
  check(root!==inbox&&!root.startsWith(inbox+sep));
  for(const path of [inbox,dir]){
    if(create)await mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
    const info=await lstat(path);
    check(info.isDirectory()&&owned(info)&&await realpath(path)===path);
  }
  return {dir,project};
}
async function ids(dir){
  const out=[];
  let visited=0;
  for await(const item of await opendir(dir)){
    if(item.name.endsWith('.json')&&uuid.test(item.name.slice(0,-5)))out.push(item.name.slice(0,-5));
    if(out.length>=maxRequests||++visited>=256)break;
  }
  return out;
}
async function queue(root,appData,request){
  const {dir,project}=await directory(root,appData,true);
  const id=randomUUID(),createdAt=Date.now(),data={...request,version:1,project,id,createdAt};
  const bytes=Buffer.from(JSON.stringify(data));
  if(!valid(data,project,id)||bytes.length>maxBytes)throw Error('Invalid request');
  if((await ids(dir)).length>=maxRequests)throw Error('Inbox full');
  // Publish complete bytes exclusively. A concurrent poll skips the staging
  // name and any very brief double link until the next pass.
  const temp=join(dir,'.'+id+'.tmp');
  const file=await open(temp,'wx',0o600);
  try{
    try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}
    check(await realpath(temp)===temp);
    await link(temp,join(dir,id+'.json'));
  }finally{await unlink(temp);}
  return {id,expiresAt:createdAt+ttl};
}
async function read(dir,project,id){
  check(typeof id==='string'&&uuid.test(id));
  const path=join(dir,id+'.json'),before=await lstat(path);
  check(before.isFile()&&owned(before)&&before.nlink===1&&before.size<=maxBytes&&await realpath(path)===path);
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const info=await file.stat();
    check(info.dev===before.dev&&info.ino===before.ino&&info.nlink===1&&info.size===before.size&&owned(info));
    const bytes=Buffer.alloc(info.size+1);
    check((await file.read(bytes)).bytesRead===info.size);
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,info.size)));
    check(valid(data,project,id)&&data.createdAt<=Date.now()+30000);
    const after=await lstat(path);
    check(after.dev===info.dev&&after.ino===info.ino&&after.ctimeMs===info.ctimeMs);
    return data;
  }finally{await file.close();}
}
async function list(root,appData){
  const result=[];
  try{
    const {dir,project}=await directory(root,appData);
    for(const id of await ids(dir)){
      try{
        const data=await read(dir,project,id);
        if(data.createdAt+ttl<=Date.now())await unlink(join(dir,id+'.json'));
        else result.push(data);
      }catch{/* Incomplete, malformed or already dismissed requests are invisible. */}
    }
  }catch{/* No request directory for this project, or no verified profile. */}
  return result.sort((a,b)=>a.createdAt-b.createdAt);
}
async function dismiss(root,appData,id){
  const {dir,project}=await directory(root,appData);
  await read(dir,project,id);
  await unlink(join(dir,id+'.json'));
  return true;
}
module.exports={queue,list,dismiss};
