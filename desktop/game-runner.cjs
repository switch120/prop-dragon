'use strict';
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process');
const {readFile,lstat,realpath,access}=require('node:fs/promises');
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

function gameRunner(notify,{launch=spawn,available=()=>access(engine,constants.X_OK)}={}){
  let task,last;
  const state=()=>task?.discard?{phase:'stopping'}:{phase:task?.phase||'idle',project:task?.project,report:task?.report||last};
  function update(current){
    const now=Date.now();
    current.report.importMs=(current.launched||now)-current.start;
    current.report.playMs=current.launched?now-current.launched:0;
  }
  // Parse only engine counters and project-relative script locations. Never
  // retain stdout, arbitrary print() contents, absolute paths or credentials.
  function observe(current,stream,phase){
    if(!stream)return;
    let partial='';
    function line(value){
      const text=value.replace(/\x1b\[[0-9;]*m/g,'').trim();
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
        report.issues=[{type:issue[1],phase,atMs:Date.now()-(current.launched||current.start)},...report.issues.slice(0,19)];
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
    update(current);
    current.report.outcome=current.phase==='stopping'?'Stopped':error?'Failed':'Exited';
    checkpoint(current);
    if(current.report.unsaved)error='Could not save the run report. Check free space and profile permissions.';
    last=current.discard?undefined:current.report;
    task=undefined;
    notify({...state(),error});
  }
  function startPhase(current,phase){
    const {root}=current;
    const args=phase==='importing'?['--headless','--path',root,'--import']:['--path',root,'--print-fps'];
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
      try{
        const next=await registered(current.home,current.project);
        if(task!==current)return;
        if(!current.active()||next.root!==root||!next.config.equals(current.config))throw Error();
        delete current.report.exit;
        startPhase(current,'running');
      }catch{finish(current,'Project or session changed during import. Check it before playing again.');}
    });
    notify(state());
  }
  return {
    state,
    clear(){
      if(task)task.discard=true;
      last=undefined;
    },
    async start(home,project,confirm,active){
      if(task||!active())throw Error();
      await available();
      const {root,config}=await registered(home,project);
      if(!active()||task)throw Error();
      if(!await confirm('Play this project in Godot?',root+'\n\nOnly run projects you trust. Godot will import assets, update its cache and run project code on this Mac. Only applied changes will play. A private report records performance, diagnostic locations and local Git status when available.','Play game'))return state();
      if(!active()||task)throw Error();
      const git=await revision(root);
      const next=await registered(home,project);
      if(task||!active()||root!==next.root||!config.equals(next.config))throw Error();
      const start=Date.now();
      const current={home,project,root,config,active,start,report:{
        id:start+'-'+randomUUID(),start,...(git?{git}:{}),series:[],stride:1,below30:0,below60:0,
        project,importMs:0,playMs:0,samples:0,recent:[],warnings:0,errors:0,issues:[]
      }};
      task=current;
      checkpoint(current);
      try{startPhase(current,'importing');}catch(e){finish(current,'Could not start Godot.');throw e;}
      let ticks=0;
      current.timer=setInterval(()=>{
        update(current);
        if(++ticks%15===0)checkpoint(current);
        notify(state());
      },1000);
      current.timer.unref();
      return state();
    },
    stop(){
      const current=task;
      if(!current||current.phase==='stopping')return state();
      if(!current.child){current.phase='stopping';finish(current);return state();}
      const child=current.child;
      const phase=current.phase;
      current.phase='stopping';
      if(!child.kill('SIGTERM')&&child.exitCode===null&&child.signalCode===null){
        current.phase=phase;throw Error('Could not stop Godot.');
      }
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
module.exports={gameRunner,revision};
