'use strict';
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process');
const {readFile,lstat,realpath,access,mkdtemp,rm,writeFile}=require('node:fs/promises');
const {constants}=require('node:fs');
const {join,isAbsolute}=require('node:path');
const engine='/Applications/Godot.app/Contents/MacOS/Godot';

// Resolve the project exclusively from the active profile. Never accept an
// executable, working directory, flags or a process ID from the web view.
async function registered(home,project){
  if(!/^[a-f0-9]{16}$/.test(project))throw Error();
  const registry=join(home,'projects.json');
  if(await realpath(registry)!==registry)throw Error();
  const root=JSON.parse(await readFile(registry,'utf8'))[project];
  if(!isAbsolute(root)||root==='/'||/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(root)||await realpath(root)!==root)throw Error();
  const file=join(root,'project.godot');
  const info=await lstat(file);
  if(!info.isFile()||info.nlink!==1||!info.size||info.size>4*1024*1024)throw Error();
  return {root,config:await readFile(file)};
}

// One atomic record per confirmed launch. Keep the summaries separate from
// project files and record incomplete launches even if Studio quits mid-run.
function checkpoint(current){
  if(current.background)return;
  const dir=join(current.home,'game-runs',current.project);
  const report=current.report;
  try{
    for(const path of [join(current.home,'game-runs'),dir]){
      if(!fs.existsSync(path))fs.mkdirSync(path,{mode:0o700});
      const stat=fs.lstatSync(path);
      if(fs.realpathSync(path)!==path||!stat.isDirectory()||(stat.mode&0o077)||stat.uid!==process.getuid())throw Error();
    }
    const temp=join(dir,'.'+randomUUID());
    delete report.unsaved;
    fs.writeFileSync(temp,JSON.stringify({...report,outcome:report.outcome||'Interrupted'}),{flag:'wx',mode:0o600});
    fs.renameSync(temp,join(dir,report.id+'.json'));
  }catch{report.unsaved=true;}
}

// Read only the local checkout. No staging, remote lookup or GitHub token.
// A linked worktree has a .git file instead of a directory.
async function revision(root){
  try{
    const entry=await lstat(join(root,'.git'));
    if(!entry.isFile()&&!entry.isDirectory())return;
    const run=require('node:util').promisify(require('node:child_process').execFile);
    const {stdout}=await run('/usr/bin/git',['--no-optional-locks','-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null',
      'status','--porcelain=v2','-z','--branch','--untracked-files=normal','--ignore-submodules=all','--','.'],
      {cwd:root,timeout:4000,maxBuffer:4194304,env:{HOME:process.env.HOME,PATH:'/usr/bin:/bin',GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0'}});
    const lines=stdout.split('\0');
    const branch=lines.find(s=>s.startsWith('# branch.head '))?.slice(14);
    const commit=lines.find(s=>s.startsWith('# branch.oid '))?.slice(13);
    if(!branch||!commit||!/^([a-f0-9]{40,64}|\(initial\))$/.test(commit))return;
    return {branch:branch.slice(0,150),commit,dirty:lines.some(s=>/^[12u?] /.test(s))};
  }catch{return undefined;}
}

// Godot restarts its counter for each task (and again after preparing files).
// Only forward known stages and a simple asset basename to the live view.
const stages=new Map([
  ['first_scan_filesystem','Scanning project files'],['update_scripts_classes','Registering scripts'],
  ['_update_scan_actions','Checking assets for changes'],['preload_reimporting_scene','Preparing scenes'],
  ['reimport','Importing assets'],['import','Importing a scene'],['loading_editor_layout','Loading editor layout']
]);
function progress(current,text){
  const match=/^\[\s*(?:(\d{1,3})%|DONE)\s*\]\s+(\w+)(?:\s*\|\s*(.*))?$/.exec(text);
  if(!match)return;
  const [,value,key,detail='']=match;
  let stage=stages.get(key);
  if(!stage||Number(value)>100)return;
  const updatedMs=importTime(current);
  if(!value){
    current.progress=key==='import'&&current.batch?{...current.batch,updatedMs}:{stage:'Waiting for the next Godot step',updatedMs};
    return;
  }
  if(key==='reimport'){
    if(/^(Started |Preparing files|Executing pre-)/.test(detail))stage='Preparing assets';
    if(/^(Finalizing |Executing post-)/.test(detail))stage='Finalizing assets';
  }
  const asset=key==='import'?current.batch?.asset:
    /^(?:reimport|_update_scan_actions)$/.test(key)&&/^[\w][\w .()-]{0,145}\.(?:glb|gltf|obj|fbx|blend|dae|png|jpe?g|svg|webp|tga|exr|hdr|wav|ogg|mp3|ttf|otf)$/i.test(detail)?detail:undefined;
  current.progress={stage,percent:Number(value),asset,updatedMs};
  if(key!=='import')current.batch=key==='reimport'?current.progress:undefined;
}

// Texture compression can be quiet for minutes. Check only the cache directory
// timestamp, without enumerating files or following a redirected cache.
async function cacheActivity(current){
  const dir=join(current.copy||current.root,'.godot','imported');
  try{
    if(await realpath(dir)!==dir)return;
    const info=await lstat(dir);
    const changed=Math.floor(info.mtimeMs)-current.start-current.pausedMs;
    if(info.isDirectory()&&changed>0&&changed<=Date.now()-current.start)current.cacheMs=changed;
  }catch{/* Cache may not exist yet. */}
}

// A partial import creates .godot/imported immediately. Only a clean exit of
// the full importer can mark this cache ready. Keep receipts outside the game.
function privateFile(home,name){
  const dir=fs.lstatSync(home);
  if(!dir.isDirectory()||fs.realpathSync(home)!==home||dir.uid!==process.getuid()||(dir.mode&0o077))throw Error();
  return join(home,name);
}
function receipt(home,project){
  return privateFile(home,'full-import-'+project+'.json');
}

// The game implements the preset. Check for a known handler, never execute
// launch scripts or interpret project/renderer data as Godot arguments.
async function supportsOpenRoutes(root,config){
  if(!/^[ \t]*config\/name[ \t]*=[ \t]*"Broadcast Zed"[ \t]*\r?$/m.test(config.toString()))return false;
  const file=join(root,'game','main.gd');
  try{
    const stat=await lstat(file);
    if(!stat.isFile()||stat.nlink!==1||stat.size>1024*1024||await realpath(file)!==file)return false;
    return /"--open-routes"\s+in\s+OS\.get_cmdline_user_args\(\)/.test(await readFile(file,'utf8'));
  }catch{return false;}
}
async function playtestPreset(home,project,choice,game){
  const {root,config}=game??await registered(home,project);
  if(!await supportsOpenRoutes(root,config)){
    if(choice!==undefined)throw Error();
    return null;
  }
  const path=privateFile(home,'playtest-'+project+'.json');
  if(choice!==undefined){
    if(!['standard','open-routes'].includes(choice))throw Error();
    const temp=join(home,'.'+randomUUID());
    fs.writeFileSync(temp,JSON.stringify({root,preset:choice}),{flag:'wx',mode:0o600});
    try{fs.renameSync(temp,path);}finally{fs.rmSync(temp,{force:true});}
    return choice;
  }
  try{
    const stat=fs.lstatSync(path);
    if(stat.isFile()&&stat.nlink===1&&stat.size<=8192&&stat.uid===process.getuid()&&!(stat.mode&0o077)){
      const saved=JSON.parse(fs.readFileSync(path,'utf8'));
      if(saved.root===root&&saved.preset==='open-routes')return 'open-routes';
    }
  }catch{/* A new project or unreadable preference always uses normal play. */}
  return 'standard';
}
function presetNote(preset){
  if(!preset)return '';
  return preset==='open-routes'?'\n\nUnlocked solo · All gates open, all 10 guns and 15,000 credits. Unranked. Weapon mastery can still advance.':'\n\nStandard · Normal game progression.';
}
function cacheKey(root,config,catalog){
  if(!catalog)return;
  const path=join(root,'.godot','imported');
  const info=fs.lstatSync(path,{bigint:true});
  if(!info.isDirectory()||fs.realpathSync(path)!==path)return;
  const binary=fs.statSync(engine,{throwIfNoEntry:false});
  return require('node:crypto').createHash('sha256').update(config).update(JSON.stringify([
    root,catalog,binary?.mtimeMs,String(info.dev),String(info.ino),String(info.birthtimeNs),String(info.mtimeNs)
  ])).digest('hex');
}
function ready(home,project,root,config,catalog){
  try{
    const path=receipt(home,project);
    const file=fs.lstatSync(path);
    return file.isFile()&&file.nlink===1&&file.size===64&&file.uid===process.getuid()&&!(file.mode&0o077)&&
      cacheKey(root,config,catalog)===fs.readFileSync(path,'utf8');
  }catch{return false;}
}
function recordImport(current,success){
  if(current.report.quick)return;
  try{
    const path=receipt(current.home,current.project);
    if(!success){fs.rmSync(path,{force:true});return;}
    const key=cacheKey(current.root,current.config,current.catalog);
    if(key)fs.writeFileSync(path,key,{mode:0o600,flag:'wx'});
  }catch{/* An unavailable cache or profile keeps Quick play as the default. */}
}

function playDialog(message,detail,button,cold,parallel=false){
  const note=parallel?'Full import continues in the background.':
    cold?'The full import is not ready. Quick Play is recommended.':'The full import is ready. Godot will check for changes.';
  return {type:'question',message,detail:detail+'\n\n'+note+
    '\n\nQuick Play uses a temporary copy with lighter textures (up to 1,024 px where supported) and a separate Godot save folder. Linked files and native plugins are skipped.',
    buttons:parallel?['Cancel','Quick Play']:['Cancel',button,'Quick Play'],defaultId:parallel?1:cold?2:1,cancelId:0};
}

function importTime(current){
  return Math.max(0,(current.launched||current.pausedAt||Date.now())-current.start-current.pausedMs);
}

function gameRunner(notify,{launch=spawn,available=()=>access(engine,constants.X_OK),stage,catalogRevision=async()=> 'local'}={}){
  let task,last;
  const state=()=>task?.discard?{phase:'stopping'}:{
    phase:task?.phase||'idle',project:task?.project,report:task?.report||last,
    progress:task&&!task.launched?{...task.progress,cacheMs:task.cacheMs,cold:task.cold,paused:!!task.pausedAt,copying:!!task.copying,background:task.background}:undefined
  };
  function update(current){
    const now=Date.now();
    current.report.importMs=importTime(current);
    current.report.playMs=current.launched?now-current.launched:0;
  }
  // Parse only engine progress, counters and project-relative script locations. Never
  // retain stdout, arbitrary print() contents, absolute paths or credentials.
  function observe(current,stream,phase){
    if(!stream)return;
    let partial='';
    function line(value){
      const text=value.replace(/\x1b\[[0-9;]*m/g,'').trim();
      if(phase==='importing')progress(current,text);
      const report=current.report;
      const fps=/^(?:Project )?FPS:\s*(\d+(?:\.\d+)?)\b/i.exec(text);
      if(fps&&phase==='running'&&Number(fps[1])<=100000){
        const n=Number(fps[1]);
        report.fps=n;
        if(report.min===undefined||n<report.min){
          report.min=n;report.lowAtMs=Date.now()-current.launched;
        }
        if(n<30)report.below30++;
        if(n<60)report.below60++;
        if(!report.samples)report.firstSampleMs=Date.now()-current.launched;
        if(report.samples%report.stride===0)report.series.push(n);
        if(report.series.length===601){
          report.series=report.series.filter((_,i)=>i%2===0);report.stride*=2;
        }
        report.samples++;
        report.mean=(report.mean??0)+(n-(report.mean??0))/report.samples;
        report.recent=[...report.recent.slice(-29),n];
      }
      const issue=/^(SCRIPT ERROR|ERROR|WARNING):/.exec(text);
      if(issue){
        if(issue[1]==='WARNING')report.warnings++;else report.errors++;
        report.issues=[{type:issue[1],phase,atMs:current.launched?Date.now()-current.launched:importTime(current)},...report.issues.slice(0,19)];
      }
      if(report.issues[0]&&!report.issues[0].location){
        const location=/(res:\/\/[a-zA-Z0-9_ ./-]{1,160}\.(?:gd|cs|gdshader):[0-9]+)/.exec(text);
        if(location)report.issues[0].location=location[1];
      }
    }
    stream.setEncoding('utf8');
    stream.on('data',data=>{
      if(task!==current||current.phase!==phase)return;
      const chunks=(partial+data).split(/[\r\n]/);
      partial=chunks.pop().slice(-2048);
      for(const chunk of chunks)line(chunk);
    });
    stream.once('end',()=>{if(task===current&&partial)line(partial);});
  }
  function finish(current,error){
    if(task!==current)return;
    clearInterval(current.timer);
    if(current.copy)void rm(current.copy,{recursive:true,force:true,maxRetries:2}).catch(()=>{
      console.warn('Could not remove a temporary playtest copy.');
    });
    update(current);
    current.report.outcome=current.phase==='stopping'?'Stopped':error?'Failed':'Exited';
    checkpoint(current);
    if(current.report.unsaved)error='Could not save the run report. Check free space and profile permissions.';
    if(!current.background)last=current.discard?undefined:current.report;
    task=undefined;
    notify({...state(),error});
  }
  function startPhase(current,phase){
    const root=current.copy||current.root;
    const args=phase==='importing'?['--headless','--path',root,'--import']:['--path',root,'--print-fps'];
    if(phase==='running'&&current.report.preset==='open-routes')args.push('--','--open-routes');
    if(phase==='importing')recordImport(current,false);
    const child=launch(engine,args,{cwd:root,shell:false,stdio:['ignore','pipe','pipe'],env:{
      HOME:process.env.HOME,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',TMPDIR:process.env.TMPDIR,LANG:'en_US.UTF-8'
    }});
    current.child=child;
    current.phase=phase;
    if(phase==='running')current.launched=Date.now();
    update(current);
    observe(current,child.stdout,phase);
    observe(current,child.stderr,phase);
    child.once('error',()=>{if(current.child===child)finish(current,'Could not start Godot. Check the installation in Applications.');});
    child.once('close',async (code,signal)=>{
      if(task!==current||current.child!==child)return;
      current.child=null;
      current.report.exit=signal||String(code);
      if(current.phase==='stopping')return finish(current);
      if(code!==0)return finish(current,phase==='importing'?'Godot import failed. Check the project in the editor.':'Godot exited unexpectedly.');
      if(phase==='running')return finish(current);
      // An exit can already be queued when the pause signal is accepted.
      if(current.pausedAt)await new Promise(resolve=>{current.resume=resolve;});
      if(task!==current)return;
      if(!current.report.errors&&!current.discard)recordImport(current,true);
      if(current.background)return finish(current,current.report.errors?'Godot reported errors during background import. Check the project in the editor.':undefined);
      try{
        const next=await registered(current.home,current.project);
        if(task!==current)return;
        if(!current.active()||next.root!==current.root||!next.config.equals(current.config))throw Error();
        if(current.report.preset==='open-routes'&&!await supportsOpenRoutes(root,current.config))throw Error();
        if(current.copy&&(current.report.errors||await realpath(root)!==root)){
          return finish(current,'Quick play could not import this project. Use Play game for the full project.');
        }
        if(task!==current||!current.active())return finish(current,'Session changed during import.');
        delete current.report.exit;
        startPhase(current,'running');
      }catch{finish(current,'Project or session changed during import. Check it before playing again.');}
    });
    notify(state());
  }
  async function prepareCopy(current){
    const {root,config,project,copying}=current;
    try{
      const temp=await realpath(require('node:os').tmpdir());
      current.copy=await mkdtemp(join(temp,'pd-play-'));
      await stage(root,current.copy,copying.signal);
      const next=await registered(current.home,project);
      if(next.root!==root||!next.config.equals(config)||!(await readFile(join(current.copy,'project.godot'))).equals(config))throw Error();
      // Redirect Godot's standard user:// location for this preview only.
      // A platform suffix in project.godot takes priority over override.cfg.
      const preview=config.toString().replace(/^[ \t]*(?:application\/)?config\/(?:use_custom_user_dir|custom_user_dir_name)(?:\.[^=\r\n]+)?\s*=.*$/gm,'');
      await writeFile(join(current.copy,'project.godot'),preview);
      await writeFile(join(current.copy,'override.cfg'),'[application]\nconfig/use_custom_user_dir=true\nconfig/custom_user_dir_name="Prop Dragon/Quick Play/'+project+'"\n',{flag:'wx'});
      copying.signal.throwIfAborted();
      if(!current.active()||task!==current)throw Error();
      current.copying=undefined;
      startPhase(current,'importing');
    }catch{finish(current,copying.signal.aborted?undefined:'Could not prepare Quick play. Check disk space or use Play game for the full project.');}
  }
  return {
    state,
    clear(){
      if(task)task.discard=true;
      last=undefined;
    },
    async start(home,project,confirm,active,backgroundRoot){
      if(task||!active())throw Error();
      await available();
      const {root,config}=await registered(home,project);
      if(!active()||task)throw Error();
      const catalog=await catalogRevision(project);
      if(task||!active())throw Error();
      const cold=!ready(home,project,root,config,catalog);
      if(backgroundRoot&&backgroundRoot!==root)throw Error();
      const preset=backgroundRoot?null:await playtestPreset(home,project,undefined,{root,config});
      if(task||!active())throw Error();
      const choice=backgroundRoot||await confirm('Play this project in Godot?',root+presetNote(preset)+'\n\nOnly run projects you trust. Godot will import assets, update its cache and run project code on this Mac. Only applied changes will play. A private report records performance, diagnostic locations and local Git status when available.','Play game',cold);
      if(!choice)return state();
      const quick=choice==='quick';
      if(quick&&!stage)throw Error();
      if(!active()||task)throw Error();
      const git=await revision(root);
      const next=await registered(home,project);
      if(task||!active()||root!==next.root||!config.equals(next.config))throw Error();
      const start=Date.now();
      const current={home,project,root,config,active,start,cold,catalog,pausedMs:0,background:!!backgroundRoot,report:{
        id:start+'-'+randomUUID(),start,...(git?{git}:{}),...(quick?{quick:true}:{}),...(preset?{preset}:{}),series:[],stride:1,below30:0,below60:0,
        project,importMs:0,playMs:0,samples:0,recent:[],warnings:0,errors:0,issues:[]
      }};
      task=current;
      checkpoint(current);
      if(quick){
        current.phase='importing';
        current.copying=new AbortController();
        notify(state());
        void prepareCopy(current);
      }else try{startPhase(current,'importing');}catch(e){finish(current,'Could not start Godot.');throw e;}
      let ticks=0;
      current.timer=setInterval(()=>{
        update(current);
        if(current.phase==='importing'&&!current.copying&&!current.pausedAt&&ticks%5===0)void cacheActivity(current);
        if(++ticks%15===0)checkpoint(current);
        notify(state());
      },1000);
      current.timer.unref();
      return state();
    },
    async join(project,confirm){
      const current=task;
      if(!current?.background||current.project!==project||current.phase!=='importing')throw Error();
      const preset=await playtestPreset(current.home,project,undefined,current);
      if(task!==current||!current.active()||!current.background||current.phase!=='importing')throw Error();
      if(!await confirm('Play when the import finishes?',current.root+presetNote(preset)+'\n\nGodot will run this project on this Mac. A private run report includes performance, diagnostic locations and local Git status.','Play when ready'))return state();
      if(task!==current||!current.active()||!current.background||current.phase!=='importing')throw Error();
      if(preset)current.report.preset=preset;
      current.background=false;
      checkpoint(current);
      notify(state());
      return state();
    },
    pause(paused){
      const current=task;
      if(typeof paused!=='boolean'||current?.phase!=='importing'||current.copying||current.discard||!!current.pausedAt===paused)return state();
      if(!current.resume&&!current.child?.kill(paused?'SIGSTOP':'SIGCONT'))throw Error('Could not change import state.');
      if(paused)current.pausedAt=Date.now();
      else{
        current.pausedMs+=Date.now()-current.pausedAt;
        current.pausedAt=undefined;
        current.resume?.();
        current.resume=undefined;
      }
      update(current);
      notify(state());
      return state();
    },
    stop(){
      const current=task;
      if(!current||current.phase==='stopping')return state();
      if(current.copying){current.phase='stopping';current.copying.abort();notify(state());return state();}
      if(!current.child){current.phase='stopping';current.resume?.();finish(current);return state();}
      const child=current.child;
      const phase=current.phase;
      current.phase='stopping';
      try{
        if(current.pausedAt){
          if(!child.kill('SIGCONT')&&child.exitCode===null&&child.signalCode===null)throw Error('Could not resume Godot.');
          current.pausedMs+=Date.now()-current.pausedAt;
          current.pausedAt=undefined;
        }
        if(!child.kill('SIGTERM')&&child.exitCode===null&&child.signalCode===null)throw Error('Could not stop Godot.');
      }catch(e){current.phase=phase;throw e;}
      update(current);checkpoint(current);
      const timer=setTimeout(()=>{
        if(task===current&&current.child===child&&current.phase==='stopping'){
          current.phase=phase;
          notify({...state(),error:'Godot is still open. Close the game window and try again.'});
        }
      },5000);
      timer.unref();
      notify(state());
      return state();
    }
  };
}
// The foreground can overlap a trusted importer only in an isolated preview.
// Once a background run has been joined it owns the play slot as well.
function gameSessions(notify,options){
  let last;
  const update=event=>{
    if(event.phase==='idle'&&event.report?.outcome&&(!last||event.report.start>=last.start))last=event.report;
    notify({...state(),error:event.error});
  };
  const foreground=gameRunner(update,options),background=gameRunner(update,options);
  const occupied=r=>r.state().phase!=='idle';
  function state(){
    const fg=foreground.state(),bg=background.state();
    if(occupied(foreground))return occupied(background)?{...fg,parallel:bg}:fg;
    if(occupied(background))return bg;
    return {phase:'idle',report:last};
  }
  function canPrepare(){
    return !occupied(background)&&(!occupied(foreground)||!!foreground.state().report?.quick);
  }
  function target(id){
    return [foreground,background].find(r=>occupied(r)&&r.state().report?.id===id);
  }
  return {
    state,canPrepare,
    clear(){last=undefined;foreground.clear();background.clear();},
    stopAll(){try{foreground.stop();}finally{background.stop();}},
    stopBackground(project){
      const bg=background.state();
      if(bg.project===project&&bg.progress?.background)background.stop();
    },
    control(id,action){
      const job=target(id);
      if(job){
        if(action==='stop')job.stop();
        else job.pause(action==='pause');
      }
      return state();
    },
    async prepare(home,project,active,root){
      if(!canPrepare())throw Error();
      await background.start(home,project,null,active,root);
    },
    async join(id,confirm){
      const bg=background.state();
      if(occupied(foreground)||!bg.progress?.background||bg.report.id!==id)throw Error();
      await background.join(bg.project,confirm);
      return state();
    },
    async start(home,project,confirm,active){
      if(occupied(foreground))throw Error();
      const bg=background.state();
      const quickOnly=occupied(background);
      if(quickOnly&&(!bg.progress?.background||bg.project!==project||bg.phase!=='importing'))throw Error();
      const choose=quickOnly?async(...args)=>(await confirm(...args,true))==='quick'?'quick':false:confirm;
      await foreground.start(home,project,choose,active);
      return state();
    }
  };
}
module.exports={gameRunner,gameSessions,playDialog,playtestPreset,revision,registered};
