'use strict';
// One private content store per native profile. Only the main process can
// resolve a game path, choose an export destination or modify the index.
const fs=require('node:fs');
const {open,lstat,realpath,readFile,readdir,statfs,unlink}=fs.promises;
const {join,resolve,extname,dirname}=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const GiB=1024**3, reserve=10*GiB, maximum=256*1024**2, maxIndex=32*1024**2;
const flags=fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK;
const digest=/^[0-9a-f]{64}$/;
const projectId=/^[0-9a-f]{16}$/;
const assetId=/^[0-9a-f]{24}$/;
const revisionId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const keyFor=path=>createHash('sha256').update(path).digest('hex').slice(0,24);
const scopes=['off','selected','models','all'];
const validPath=path=>typeof path==='string'&&path.length<4096&&/\.(glb|wav|ogg|mp3)$/i.test(path)&&
  !/[\\\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(path)&&path.split('/').every(s=>s&&!s.startsWith('.'));
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
class HistoryError extends Error{}
function check(ok,message='History storage could not be verified. Check the local profile.'){
  if(!ok)throw new HistoryError(message);
}
function active(ctx){
  check(ctx.active(),'The active Desktop session changed. Reopen History.');
}
async function diskFree(dir){
  const info=await statfs(dir);
  return info.bavail*info.bsize;
}
function privateItem(info){
  return info.uid===process.getuid()&&!(info.mode&0o077);
}
function privateDir(dir){
  const info=fs.lstatSync(dir);
  check(info.isDirectory()&&privateItem(info)&&fs.realpathSync(dir)===dir);
}
function validate(data){
  check(data?.v===1&&Number.isSafeInteger(data.limit)&&data.limit>=GiB&&data.limit<=100*GiB);
  for(const [project,p] of Object.entries(data.projects)){
    check(projectId.test(project)&&typeof p.folder==='string'&&scopes.includes(p.scope)&&typeof p.paused==='boolean');
    for(const [id,choice] of Object.entries(p.choices))check(assetId.test(id)&&typeof choice==='boolean');
    for(const [id,item] of Object.entries(p.files)){
      check(validPath(item.path)&&id===keyFor(item.path)&&Array.isArray(item.versions)&&item.versions.length);
      for(const v of item.versions){
        check(revisionId.test(v.id)&&digest.test(v.hash)&&Number.isSafeInteger(v.bytes)&&v.bytes>0&&v.bytes<=maximum&&
          Number.isSafeInteger(v.time)&&typeof v.pin==='boolean');
      }
    }
  }
}
function totals(data){
  const blobs=new Map(),pinned=new Set();
  let used=0,pinBytes=0;
  for(const p of Object.values(data.projects))for(const f of Object.values(p.files))for(const v of f.versions){
    if(!blobs.has(v.hash)){blobs.set(v.hash,v.bytes);used+=v.bytes;}
    if(v.pin&&!pinned.has(v.hash)){pinned.add(v.hash);pinBytes+=v.bytes;}
  }
  return {blobs,used,pinned:pinBytes};
}
// Plan removals on a separate manifest. A failed reduction never loses
// protected files. Removing one reference may not free a shared blob.
function trim(data,now,limit=data.limit,age=true){
  const next=structuredClone(data),candidates=[],refs=new Map(),protectedHashes=new Set();
  let {used}=totals(next);
  for(const p of Object.values(next.projects))for(const f of Object.values(p.files)){
    let unpinned=0;
    for(const [i,v] of f.versions.entries()){
      refs.set(v.hash,(refs.get(v.hash)||0)+1);
      if(!i||v.pin){protectedHashes.add(v.hash);continue;}
      unpinned++;
      candidates.push({f,v,expired:age&&(unpinned>10||now-v.time>30*86400000)});
    }
  }
  candidates.sort((a,b)=>Number(b.expired)-Number(a.expired)||a.v.time-b.v.time);
  let count=0;
  for(const {f,v,expired} of candidates){
    if(!expired&&used<=limit)break;
    if(!expired&&protectedHashes.has(v.hash))continue;
    f.versions.splice(f.versions.indexOf(v),1);
    count++;
    refs.set(v.hash,refs.get(v.hash)-1);
    if(!refs.get(v.hash))used-=v.bytes;
  }
  return {next,count,used};
}
async function load(ctx){
  active(ctx);
  privateDir(ctx.home);
  const dir=join(ctx.home,'asset-history'),file=join(dir,'index.json');
  let data={v:1,limit:3*GiB,projects:{}};
  if(fs.lstatSync(dir,{throwIfNoEntry:false})){
    privateDir(dir);
    const info=fs.lstatSync(file,{throwIfNoEntry:false});
    if(info){
      check(info.isFile()&&privateItem(info)&&info.nlink===1&&info.size<=maxIndex);
      data=JSON.parse(await readFile(file,'utf8'));
      validate(data);
    }
  }
  return {data,dir};
}
function ensureDir(dir){
  privateDir(dirname(dir));
  if(!fs.lstatSync(dir,{throwIfNoEntry:false}))fs.mkdirSync(dir,{mode:0o700});
  privateDir(dir);
}
function blob(dir,hash){
  check(digest.test(hash));
  return join(dir,hash+'.blob');
}
// Publish the index before dropping unreferenced content. Interruptions
// can only leave unreferenced files, reclaimed on the next service start.
async function commit(ctx,store,next){
  const {dir,data}=store;
  const before=totals(data),after=totals(next);
  check(after.used<=next.limit,'The history limit would be exceeded.');
  const bytes=Buffer.from(JSON.stringify(next));
  check(bytes.length<=maxIndex,'History index is full. Free some history before continuing.');
  active(ctx);ensureDir(dir);
  const temp=join(dir,'.pending-'+randomUUID());
  try{
    const fd=await open(temp,'wx',0o600);
    try{await fd.writeFile(bytes);await fd.sync();}finally{await fd.close();}
    active(ctx);privateDir(dir);
    fs.renameSync(temp,join(dir,'index.json'));
    store.data=next;
    for(const hash of before.blobs.keys())if(!after.blobs.has(hash))await unlink(blob(dir,hash)).catch(()=>{});
  }finally{await unlink(temp).catch(()=>{});}
}
async function cleanup(ctx,store){
  const {dir,data}=store;
  if(!fs.existsSync(dir))return;
  const {blobs}=totals(data);
  for(const name of await readdir(dir)){
    if(!/^\.pending-[a-f0-9-]{36}$/.test(name)&&
      (!/^[a-f0-9]{64}\.blob$/.test(name)||!fs.existsSync(join(dir,'index.json'))||blobs.has(name.slice(0,64))))continue;
    active(ctx);privateDir(dir);
    const path=join(dir,name),stat=await lstat(path);
    if(stat.isFile()&&stat.nlink===1&&privateItem(stat))await unlink(path);
  }
}
function source(root,path){
  check(validPath(path)&&resolve(root,path)===join(root,path),'Unsupported asset path.');
  return join(root,path);
}
async function inspect(file,internal=false){
  const stat=await lstat(file,{bigint:true});
  check(stat.isFile()&&stat.nlink===1n&&stat.size>0n&&stat.size<=BigInt(maximum)&&await realpath(file)===file,
    'Choose a regular game file up to 256 MiB with no links.');
  if(internal)check(stat.uid===BigInt(process.getuid())&&(stat.mode&0o077n)===0n);
  return {stamp:stamp(stat),bytes:Number(stat.size),mode:Number(stat.mode&0o777n)};
}
// Stream large inputs. Never materialize a full file in memory except for
// an explicitly requested preview. Recheck metadata on both ends of a read.
async function transfer(ctx,file,meta,{target,hash,preview=false,mode=0o600}={}){
  active(ctx);
  const input=await open(file,flags);
  let out,created=false;
  try{
    check(stamp(await input.stat({bigint:true}))===meta.stamp,'The file changed. Try again.');
    if(target){
      check(await realpath(dirname(target))===dirname(target));
      out=await open(target,'wx',mode);created=true;
    }
    const sum=createHash('sha256'),content=preview?Buffer.alloc(meta.bytes):undefined;
    const buffer=Buffer.allocUnsafe(Math.min(1024**2,meta.bytes));
    let position=0;
    while(position<meta.bytes){
      active(ctx);
      const {bytesRead}=await input.read(buffer,0,Math.min(buffer.length,meta.bytes-position),position);
      check(bytesRead,'The file changed. Try again.');
      const part=buffer.subarray(0,bytesRead);
      sum.update(part);
      if(content)part.copy(content,position);
      if(out)await out.writeFile(part);
      position+=bytesRead;
    }
    const actual=sum.digest('hex');
    check(!hash||actual===hash,'The stored file failed verification. The original is unchanged.');
    check(stamp(await input.stat({bigint:true}))===meta.stamp&&(await inspect(file)).stamp===meta.stamp,
      'The source changed while reading. Try again.');
    if(out)await out.sync();
    active(ctx);
    return {hash:actual,content};
  }catch(error){
    if(created)await unlink(target).catch(()=>{});
    throw error;
  }finally{await input.close();await out?.close();}
}
// On macOS use an independent copy-on-write file where possible. A clone
// still counts at its full logical size. Verify the stored bytes regardless
// of how the volume implemented copying. Never invoke project executables.
async function stageBlob(ctx,file,meta,target,hash){
  if(process.platform==='darwin'&&meta.bytes>=1024**2){
    const execFile=require('node:util').promisify(require('node:child_process').execFile);
    active(ctx);
    try{
      await execFile('/bin/cp',['-cPn',file,target],{timeout:30000,env:{LANG:'C'}});
    }catch{
      await unlink(target).catch(()=>{});
      return transfer(ctx,file,meta,{target,hash});
    }
    const stored=await inspect(target);
    check(stored.bytes===meta.bytes,'The asset changed during capture.');
    await fs.promises.chmod(target,0o600);
    return transfer(ctx,target,await inspect(target,true),{hash});
  }
  return transfer(ctx,file,meta,{target,hash});
}
async function readVersion(ctx,dir,v,options){
  privateDir(dir);
  const path=blob(dir,v.hash),meta=await inspect(path,true);
  check(meta.bytes===v.bytes,'The stored file size changed.');
  return transfer(ctx,path,meta,{...options,hash:v.hash});
}
module.exports={GiB,reserve,maximum,keyFor,projectId,assetId,revisionId,scopes,validPath,HistoryError,check,active,
  diskFree,totals,trim,load,commit,cleanup,ensureDir,blob,source,inspect,transfer,stageBlob,readVersion,stamp};
