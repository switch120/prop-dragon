'use strict';
const fs=require('node:fs');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
const {registered}=require('./game-runner.cjs');

// The active member's private native profile owns the grants. A copy of a
// project, a replacement folder at the same path or an ordinary Play approval
// must never opt a project into unattended code execution.
function grant(home,id){
  if(!/^[a-f0-9]{16}$/.test(id))throw Error('Invalid project');
  const info=fs.lstatSync(home);
  if(!info.isDirectory()||fs.realpathSync(home)!==home||info.uid!==process.getuid()||(info.mode&0o077))throw Error('Unsafe profile');
  return join(home,'import-trust-'+id+'.json');
}
function identity(root){
  const s=fs.lstatSync(root,{bigint:true});
  if(!s.isDirectory()||fs.realpathSync(root)!==root)throw Error('Project folder changed');
  return [s.dev,s.ino,s.birthtimeNs].join(':');
}
function save(home,id,root,folder){
  const path=grant(home,id),temp=path+'.'+randomUUID();
  try{
    fs.writeFileSync(temp,JSON.stringify({version:1,home,id,root,folder}),{flag:'wx',mode:0o600});
    fs.renameSync(temp,path);
  }finally{fs.rmSync(temp,{force:true});}
}

function importMonitor(){
  const enabled=new Map();
  let polling=false,generation=0;
  return {
    projects:()=>[...enabled.keys()],
    clear(){generation++;enabled.clear();},
    remove(id){
      const entry=enabled.get(id);
      if(!entry)return;
      fs.rmSync(grant(entry.home,id),{force:true});
      enabled.delete(id);
    },
    // Leave offline drives alone. No watcher runs until registration and
    // directory identity have both been checked in this signed-in session.
    async restore(home){
      this.clear();
      const token=generation;
      for(const file of await fs.promises.readdir(home).catch(()=>[])){
        if(token!==generation)return;
        const id=/^import-trust-([a-f0-9]{16})\.json$/.exec(file)?.[1];
        if(!id)continue;
        try{
          const path=grant(home,id);
          const info=fs.lstatSync(path);
          if(!info.isFile()||info.nlink!==1||info.uid!==process.getuid()||(info.mode&0o077)||info.size>16384)continue;
          const saved=JSON.parse(fs.readFileSync(path,'utf8'));
          if(saved?.version!==1||saved.id!==id||saved.home!==home)continue;
          const {root}=await registered(home,id);
          if(token!==generation)return;
          if(root===saved.root&&identity(root)===saved.folder)enabled.set(id,{home,root,folder:saved.folder});
        }catch{/* Missing, unreadable or malformed grants never enable execution. */}
      }
    },
    async enable(home,id,confirm,active){
      const token=generation;
      const {root}=await registered(home,id);
      const folder=identity(root);
      if(!active()||!await confirm('Trust this project for background imports?',root+
        '\n\nGodot can run project code and write import files now, after changes by anyone, and when you reopen Desktop. This permission is saved for your account on this Mac. The game stays closed. Turn it off in Run history.','Enable background imports'))return;
      const next=await registered(home,id);
      if(token!==generation||!active())return;
      if(next.root!==root||identity(root)!==folder)throw Error('Project folder changed');
      save(home,id,root,folder);
      enabled.set(id,{root,home,folder});
    },
    async poll(read,available,prepare,failed){
      if(polling||!enabled.size||!available())return;
      polling=true;
      try{
        const rows=await read();
        if(!available())return;
        for(const [id,entry] of enabled){
          const row=rows.find(p=>p.id===id);
          if(entry.suspended||!row?.revision||row.failed)continue;
          if(entry.seen!==row.revision){
            entry.seen=row.revision;
            if(entry.done)continue;
          }
          if(entry.done===entry.seen)continue;
          try{
            if(identity(entry.root)!==entry.folder){this.remove(id);failed(id);return;}
            if(!available()||enabled.get(id)!==entry)return;
            await prepare(id,entry);
            entry.done=entry.seen;
          }catch{
            if(enabled.get(id)===entry){entry.suspended=true;failed(id);}
          }
          return;
        }
      }finally{polling=false;}
    }
  };
}
module.exports={importMonitor,identity};
