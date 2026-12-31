'use strict';
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {join,resolve,dirname,basename,extname,sep}=require('node:path');
const {registered}=require('./game-runner.cjs');
const {identity}=require('./import-monitor.cjs');
const {GiB,reserve,keyFor,projectId,assetId,revisionId,scopes,validPath,HistoryError,check,active,
  diskFree,totals,trim,load,commit,cleanup,ensureDir,blob,source,inspect,transfer,stageBlob,readVersion,stamp}=require('./history-store.cjs');

function validHistoryRequest(r){
  if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.project!=='string'||!projectId.test(r.project))return false;
  const asset=typeof r.asset==='string'&&assetId.test(r.asset);
  if('asset' in r&&!asset)return false;
  const revision=asset&&typeof r.revision==='string'&&revisionId.test(r.revision);
  const fields=(...keys)=>Object.keys(r).every(k=>['action','project','asset',...keys].includes(k));
  switch(r.action){
    case 'status':return fields();
    case 'clear':return asset&&fields();
    case 'scope':return scopes.includes(r.scope)&&fields('scope');
    case 'limit':return Number.isInteger(r.gib)&&r.gib>=1&&r.gib<=100&&fields('gib');
    case 'pause':case 'track':return (asset||r.action==='pause')&&typeof r.enabled==='boolean'&&fields('enabled');
    case 'pin':return revision&&typeof r.enabled==='boolean'&&fields('revision','enabled');
    case 'label':return revision&&typeof r.label==='string'&&r.label.length<=80&&!/[\x00-\x1f]/.test(r.label)&&fields('revision','label');
    case 'preview':case 'save':case 'restore':return revision&&fields('revision');
    default:return false;
  }
}

function inventory(doc){
  const rows=new Map();
  for(const a of doc.assets){
    if(!['model','sound'].includes(a.kind)||!validPath(a.path)||keyFor(a.path)!==a.id||a.creation)continue;
    // A catalog tile can group byte-identical GLBs. History follows paths
    // independently so that later changes can split those tiles safely.
    for(const path of [a.path,...a.aliases||[]]){
      if(!validPath(path))continue;
      const id=keyFor(path);
      rows.set(id,{id,path,kind:a.kind,bytes:a.bytes,facts:a.facts,version:a.version});
    }
  }
  return rows;
}
function enabled(p,item){
  return p.scope!=='off'&&(p.choices[item.id]??(p.scope==='all'||p.scope==='models'&&item.kind==='model'));
}
function summary(v){
  const {hash,...visible}=v;
  return visible;
}
function requireSame(ctx,game){
  active(ctx);
  check(identity(game.root)===game.folder,'The registered folder changed. Reopen History.');
}
async function checkRegistration(ctx,game){
  const next=await registered(ctx.home,game.id);
  check(next.root===game.root,'The registered project changed.');
  requireSame(ctx,game);
}
const storageWarning='History paused to keep 10 GiB free. Free up disk space to resume.';
const quotaWarning='History paused at the shared limit. Increase the limit or free up history space.';
const errorMessage=e=>e instanceof HistoryError?e.message:'The file is unavailable. Check the game folder and available space.';
const tempFile=dir=>join(dir,'.pending-'+randomUUID());

function createHistory({now=Date.now,freeBytes=diskFree}={}){
  // Serialize transactions across projects because blobs and the quota are
  // shared. Yield between files if an interactive command is waiting.
  let tail=Promise.resolve(),polling=false,waiting=0,previousHome;
  const sessions=new Map();
  function enqueue(job){
    const run=tail.then(job);
    tail=run.catch(()=>{});
    return run;
  }
  async function openStore(ctx){
    const store=await load(ctx);
    if(previousHome!==ctx.home){
      sessions.clear();
      await cleanup(ctx,store);
      previousHome=ctx.home;
    }
    return store;
  }
  async function gameFor(ctx,store,id){
    const {root}=await registered(ctx.home,id),folder=identity(root);
    const p=store.data.projects[id]??{folder,scope:'off',paused:false,choices:{},files:{}};
    check(p.folder===folder,'This registered folder was replaced. Reconnect the original folder to access its history.');
    let session=sessions.get(id);
    if(!session||session.folder!==folder){
      session={folder,pending:new Map(),problems:new Map()};
      sessions.set(id,session);
    }
    const doc=await ctx.catalog(id,session.revision);
    check(doc?.id===id&&!doc.failed,'The game catalog is unavailable. Reconnect the original folder.');
    if(doc.assets){
      session.rows=inventory(doc);
      session.revision=doc.revision;
    }
    check(session.rows&&session.revision===doc.revision,'The catalog changed. Please try again.');
    const game={id,root,folder,p,session,rows:session.rows};
    requireSame(ctx,game);
    return game;
  }
  async function state(ctx,store,game,asset,extra){
    const {p,rows,session}=game;
    const items=[],usage=totals(store.data);
    let needed=0;
    for(const item of rows.values()){
      const {id,path,kind,bytes}=item,file=p.files[id],on=enabled(p,item);
      const reason=on?session.problems.get(id):undefined;
      const ready=file&&file.version===item.version&&!session.pending.has(id)&&
        fs.existsSync(blob(store.dir,file.versions[0].hash));
      const state=!on?'off':reason?'skipped':ready?'protected':'pending';
      if(state==='pending')needed+=bytes;
      items.push({id,path,kind,bytes,enabled:on,state,reason,count:file?.versions.length??0});
    }
    for(const [id,file] of Object.entries(p.files))if(!rows.has(id)){
      const item={id,path:file.path,kind:file.kind};
      items.push({...item,bytes:file.versions[0].bytes,enabled:enabled(p,item),state:'missing',count:file.versions.length});
    }
    const free=await freeBytes(ctx.home);
    active(ctx);
    return {project:game.id,scope:p.scope,paused:p.paused,limit:store.data.limit,free,reserve,used:usage.used,
      pinned:usage.pinned,needed,items,issue:session.issue,revision:session.revision,
      revisions:asset?p.files[asset]?.versions.map(summary)??[]:[],...extra};
  }
  async function saveProject(ctx,store,game,p){
    requireSame(ctx,game);
    const next={...store.data,projects:{...store.data.projects,[game.id]:p}};
    await commit(ctx,store,next);
    game.p=p;
  }
  function clear(game,id){
    game.session.pending.delete(id);game.session.problems.delete(id);
  }
  async function room(ctx,data,bytes){
    // Leave enough room for the atomic metadata replacement as well.
    const overhead=Buffer.byteLength(JSON.stringify(data))+65536;
    check(await freeBytes(ctx.home)>=reserve+bytes+overhead,storageWarning);
  }
  async function capture(ctx,store,game,item,meta,protect){
    const file=source(game.root,item.path);
    // Skip expensive reads while a capture cannot fit on disk.
    const currentVersion=game.p.files[item.id]?.versions[0];
    if(!currentVersion||currentVersion.bytes!==meta.bytes)await room(ctx,store.data,meta.bytes);
    const {hash}=await transfer(ctx,file,meta);
    const current=game.p.files[item.id],same=current?.versions[0].hash===hash;
    const target=blob(store.dir,hash),exists=fs.existsSync(target);
    if(exists){
      const verified=await inspect(target,true);
      check(verified.bytes===meta.bytes,'A stored version has changed. Check history storage.');
      await transfer(ctx,target,verified,{hash});
    }
    const extra=exists?0:meta.bytes;
    await room(ctx,store.data,extra);
    const limit=store.data.limit;
    const usage=totals(store.data);
    if(!usage.blobs.has(hash)&&usage.used+extra>limit){
      // Protect the version being restored as well as the current original.
      const plan=trim(store.data,now(),limit-extra,false);
      check(plan.used+extra<=limit&&(!protect||plan.next.projects[game.id].files[item.id].versions.some(v=>v.id===protect)),quotaWarning);
      await checkRegistration(ctx,game);
      await commit(ctx,store,plan.next);
      game.p=store.data.projects[game.id];
    }
    let published=false;
    try{
      if(!exists){
        ensureDir(store.dir);
        const tmp=tempFile(store.dir);
        try{
          await stageBlob(ctx,file,meta,tmp,hash);
          await room(ctx,store.data,0);
          await checkRegistration(ctx,game);
          ensureDir(store.dir);
          fs.renameSync(tmp,target);published=true;
        }finally{await fs.promises.unlink(tmp).catch(()=>{});}
      }
      await checkRegistration(ctx,game);
      check((await inspect(file)).stamp===meta.stamp,'The file changed during capture. Retrying.');
      const versions=game.p.files[item.id]?.versions??[];
      const row={path:item.path,kind:item.kind,stamp:meta.stamp,version:item.version,versions:same?versions:[
        {hash,id:randomUUID(),time:now(),bytes:meta.bytes,pin:false,facts:item.facts},...versions]};
      const p={...game.p,files:{...game.p.files,[item.id]:row}};
      await saveProject(ctx,store,game,p);
      clear(game,item.id);
    }catch(error){
      if(published&&!totals(store.data).blobs.has(hash))await fs.promises.unlink(target).catch(()=>{});
      throw error;
    }
  }

  async function scan(ctx,store,game){
    const {session,rows}=game;
    if(game.p.paused||game.p.scope==='off')return;
    // Don't repeatedly walk unchanged projects. Retry failed/unstable files
    // even when catalog notifications coalesce or a disk fills up.
    if(session.clean&&session.clean===session.revision&&now()-session.checked<60000)return;
    session.issue=undefined;session.clean=undefined;
    const queue=[];
    for(const item of rows.values()){
      if(!enabled(game.p,item))continue;
      try{
        const meta=await inspect(source(game.root,item.path));
        active(ctx);
        const saved=game.p.files[item.id];
        if(saved&&saved.stamp===meta.stamp&&saved.version===item.version&&fs.existsSync(blob(store.dir,saved.versions[0].hash))){
          clear(game,item.id);continue;
        }
        const last=session.pending.get(item.id);
        if(last?.stamp!==meta.stamp)session.pending.set(item.id,{stamp:meta.stamp,time:now()});
        else if(now()-last.time>=2000)queue.push({item,meta});
      }catch(e){active(ctx);session.problems.set(item.id,errorMessage(e));}
    }
    for(const id of new Set([...session.pending.keys(),...session.problems.keys()])){
      if(!rows.has(id)||!enabled(game.p,rows.get(id)))clear(game,id);
    }
    const start=Date.now();
    for(const {item,meta} of queue){
      if(waiting||ctx.yieldWork?.()||Date.now()-start>1200)break;
      try{await capture(ctx,store,game,item,meta);}
      catch(e){
        active(ctx);
        const reason=errorMessage(e);
        if(reason===storageWarning||reason===quotaWarning){session.issue=reason;break;}
        session.problems.set(item.id,reason);
      }
    }
    if(!session.pending.size&&!session.problems.size){
      session.clean=session.revision;session.checked=now();
    }
  }
  async function poll(ctx){
    if(polling||waiting||!ctx.active())return;
    polling=true;
    try{
      await enqueue(async()=>{
        const store=await openStore(ctx);
        for(const [id,p] of Object.entries(store.data.projects)){
          if(waiting||ctx.yieldWork?.()||!ctx.active())return;
          if(p.scope==='off'||p.paused)continue;
          try{await scan(ctx,store,await gameFor(ctx,store,id));}
          catch(e){
            const s=sessions.get(id);
            if(s){s.clean=undefined;s.issue=errorMessage(e);}
          }
        }
        if(ctx.active()){
          const plan=trim(store.data,now());
          if(plan.count)await commit(ctx,store,plan.next);
        }
      });
    }finally{polling=false;}
  }

  async function saveAs(ctx,store,entry,v){
    const path=await ctx.savePath(basename(entry.path));
    if(!path)return 'Save canceled.';
    active(ctx);
    const registry=JSON.parse(await fs.promises.readFile(join(ctx.home,'projects.json'),'utf8'));
    const folder=dirname(path);
    const outside=root=>!resolve(path).toLowerCase().startsWith(resolve(root).toLowerCase()+sep);
    check(resolve(path)===path&&await fs.promises.realpath(folder)===folder&&
      extname(path).toLowerCase()===extname(entry.path).toLowerCase()&&
      [ctx.home,...Object.values(registry)].every(outside),'Choose a new file of the same type outside your game folders and Desktop profile.');
    check(!fs.lstatSync(path,{throwIfNoEntry:false}),'Choose a new file name. Save as never replaces a file.');
    check(await freeBytes(folder)>=reserve+v.bytes,storageWarning);
    const temp=tempFile(folder);
    try{
      await readVersion(ctx,store.dir,v,{target:temp});
      active(ctx);
      // link is exclusive even if the user picked a name now in use.
      fs.linkSync(temp,path);
    }finally{await fs.promises.unlink(temp).catch(()=>{});}
    return 'Version saved separately.';
  }

  async function restore(ctx,store,game,id,v){
    const item=game.rows.get(id);
    check(item,'The original is missing. Use Save as to recover a separate file.');
    const file=source(game.root,item.path),meta=await inspect(file);
    const reviewed=(await transfer(ctx,file,meta)).hash;
    check(reviewed!==v.hash,'The game file already matches this version.');
    const go=await ctx.confirm('Restore this version to the game?',
      file+'\n\nReplace the current file with the version from '+new Date(v.time).toLocaleString()+
      ' ('+v.bytes.toLocaleString()+' bytes). The current file will stay in History. Godot may import the change.','Restore to game');
    if(!go)return 'Restore canceled.';
    await checkRegistration(ctx,game);
    check((await inspect(file)).stamp===meta.stamp,'The original changed during confirmation. Reopen History.');
    // Verify the old version before making any change. Protect unobserved edits
    // first, including those made while automatic capture was paused.
    const temp=tempFile(dirname(file));
    check(await freeBytes(dirname(file))>=reserve+v.bytes,storageWarning);
    try{
      await readVersion(ctx,store.dir,v,{target:temp,mode:meta.mode});
      if(game.p.files[id].versions[0].hash!==reviewed)await capture(ctx,store,game,item,meta,v.id);
      await readVersion(ctx,store.dir,game.p.files[id].versions[0],{});
      await room(ctx,store.data,0);
      await checkRegistration(ctx,game);
      // No await between the final identity check and atomic replacement.
      check(fs.realpathSync(file)===file&&stamp(fs.lstatSync(file,{bigint:true}))===meta.stamp,
        'The original changed during restore. No file was replaced.');
      const prepared=fs.lstatSync(temp);
      check(prepared.isFile()&&prepared.nlink===1&&prepared.size===v.bytes);
      fs.renameSync(temp,file);
      const versions=[{...v,id:randomUUID(),time:now(),pin:false,restored:true,label:undefined},...game.p.files[id].versions];
      const row={...game.p.files[id],stamp:stamp(fs.lstatSync(file,{bigint:true})),versions};
      try{
        await saveProject(ctx,store,game,{...game.p,files:{...game.p.files,[id]:row}});
      }catch{throw new HistoryError('The file was restored but the history entry could not be saved. Check History before continuing.');}
      clear(game,id);
      game.session.clean=undefined;
      return 'Version restored to the game. The previous file is in History.';
    }finally{await fs.promises.unlink(temp).catch(()=>{});}
  }

  async function handle(ctx,r){
    check(validHistoryRequest(r),'Invalid history request.');
    const store=await openStore(ctx),game=await gameFor(ctx,store,r.project);
    const {session,p}=game,id=r.asset;
    const extra={};
    if(['track','scope','pause'].includes(r.action)){
      const next={...p,choices:{...p.choices}};
      if(r.action==='scope'){
        next.scope=r.scope;next.paused=false;
        if(r.scope==='models'||r.scope==='all')next.choices={};
      }else if(r.action==='pause')next.paused=r.enabled;
      else{
        check(game.rows.has(id)||p.files[id],'Refresh the game catalog and choose a local model or sound.');
        if(next.scope==='off'&&r.enabled){next.scope='selected';next.choices={};next.paused=false;}
        next.choices[id]=r.enabled;
      }
      await saveProject(ctx,store,game,next);
      session.issue=undefined;session.clean=undefined;
      session.pending.clear();session.problems.clear();
    }else if(r.action==='clear'){
      const file=p.files[id],item=game.rows.get(id);
      check(file&&(!item||!enabled(p,item)),'Turn off tracking for this asset first.');
      check(!file.versions.some(v=>v.pin),'Unpin saved versions before clearing history.');
      if(await ctx.confirm('Permanently clear history for this asset?',
        file.path+'\n\nRemove all '+file.versions.length+' saved versions on this Mac. The game file will stay in place. This cannot be undone.','Clear history')){
        await checkRegistration(ctx,game);
        const files={...p.files};
        delete files[id];
        await saveProject(ctx,store,game,{...p,files,choices:{...p.choices,[id]:false}});
        clear(game,id);
        session.issue=undefined;
        extra.notice='History cleared for this asset.';
      }else extra.notice='History kept.';
    }else if(r.action==='limit'){
      const limit=r.gib*GiB;
      const plan=trim(store.data,now(),limit,false);
      check(plan.used<=limit,'This limit cannot hold the latest versions and pins. Choose a higher limit.');
      if(plan.count&&!await ctx.confirm('Reduce history storage?',
        'This will permanently remove '+plan.count+' earlier unpinned versions across projects in this Desktop profile. Current versions and pins will remain.','Remove versions')){
        extra.notice='Limit unchanged.';
      }else{
        plan.next.limit=limit;
        await commit(ctx,store,plan.next);
        game.p=store.data.projects[game.id]??game.p;
        for(const s of sessions.values()){s.issue=undefined;s.clean=undefined;}
      }
    }else if(r.action!=='status'){
      const file=p.files[id],v=file?.versions.find(v=>v.id===r.revision);
      check(v,'This version is no longer available. Refresh History.');
      if(r.action==='pin'||r.action==='label'){
        const update=r.action==='pin'?{pin:r.enabled}:{label:r.label.trim()||undefined};
        const row={...file,versions:file.versions.map(row=>row===v?{...v,...update}:row)};
        await saveProject(ctx,store,game,{...p,files:{...p.files,[id]:row}});
      }else if(r.action==='save')extra.notice=await saveAs(ctx,store,file,v);
      else if(r.action==='restore')extra.notice=await restore(ctx,store,game,id,v);
      else extra.preview=(await readVersion(ctx,store.dir,v,{preview:true})).content;
    }
    return state(ctx,store,game,id,extra);
  }

  function request(ctx,r){
    waiting++;
    return enqueue(()=>handle(ctx,r)).finally(()=>waiting--);
  }
  return {poll,request};
}
module.exports={createHistory,validHistoryRequest,HistoryError};
