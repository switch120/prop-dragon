'use strict';
const {fork}=require('node:child_process');
const fs=require('node:fs/promises');
const {join,sep}=require('node:path');
const {randomBytes,createHash}=require('node:crypto');

function service(root,home,userHome,port=19150,onExit=()=>{}){
  let child,ready=false,closed;
  const key=randomBytes(32).toString('hex');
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
    child=fork(join(root,'desktop/service.cjs'),[],{cwd:root,execArgv:[],stdio:['ignore','ignore','ignore','ipc'],
      env:{HOME:userHome,PATH:'/usr/bin:/bin',NODE_ENV:'production',ELECTRON_RUN_AS_NODE:'1',
        PD_PORT:String(port),PD_SESSION:key,PD_NATIVE_HOME:home}});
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
    entries[createHash('sha256').update(dir).digest('hex').slice(0,16)]=dir;
    await fs.writeFile(file+'.new',JSON.stringify(entries),{mode:0o600});
    await fs.rename(file+'.new',file);
  }
  return {start,stop,add,key,online:()=>ready};
}
module.exports={service};
