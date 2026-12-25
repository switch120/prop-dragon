'use strict';
const {fork}=require('node:child_process');
const fs=require('node:fs/promises');
const {join,sep}=require('node:path');
const {randomBytes,createHash}=require('node:crypto');

const memberId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
async function privateDirectory(home){
  await fs.mkdir(home,{recursive:true,mode:0o700});
  const stat=await fs.lstat(home);
  if(!stat.isDirectory()||stat.uid!==process.getuid()||await fs.realpath(home)!==home||(stat.mode&0o077))
    throw Error('Unsafe native profile');
}
// A local catalog can include paid provider credentials and private project paths.
// Bind it to an immutable member identifier before the first database launch.
async function bindProfile(home,subject,approveExisting){
  if(typeof subject!=='string'||!memberId.test(subject))throw Error('Invalid member');
  await privateDirectory(home);
  const file=join(home,'member-id');
  const entries=await fs.readdir(home);
  if(!entries.includes('member-id')){
    if(entries.length && !await approveExisting())return false;
    await fs.writeFile(file,subject+'\n',{mode:0o600,flag:'wx'});
  }
  const info=await fs.lstat(file);
  if(!info.isFile()||info.uid!==process.getuid()||info.nlink!==1)throw Error('Unsafe member file');
  const linked=(await fs.readFile(file,'utf8')).trim();
  if(!memberId.test(linked))throw Error('Invalid member file');
  return linked===subject;
}

// Select only after identity verification. The original catalog and Chromium
// partition stay in place. No files, credentials or drafts migrate on switch.
async function memberWorkspace(root,subject,approveExisting){
  const first=join(root,'native');
  let declined=false;
  if(await bindProfile(first,subject,async()=>{
    declined=!await approveExisting();
    return !declined;
  }))return {profile:first,partition:'persist:studio-native'};
  if(declined)return null;
  const profiles=join(root,'profiles'),directory=join(profiles,subject);
  await privateDirectory(profiles);
  await privateDirectory(directory);
  const profile=join(directory,'native');
  if(!await bindProfile(profile,subject,()=>false))throw Error('Invalid workspace binding');
  return {profile,partition:'persist:studio-member-'+subject,home:directory};
}

function service(root,home,userHome,port=19150,onExit=()=>{},agent){
  let child,ready=false,closed;
  let key;
  async function stop(){
    if(!child)return;
    child.kill('SIGTERM');
    await closed;
  }
  async function start(){
    if(child)throw Error('Studio already running');
    await fs.mkdir(home,{recursive:true,mode:0o700});
    if(await fs.realpath(home)!==home||((await fs.stat(home)).mode&0o077))throw Error('Unsafe native profile');
    await fs.mkdir(join(home,'jobs'),{recursive:true,mode:0o700});
    await fs.writeFile(join(home,'projects.json'),'{}',{mode:0o600,flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
    key=randomBytes(32).toString('hex');
    child=fork(join(root,'desktop/service.cjs'),[],{cwd:root,execArgv:[],stdio:['ignore','ignore','ignore','ipc'],
      env:{HOME:userHome,PATH:'/usr/bin:/bin',NODE_ENV:'production',ELECTRON_RUN_AS_NODE:'1',
        ...(agent?{PD_CONNECTED:'1'}:{}),PD_PORT:String(port),PD_SESSION:key,PD_NATIVE_HOME:home}});
    const source=child;
    if(agent)source.on('message',async message=>{
      if(message?.op!=='agent'||child!==source)return;
      let reply;
      try{reply={result:await agent(message)};}
      catch(e){reply={error:e.name==='AccountError'?e.message:'Prop Dragon AI unavailable.'};}
      if(child===source&&source.connected)source.send({op:'agentResult',id:message.id,...reply},()=>{});
    });
    closed=new Promise(resolve=>child.once('close',()=>{child=null;ready=false;resolve();onExit();}));
    try{
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Studio startup timed out')),90000);
        closed.then(()=>{clearTimeout(timer);reject(Error('Native service stopped'));});
        child.once('error',reject);
        child.on('message',message=>{if(message==='ready'){clearTimeout(timer);ready=true;resolve();}});
      });
    }catch(e){await stop();throw e;}
  }
  async function add(folder){
    const dir=await fs.realpath(folder);
    if(dir==='/'||!(await fs.lstat(join(dir,'project.godot'))).isFile()||
      [home,root].some(p=>p===dir||dir.startsWith(p+sep)||p.startsWith(dir+sep)))throw Error('Invalid game folder');
    const file=join(home,'projects.json');
    const entries=JSON.parse(await fs.readFile(file,'utf8'));
    const id=createHash('sha256').update(dir).digest('hex').slice(0,16);
    entries[id]=dir;
    await fs.writeFile(file+'.new',JSON.stringify(entries),{mode:0o600});
    await fs.rename(file+'.new',file);
    return id;
  }
  return {start,stop,add,get key(){return key;},online:()=>ready};
}
module.exports={service,bindProfile,memberWorkspace};

// Only accept the authenticated service's returned GLB. Never take a destination
// from the renderer. Serialize local commits so late network responses
// cannot replace newer models. Desktop keeps stable paths across edits.
let commits=Promise.resolve();
function keepCreation(profile,result){
  const task=commits.then(()=>materialize(profile,result));
  commits=task.catch(()=>{});
  return task;
}
async function materialize(profile,{name,bytes,key,revision,originalHash}){
  if(!/^[A-Za-z0-9 -]{1,40}\.glb$/.test(name)||typeof bytes!=='string'||bytes.length>2000000)throw Error('Invalid model');
  const data=Buffer.from(bytes,'base64');
  if(data.length<20||data.toString('ascii',0,4)!=='glTF'||data.readUInt32LE(4)!==2||data.readUInt32LE(8)!==data.length)
    throw Error('Invalid GLB');
  const hash=createHash('sha256').update(data).digest('hex');
  const library=join(profile,'creations');
  for(const folder of [profile,library])await privateDirectory(folder);
  let folder=hash;
  if(revision){
    if(!/^[a-f0-9]{64}$/.test(originalHash)||!Number.isSafeInteger(revision.version)||revision.version<1||
      typeof key!=='string'||!/^\d{13}#(?:legacy|[0-9a-f-]{36})$/.test(key))throw Error('Invalid revision');
    // Reuse the original content-addressed directory for pre-upgrade models.
    // Distinct creations can have identical original GLBs.
    const unique=createHash('sha256').update('creation:'+key).digest('hex');
    folder=originalHash;
    await privateDirectory(join(library,folder));
    const owner=join(library,folder,'.creation');
    await fs.writeFile(owner,key,{flag:'wx',mode:0o600}).catch(e=>{if(e.code!=='EEXIST')throw e;});
    if(!(await fs.lstat(owner)).isFile())throw Error('Unsafe creation');
    if(await fs.readFile(owner,'utf8')!==key)folder=unique;
  }
  const dir=join(library,folder);
  await privateDirectory(dir);
  async function once(path,content){
    const temp=join(library,'.'+randomBytes(16).toString('hex'));
    await fs.writeFile(temp,content,{flag:'wx',mode:0o600});
    try{
      await fs.link(temp,path);
    }catch(e){
      if(e.code!=='EEXIST'||!(await fs.lstat(path)).isFile()||!(await fs.readFile(path)).equals(content))throw e;
    }finally{await fs.unlink(temp);}
  }
  await once(join(library,'project.godot'),Buffer.from('config_version=5\n[application]\nconfig/name="My Creations"\n'));
  const file=join(dir,name);
  if(!revision)await once(file,data);
  else{
    const read=async path=>{
      const stat=await fs.lstat(path).catch(e=>{if(e.code!=='ENOENT')throw e;});
      if(!stat)return;
      if(!stat.isFile()||stat.size>2000000||stat.nlink!==1)throw Error('Invalid local file');
      return fs.readFile(path);
    };
    const prior=await read(file);
    const previous=prior&&createHash('sha256').update(prior).digest('hex');
    const marker=h=>join(dir,'.'+h+'.json');
    if(previous){
      const known=JSON.parse(String(await read(marker(previous))||'null'));
      if(known?known.key!==key||known.revision.version>revision.version:previous!==originalHash)
        throw Error('Local file changed or newer than this version');
    }
    // A marker only applies to matching content. An interrupted rename
    // therefore leaves the previous GLB paired with its previous version.
    const replace=async(path,content)=>{
      const temp=join(library,'.'+randomBytes(16).toString('hex'));
      await fs.writeFile(temp,content,{mode:0o600,flag:'wx'});
      await fs.rename(temp,path);
    };
    await replace(marker(hash),JSON.stringify({key,revision}));
    if(!previous)await once(file,data);
    else if(hash!==previous)await replace(file,data);
  }
  return {path:folder+'/'+name,hash,key,revision};
}
module.exports.keepCreation=keepCreation;

// Dedicated, per-model drop folder outside the scanned Godot project.
// Only the connected member's profile is used. Never accept a renderer path.
async function editFolder(profile,key){
  if(typeof key!=='string'||!/^\d{13}#(?:legacy|[0-9a-f-]{36})$/.test(key))throw Error('Invalid creation');
  const root=join(profile,'edits'),folder=join(root,createHash('sha256').update('creation:'+key).digest('hex'));
  for(const path of [profile,root,folder])await privateDirectory(path);
  return folder;
}
async function editFiles(profile,key){
  const folder=await editFolder(profile,key),files=[];
  const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=require('node:fs').constants;
  let remaining=60*1024*1024;
  for(const name of (await fs.readdir(folder)).sort()){
    if(name.startsWith('.')||!/[.](?:blend|glb|pdrig|pdanimation|pdsound|wav|ogg|mp3)$/i.test(name))continue;
    const fd=await fs.open(join(folder,name),O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
    try{
      const stat=await fd.stat();
      if(!stat.isFile()||stat.nlink!==1||stat.uid!==process.getuid()||stat.size>remaining||files.length>=100||!stat.size)
        throw Error('Invalid edit');
      const bytes=Buffer.alloc(stat.size);
      const {bytesRead}=await fd.read(bytes,0,bytes.length,0);
      if(bytesRead!==bytes.length||(await fd.stat()).mtimeMs!==stat.mtimeMs)throw Error('Edit still saving');
      remaining-=bytes.length;
      files.push({name,bytes:new Uint8Array(bytes)});
    }finally{await fd.close();}
  }
  return files;
}
Object.assign(module.exports,{editFolder,editFiles});
