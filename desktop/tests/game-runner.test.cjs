'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter,once}=require('node:events');
const fs=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {gameRunner,gameSessions,playDialog}=require('../game-runner.cjs');
const {permits}=require('../host.cjs');
const id='123456789abcdeff';
const yes=async()=>true;
const runId='1743299000000-7e85183f-935b-4feb-8d5b-8b7ce976ef36';
function setup(t,stage,create=gameRunner,catalogRevision){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'pd-launch-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=join(base,'Tiny game'),profile=join(base,'profile');
  fs.mkdirSync(root);fs.mkdirSync(profile,{mode:0o700});
  fs.writeFileSync(join(profile,'projects.json'),JSON.stringify({[id]:root}));
  const config=join(root,'project.godot');
  fs.writeFileSync(config,'[application]\nconfig/name="Runner test"\n');
  const children=[],events=new EventEmitter();
  const runner=create(s=>events.emit('status',s),{available:yes,stage,catalogRevision,launch:(exe,args,opts)=>{
    const child=new EventEmitter();
    Object.assign(child,{exe,args,opts,stdout:new (require('node:stream').PassThrough)(),kill:s=>{child.signal=s;return true;}});
    children.push(child);return child;
  }});
  return {runner,root,profile,config,events,children,start:(confirm=yes,active=()=>true)=>runner.start(profile,id,confirm,active)};
}
test('only an authenticated Studio frame can start a registered project or stop its own game',()=>{
  const gate=(action,data,page='studio',on=true,auth=true)=>permits(page,'boot','studio',on,action,data,auth);
  assert(gate('revealGame',id));
  assert(!gate('revealGame',id,'boot'));
  assert(!gate('revealGame',id,'studio',false));
  assert(!gate('revealGame',id,'studio',true,false));
  assert(!gate('revealGame','/tmp/game/project.godot'));
  assert(!gate('revealGame',{project:id}));
  assert(gate('playGame',id));assert(gate('stopGame',runId));assert(gate('joinImport',runId));assert(!gate('stopGame'));
  for(const bad of [gate('playGame',id,'boot'),gate('playGame',id,'studio',false),gate('playGame',id,'studio',true,false),
    gate('playGame',{project:id,flags:['--editor']}),gate('playGame','/tmp/demo'),gate('stopGame',123)])assert.equal(bad,false);
});
test('cancellation, changed configuration and expired session block game execution',async t=>{
  const {start,children,config,root}=setup(t);
  await start(async(title,detail)=>{assert(detail.includes(root));return false;});
  await assert.rejects(start(yes,()=>false));
  await assert.rejects(start(async()=>{fs.appendFileSync(config,'; changed');return true;}));
  assert.equal(children.length,0);
});
test('import before launch, prevent overlapping runs and stop only the current child',async t=>{
  const {runner,root,children,events,start}=setup(t);
  assert.equal((await start()).phase,'importing');
  await assert.rejects(start());
  assert.deepEqual(children[0].args,['--headless','--path',root,'--import']);
  const running=once(events,'status');children[0].emit('close',0);
  await running;
  assert.equal(runner.state().phase,'running');
  assert.equal(children[1].exe,'/Applications/Godot.app/Contents/MacOS/Godot');
  assert.deepEqual(children[1].args,['--path',root,'--print-fps']);
  assert.equal(children[1].opts.shell,false);
  assert.equal(children[1].opts.env.PD_SESSION,undefined);
  children[1].stdout.write('private debug print\nProject FP');
  children[1].stdout.write('S: 60 (16.7 mspf)\nProject FPS: 30\nSCRIPT ERROR: private message\n at: run (res://game/demo.gd:9)\nWARNING: example\n');
  runner.stop();assert.equal(children[1].signal,'SIGTERM');assert.equal(children[0].signal,undefined);
  children[1].emit('close',null);assert.equal(runner.state().phase,'idle');
  const report=runner.state().report;
  const file=join(root,'..','profile','game-runs',id,report.id+'.json');
  assert.equal(fs.statSync(file).mode&0o777,0o600);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),report);
  assert.equal(report.mean,45);assert.equal(report.min,30);
  assert.equal(report.errors,1);assert.equal(report.warnings,1);
  assert.equal(report.issues[1].location,'res://game/demo.gd:9');
  assert(!JSON.stringify(report).includes('private'));
  runner.clear();assert.equal(runner.state().report,undefined);
});
test('cancel or fail import without launching the game',async t=>{
  const {runner,children,start,events}=setup(t);
  await start();runner.stop();children[0].emit('close',0);
  await start();const error=once(events,'status');children[1].emit('close',1);
  assert.match((await error)[0].error,/import failed/);
  assert.equal(children.length,2);assert.equal(runner.state().phase,'idle');
});
test('Git snapshot follows the current worktree and reports edits without tracking paths or changing the index',async t=>{
  const {revision}=require('../game-runner.cjs');
  const {root,config}=setup(t);
  assert.equal(await revision(root),undefined);
  const git=(...args)=>require('node:child_process').execFileSync('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgSign=false',...args],{cwd:root,stdio:'pipe'});
  git('init','-b','main');
  git('add','project.godot');
  git('-c','user.name=Fixture','-c','user.email=fixture@example.test','commit','-m','Fixture');
  const before=fs.readFileSync(join(root,'.git/index'));
  const first=await revision(root);
  assert.equal(first.branch,'main');assert.equal(first.dirty,false);
  fs.appendFileSync(config,'; edited');
  const changed=await revision(root);
  assert.equal(changed.dirty,true);
  assert(!JSON.stringify(changed).includes('project.godot'));
  assert.deepEqual(fs.readFileSync(join(root,'.git/index')),before);
  const other=join(root,'..','other');
  git('worktree','add','-b','experiment',other);
  assert.deepEqual(await revision(other),{...first,branch:'experiment'});
});

test('live progress tracks Godot stages, nested scenes and safe asset names without logging console text',async t=>{
  const {start,runner,children,root,profile,events}=setup(t);
  assert.equal((await start()).progress.cold,true);
  const stream=children[0].stdout;
  stream.write('[  12% ] \x1b[90mreim');
  stream.write('port\x1b[0m | Preparing files to reimport...\r');
  assert.equal(runner.state().progress.stage,'Preparing assets');
  stream.write('[   0% ] reimport | tree.glb\n[  99% ] import | Saving...\n');
  assert.equal(runner.state().progress.asset,'tree.glb');
  assert.equal(runner.state().progress.percent,99);
  stream.write('[ DONE ] import\n[ 120% ] reimport | bad.png\n[  98% ] private | secrets.png\n');
  assert.equal(runner.state().progress.percent,0);
  stream.write('[  25% ] reimport | /private/project/a.png\n');
  assert.equal(runner.state().progress.asset,undefined);
  stream.write('[  27% ] reimport | leaves.png\nWARNING: private\n');
  assert.equal(runner.state().progress.asset,'leaves.png');
  assert(!JSON.stringify(runner.state()).includes('private'));
  const running=once(events,'status');children[0].emit('close',0);await running;
  assert.equal(runner.state().progress,undefined);
  children[1].emit('close',0);
  const report=fs.readFileSync(join(profile,'game-runs',id,runner.state().report.id+'.json'),'utf8');
  assert.doesNotMatch(report,/leaves|private|tree\.glb|progress/);
  fs.mkdirSync(join(root,'.godot','imported'),{recursive:true});
  assert.equal((await start()).progress.cold,true);
  runner.stop();children[2].emit('close',0);
});
test('only the owned import pauses, excludes paused time and can stop while suspended',async t=>{
  const {runner,children,start,events}=setup(t);
  const gate=(arg,auth=true)=>permits('studio','boot','studio',true,'pauseImport',arg,auth);
  assert(gate({paused:true,id:runId})&&gate({paused:false,id:runId}));
  for(const bad of [undefined,123,'SIGSTOP',{pid:3},{id:runId,paused:true,pid:1},{id:'invalid',paused:true}])assert(!gate(bad));
  assert(!gate({paused:true,id:runId},false));
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  await start();
  const signals=[];
  children[0].kill=s=>{signals.push(s);return true;};
  t.mock.timers.tick(1500);
  assert.equal(runner.pause(true).progress.paused,true);
  runner.pause(true);
  t.mock.timers.tick(60000);
  assert.equal(runner.pause(false).report.importMs,1500);
  runner.pause(true);
  runner.stop();
  assert.deepEqual(signals,['SIGSTOP','SIGCONT','SIGSTOP','SIGCONT','SIGTERM']);
  children[0].emit('close',0);
  assert.equal(runner.state().report.outcome,'Stopped');
  await start();
  runner.pause(true);
  children[1].emit('close',0);
  await new Promise(r=>setImmediate(r));
  assert.equal(children.length,2);
  const running=once(events,'status');
  runner.pause(false);
  await running;
  await once(events,'status');
  assert.equal(runner.state().phase,'running');
  runner.pause(true);
  assert.equal(children[2].signal,undefined);
  children[2].emit('close',0);
});
test('account mutations include alternate sign-out and profile paths while project work and reads remain separate',()=>{
  const {accountChange}=require('../host.cjs');
  for(const action of ['signOut','stop','provider','saveProfile','manage','consent','remember','saveGeneration','testRefill'])assert(accountChange(action));
  for(const arg of [{op:'saveCreator'},{op:'community',action:'hide'},{op:'community',action:'profile'},{op:'meshy',action:'finish'}])assert(accountChange('workspace',arg));
  for(const action of ['stopGame','pauseImport','member','members','usage','status','generation','remembered'])assert(!accountChange(action));
  assert(!accountChange('workspace',{op:'saveProject'}));
});

test('Quick play prepares a private copy, strips platform save overrides and revalidates the original registration',async t=>{
  const {runner,root,config,children,events,start}=setup(t,async(src,dst)=>fs.copyFileSync(join(src,'project.godot'),join(dst,'project.godot')));
  fs.appendFileSync(config,'config/custom_user_dir_name.macos="real"\nconfig/use_custom_user_dir=true\n');
  const before=fs.readFileSync(config);
  const state=await start(async()=> 'quick');
  assert(state.progress.copying&&state.report.quick);
  await once(events,'status');
  const copy=children[0].opts.cwd;
  assert.notEqual(copy,root);
  assert.equal(children[0].args[2],copy);
  assert.doesNotMatch(fs.readFileSync(join(copy,'project.godot'),'utf8'),/custom_user_dir/);
  assert.match(fs.readFileSync(join(copy,'override.cfg'),'utf8'),/Quick Play\/123456789abcdeff/);
  assert.deepEqual(fs.readFileSync(config),before);
  const running=once(events,'status');
  children[0].emit('close',0);await running;
  assert.equal(children[1].opts.cwd,copy);
  children[1].emit('close',0);
  assert.equal(runner.state().phase,'idle');
  for(let i=0;i<100&&fs.existsSync(copy);i++)await new Promise(r=>setTimeout(r,10));
  assert(!fs.existsSync(copy));
});
test('background preparation never plays without confirmation, joining reuses its child',async t=>{
  const {runner,root,profile,children,events}=setup(t);
  const prepare=()=>runner.start(profile,id,null,()=>true,root);
  await assert.rejects(runner.start(profile,id,null,()=>true,root+'new'));
  assert((await prepare()).progress.background);
  assert(!fs.existsSync(join(profile,'game-runs')));
  await runner.join(id,async()=>false);
  children[0].emit('close',0);
  assert.equal(runner.state().phase,'idle');
  assert.equal(children.length,1);
  await prepare();
  await assert.rejects(runner.join('0000000000000000',yes));
  assert(!(await runner.join(id,yes)).progress.background);
  const running=once(events,'status');children[1].emit('close',0);await running;
  assert.equal(runner.state().phase,'running');
  assert.equal(children.length,3);
  children[2].emit('close',0);
});
test('background imports require consent, coalesce edits and forget replaced roots and old sessions',async t=>{
  const {root,profile}=setup(t);
  const monitor=require('../import-monitor.cjs').importMonitor();
  const gate=data=>permits('studio','boot','studio',true,'backgroundImport',data,true);
  assert(gate({project:id,enabled:true}));
  assert(!gate({project:id,enabled:true,root}));
  assert(!gate({project:id,enabled:'true'}));
  const started=[],failed=[];
  let revision='one';
  const poll=(available=true)=>monitor.poll(async()=>[{id,revision}],()=>available,async()=>{started.push(revision);},key=>failed.push(key));
  await monitor.enable(profile,id,async()=>false,()=>true);
  await poll();assert.deepEqual(started,[]);
  await monitor.enable(profile,id,yes,()=>true);
  await poll(false);assert.deepEqual(started,[]);
  await poll();await poll();
  revision='two';await poll();revision='three';await poll();await poll();
  assert.deepEqual(started,['one','three']);
  fs.renameSync(root,root+' old');fs.mkdirSync(root);
  revision='four';await poll();await poll();
  assert.deepEqual(failed,[id]);
  assert.deepEqual(monitor.projects(),[]);
  monitor.clear();
});
test('pause and stop control a real disposable importer child without starting Godot',{skip:process.platform!=='darwin',timeout:8000},async t=>{
  const {profile}=setup(t);
  const events=new EventEmitter();
  let child;
  const runner=gameRunner(s=>events.emit('state',s),{available:yes,launch:()=>{
    child=require('node:child_process').spawn(process.execPath,['-e',
      "setInterval(()=>console.log('[  12% ] reimport | example.png'),25)"],{stdio:['ignore','pipe','pipe']});
    return child;
  }});
  t.after(()=>{if(child?.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});
  await runner.start(profile,id,yes,()=>true);
  await once(child.stdout,'data');
  runner.pause(true);
  await new Promise(r=>setTimeout(r,100));
  const at=child.stdout.bytesRead;
  await new Promise(r=>setTimeout(r,150));
  assert.equal(child.stdout.bytesRead,at);
  runner.pause(false);
  await once(child.stdout,'data');
  runner.pause(true);
  const closed=once(child,'close');
  runner.stop();
  await closed;
  assert.equal(runner.state().report.outcome,'Stopped');
});

test('background trust survives a restart only in its original profile and can be revoked permanently',async t=>{
  const {profile,root}=setup(t);
  const {importMonitor}=require('../import-monitor.cjs');
  const first=importMonitor(),next=importMonitor(),file='import-trust-'+id+'.json';
  await first.enable(profile,id,async(title,message)=>{
    assert(message.includes(root)&&message.includes('reopen Desktop'));
    return true;
  },()=>true);
  first.clear();
  assert.deepEqual(first.projects(),[]);
  assert.equal(fs.statSync(join(profile,file)).mode&0o777,0o600);
  const other=profile+'2';
  fs.cpSync(profile,other,{recursive:true});
  await next.restore(other);
  assert.deepEqual(next.projects(),[]);
  await next.restore(profile);
  assert.deepEqual(next.projects(),[id]);
  let prepared=0;
  await next.poll(async()=>[{id,revision:'startup'}],()=>true,async()=>{prepared++;},assert.fail);
  assert.equal(prepared,1);
  next.remove(id);
  assert(!fs.existsSync(join(profile,file)));
  await first.restore(profile);
  assert.deepEqual(first.projects(),[]);
});
test('stale consent, damaged grants and replacement folders do not authorize startup imports',async t=>{
  const {profile,root}=setup(t);
  const monitor=require('../import-monitor.cjs').importMonitor(),file=join(profile,'import-trust-'+id+'.json');
  await monitor.enable(profile,id,async()=>{monitor.clear();return true;},()=>true);
  assert(!fs.existsSync(file));
  await monitor.enable(profile,id,yes,()=>true);
  const grant=fs.readFileSync(file);
  const denied=async()=>{await monitor.restore(profile);assert.deepEqual(monitor.projects(),[]);};
  fs.chmodSync(file,0o644);await denied();
  fs.chmodSync(file,0o600);
  fs.writeFileSync(file,'{');await denied();
  fs.writeFileSync(file,grant);
  fs.renameSync(file,file+'.old');fs.symlinkSync(file+'.old',file);await denied();
  fs.unlinkSync(file);fs.renameSync(file+'.old',file);
  fs.renameSync(root,root+'.old');fs.cpSync(root+'.old',root,{recursive:true});await denied();
});

test('Quick Play is the default until a matching full import completes, including after restart',async t=>{
  let revision='first';
  const read=async()=>revision;
  const {profile,config,children,runner,root,start}=setup(t,undefined,gameRunner,read);
  const dir=join(root,'.godot','imported');
  fs.mkdirSync(dir,{recursive:true});
  const defaults=[];
  const cancel=async(...args)=>{
    const options=playDialog(...args);
    assert.equal(options.cancelId,0);
    defaults.push(options.buttons[options.defaultId]);
    return false;
  };
  await start(cancel);
  const prepare=()=>runner.start(profile,id,null,()=>true,root);
  await prepare();runner.stop();children[0].emit('close',0);
  await start(cancel);
  await prepare();children[1].emit('close',1);
  await start(cancel);
  await prepare();children[2].stdout.write('ERROR: missing model\n');children[2].emit('close',0);
  await start(cancel);
  await prepare();children[3].emit('close',0);
  assert.equal(children.length,4);
  const restored=gameRunner(()=>{},{available:yes,catalogRevision:read});
  const check=()=>restored.start(profile,id,cancel,()=>true);
  await check();
  revision='second';await check();revision='first';
  const original=fs.readFileSync(config);
  fs.appendFileSync(config,'; changed');await check();fs.writeFileSync(config,original);
  fs.renameSync(dir,dir+'.old');fs.mkdirSync(dir);await check();
  assert.deepEqual(defaults,['Quick Play','Quick Play','Quick Play','Quick Play','Play game','Quick Play','Quick Play','Quick Play']);
});

const stageFixture=async(root,copy)=>fs.copyFileSync(join(root,'project.godot'),join(copy,'project.godot'));
test('Quick Play overlaps only a separate trusted import, controls stay bound to their own runs',async t=>{
  const {profile,root,runner,children,start,events}=setup(t,stageFixture,gameSessions);
  fs.mkdirSync(join(root,'.godot','imported'),{recursive:true});
  await runner.prepare(profile,id,()=>true,root);
  const bg=runner.state().report.id;
  await start(yes);
  assert.equal(children.length,1,'full launch cannot race the importer');
  const result=await start(async(...args)=>{
    const dialog=playDialog(...args);
    assert.deepEqual(dialog.buttons,['Cancel','Quick Play']);
    assert.equal(dialog.defaultId,1);
    return 'quick';
  });
  assert(result.report.quick&&result.parallel.progress.background);
  await once(events,'status');
  assert.notEqual(children[1].opts.cwd,root);
  await assert.rejects(runner.join(bg,yes));
  runner.control(bg,'pause');
  assert.equal(children[0].signal,'SIGSTOP');
  assert(!children[1].signal);
  runner.control(bg,'resume');
  const running=once(events,'status');
  children[1].emit('close',0);await running;
  assert.equal(runner.state().phase,'running');
  assert.equal(runner.state().parallel.report.id,bg);
  runner.control(result.report.id,'stop');children[2].emit('close',0);
  runner.control(result.report.id,'stop');
  assert.equal(runner.state().report.id,bg);
  assert.equal(children[0].signal,'SIGCONT');
  children[0].emit('close',0);
  assert.equal(runner.state().phase,'idle');
  assert.equal(runner.state().report.outcome,'Stopped');
  await start(async(m,d,b,cold)=>{assert.equal(cold,false);return false;});
});
test('finishing background work first leaves the foreground preview intact and returning to full play uses the cache',async t=>{
  const {profile,root,runner,children,start,events}=setup(t,stageFixture,gameSessions);
  fs.mkdirSync(join(root,'.godot','imported'),{recursive:true});
  const preview=await start(async()=> 'quick');
  await once(events,'status');
  await runner.prepare(profile,id,()=>true,root);
  const bg=runner.state().parallel.report.id;
  children[1].emit('close',0);
  assert.equal(runner.state().report.id,preview.report.id);
  assert.equal(runner.state().parallel,undefined);
  runner.control(bg,'stop');
  assert(!children[0].signal);
  const running=once(events,'status');
  children[0].emit('close',0);await running;
  assert.equal(runner.state().phase,'running');
  children[2].emit('close',0);
  await start(async(m,d,b,cold)=>{assert.equal(cold,false);return false;});
});

const {playtestPreset}=require('../game-runner.cjs');
const select=id=>({action:'select',id});
const onlyOption=async profile=>(await playtestPreset(profile,id)).options[0].id;
function zedFixture(root){
  fs.mkdirSync(join(root,'game'),{recursive:true});
  fs.writeFileSync(join(root,'project.godot'),'[application]\nconfig/name="Broadcast Zed"\n');
  fs.writeFileSync(join(root,'game','main.gd'),'open_routes = kind=="solo" and "--open-routes" in OS.get_cmdline_user_args()\n');
}
test('preset choices are scoped by registration and profile and accept no paths or extra flags',async t=>{
  const {profile,root}=setup(t);
  const gate=(arg,on=true,auth=true)=>permits('studio','boot','studio',on,'playtestPreset',arg,auth);
  const allowed={project:id,preset:select('o-'+'f'.repeat(24))};
  assert(gate(allowed)&&gate({project:id})&&gate({...allowed,preset:select('standard')}));
  for(const arg of [null,{...allowed,path:root},{...allowed,project:root},{...allowed,preset:'--editor'},{project:id,flags:[]},
    {...allowed,preset:select('--editor')},{...allowed,preset:{...allowed.preset,flags:[]}},
    {...allowed,preset:{action:'save',name:'Fake',options:['--foo']}}]){
    assert(!gate(arg));
  }
  assert(!gate(allowed,false)&&!gate(allowed,true,false));
  assert.equal((await playtestPreset(profile,id)).options.length,0);
  await assert.rejects(playtestPreset(profile,id,allowed.preset));
  zedFixture(root);
  const other='abcd000000001234',second=join(profile,'second');
  fs.mkdirSync(second,{mode:0o700});
  for(const home of [profile,second])fs.writeFileSync(join(home,'projects.json'),JSON.stringify({[id]:root,[other]:root}));
  assert.equal((await playtestPreset(profile,id)).selected,'standard');
  await assert.rejects(playtestPreset(profile,id,select('--editor')));
  await playtestPreset(profile,id,{action:'save',name:'Unlocked solo',options:[await onlyOption(profile)]});
  assert.notEqual((await playtestPreset(profile,id)).selected,'standard');
  assert.equal((await playtestPreset(profile,other)).selected,'standard');
  assert.equal((await playtestPreset(second,id)).selected,'standard');
  const pref=join(profile,'playtest-'+id+'.json');
  assert.equal(fs.statSync(pref).mode&0o777,0o600);
  fs.writeFileSync(pref,'{broken');
  assert.equal((await playtestPreset(profile,id)).selected,'standard');
  fs.unlinkSync(pref);
  const outside=join(profile,'outside');
  fs.writeFileSync(outside,JSON.stringify({root,preset:'open-routes'}),{mode:0o600});
  fs.symlinkSync(outside,pref);
  assert.equal((await playtestPreset(profile,id)).selected,'standard');
  await playtestPreset(profile,id,select('standard'));
  assert.equal(JSON.parse(fs.readFileSync(outside)).preset,'open-routes');
  const script=join(root,'game','main.gd');
  fs.renameSync(script,script+'.orig');fs.symlinkSync(script+'.orig',script);
  assert.equal((await playtestPreset(profile,id)).options.length,0);
  await assert.rejects(playtestPreset(profile,id,allowed.preset));
});

for(const mode of ['full','quick','join'])test('Unlocked solo applies to gameplay only · '+mode,async t=>{
  const {profile,root,runner,children,events,start}=setup(t,async(src,dst)=>zedFixture(dst));
  zedFixture(root);
  if(mode==='join'){
    const bg=await runner.start(profile,id,null,()=>true,root);
    assert(bg.progress.background&&!bg.report.preset);
  }
  await playtestPreset(profile,id,{action:'save',name:'Unlocked solo',options:[await onlyOption(profile)]});
  const confirm=async(title,detail)=>{
    assert.match(detail,/Unlocked solo.*--open-routes/);
    return mode==='quick'?'quick':true;
  };
  const state=mode==='join'?await runner.join(id,confirm):await start(confirm);
  if(mode==='quick')await once(events,'status');
  assert.equal(state.report.preset,'open-routes');
  const cwd=children[0].opts.cwd;
  assert.equal(cwd===root,mode!=='quick');
  assert.deepEqual(children[0].args,['--headless','--path',cwd,'--import']);
  await playtestPreset(profile,id,select('standard')); // Cannot change a confirmed launch.
  const running=once(events,'status');
  children[0].emit('close',0);await running;
  assert.deepEqual(children[1].args,['--path',cwd,'--print-fps','--','--open-routes']);
  children[1].emit('close',0);
  assert.equal(JSON.parse(fs.readFileSync(join(profile,'game-runs',id,state.report.id+'.json'))).preset,'open-routes');
  await start(async(title,detail)=>{assert.match(detail,/Standard/);return true;});
  const next=once(events,'status');children[2].emit('close',0);await next;
  assert.deepEqual(children[3].args,['--path',root,'--print-fps']);
  children[3].emit('close',0);
});
test('a removed game handler blocks an already confirmed unlocked launch',async t=>{
  const {profile,root,children,events,start}=setup(t);
  zedFixture(root);
  await playtestPreset(profile,id,{action:'save',name:'Unlocked solo',options:[await onlyOption(profile)]});
  await start();
  fs.writeFileSync(join(root,'game','main.gd'),'');
  const done=once(events,'status');children[0].emit('close',0);
  assert.match((await done)[0].error,/changed/);
  assert.equal(children.length,1);
  assert.equal((await playtestPreset(profile,id)).options.length,0);
});

test('the old preference becomes an editable preset and survives adding another',async t=>{
  const {profile,root}=setup(t);
  zedFixture(root);
  const pref=join(profile,'playtest-'+id+'.json');
  fs.writeFileSync(pref,JSON.stringify({root,preset:'open-routes'}),{mode:0o600});
  const initial=await playtestPreset(profile,id);
  assert.equal(initial.presets.find(p=>p.id===initial.selected).name,'Unlocked solo');
  await playtestPreset(profile,id,{action:'save',name:'Solo review',options:[initial.options[0].id]});
  const saved=await playtestPreset(profile,id,select(initial.selected));
  assert.equal(saved.presets.find(p=>p.id===saved.selected).name,'Unlocked solo');
  assert.equal(JSON.parse(fs.readFileSync(pref)).custom.length,2);
});

test('any Godot project can detect, review, combine, edit and remove local user switches',async t=>{
  const {root,profile,start,events,children}=setup(t);
  const script=join(root,'level.gd');
  fs.writeFileSync(script,[
    'func test():',
    '    var options := OS.get_cmdline_user_args()',
    '    var demo = options.has("--demo")',
    '    if "--easy" in options:',
    '        pass',
    "    return OS.get_cmdline_user_args().has('--no-hud')",
    '# "--comment" in OS.get_cmdline_user_args()',
    'var note = """',
    '"--docstring" in OS.get_cmdline_user_args()',
    '"""',
    'if "--editor" in OS.get_cmdline_args():',
    'if "--flag=5" in OS.get_cmdline_user_args():',
    'if "--bad;foo" in OS.get_cmdline_user_args():',
    'var other = "--unknown"',
    'func other_fn():',
    '    if "--elsewhere" in options:'
  ].join('\n'));
  fs.writeFileSync(join(root,'README.md'),'Run --easy for easier puzzles.\nUse --invented too.');
  fs.mkdirSync(join(root,'.godot'));
  fs.writeFileSync(join(root,'.godot','cache.gd'),'"--cache" in OS.get_cmdline_user_args()');
  fs.writeFileSync(join(root,'play.command'),'echo "--shell" in OS.get_cmdline_user_args()');
  const initial=await playtestPreset(profile,id);
  assert.deepEqual(initial.options.map(o=>o.flag),['--demo','--easy','--no-hud']);
  assert.equal(initial.options[1].line,4);
  assert.match(initial.options[1].note,/easier puzzles/);
  assert.equal(initial.selected,'standard');
  const options=initial.options.slice(0,2).map(o=>o.id);
  const request={action:'save',name:'Fast review',options};
  await assert.rejects(playtestPreset(profile,id,request,()=>false));
  await assert.rejects(playtestPreset(profile,id,{...request,options:['o-'+'0'.repeat(24)]}));
  const saved=await playtestPreset(profile,id,request);
  await assert.rejects(playtestPreset(profile,id,request));
  const picked=(await playtestPreset(profile,id)).presets.find(p=>p.id===saved.selected);
  assert.deepEqual(picked.options,options);
  assert.equal(picked.name,'Fast review');
  const run=await start(async(m,d)=>{assert.match(d,/Fast review · --demo --easy/);return true;});
  assert.equal(run.report.presetName,picked.name);
  const running=once(events,'status');children[0].emit('close',0);await running;
  assert.deepEqual(children[1].args,['--path',root,'--print-fps','--','--demo','--easy']);
  children[1].emit('close',0);
  const changed=await playtestPreset(profile,id,{...request,id:picked.id,name:'Demo',options:options.slice(0,1)});
  assert.equal(changed.selected,picked.id);
  assert.notEqual((await start()).report.preset,run.report.preset);
  children[2].emit('close',1);
  fs.writeFileSync(script,'');
  const stale=await playtestPreset(profile,id);
  assert(stale.missing);
  assert.equal(stale.selected,'standard');
  assert(!stale.presets.find(p=>p.id===picked.id).available);
  await assert.rejects(playtestPreset(profile,id,select(picked.id)));
  assert.equal((await playtestPreset(profile,id,{action:'delete',id:picked.id})).presets.length,1);
});

test('Copper follows GDScript argument iterators only inside their own loop and match arms',async t=>{
  const {root,profile}=setup(t);
  fs.writeFileSync(join(root,'options.gd'),[
    'func read_options():',
    '  for arg in OS.get_cmdline_user_args():',
    "    if arg == '--skip-intro':",
    '      pass',
    '    elif "--new-game" == arg:',
    '      pass',
    '    elif arg == "--load=" + file:',
    '      pass',
    '    match arg:',
    '      "--sandbox":',
    '        match game_type:',
    '          "--not-a-user-flag": pass',
    '      "--training": pass',
    '      "--difficulty=123": pass',
    '      _: pass',
    '    match another:',
    '      "--irrelevant": pass',
    '  if arg == "--out-of-scope": pass',
    '  for arg in OS.get_cmdline_args():',
    '    if arg == "--editor": pass',
    '  var flags = OS.get_cmdline_user_args()',
    '  for value: String in flags:',
    '    if value == "--extra-life" and single_player: pass'
  ].join('\n'));
  const info=await playtestPreset(profile,id);
  assert.deepEqual(info.options.map(o=>o.flag),['--skip-intro','--new-game','--sandbox','--training','--extra-life']);
});

test('optional GPU capture keeps only fixed engine timings and never changes an ordinary play',async t=>{
  const {start,children,events,root,runner}=setup(t);
  assert.equal(playDialog('Play','test','Play game',false).checkboxChecked,false);
  await start(async()=> 'gpu');
  assert.deepEqual(children[0].args,['--headless','--path',root,'--import']);
  const ready=once(events,'status');
  children[0].emit('close',0);
  await ready;
  assert.deepEqual(children[1].args,['--path',root,'--print-fps','--gpu-profile']);
  children[1].stdout.write('Godot Engine v4.7.2.stable.official.private\nMetal 3.0 - Forward+ - Using Device private\n');
  children[1].stdout.write('-Glow: 19ms\nGPU PRO');
  children[1].stdout.write('FILE (total 0ms): \nGPU PROFILE (total 20ms): \n\t-Render Opaque Pass: 6.1ms\n\t-private: 3ms\n\t-Glow: 2ms\n');
  children[1].stdout.write('GPU PROFILE (total 10ms): \n\t-Render Opaque Pass: 4.1ms\nProject FPS: 45\n-Glow: 900ms\n');
  children[1].emit('close',0);
  const report=runner.state().report;
  assert.equal(report.engine,'4.7.2');
  assert.equal(report.renderer,'Metal Forward+');
  assert(!JSON.stringify(report).includes('private'));
  assert.deepEqual(report.gpu.map(({pass,count,meanMs,maxMs})=>[pass,count,meanMs,maxMs]),
    [['Total',2,15,20],['Render Opaque Pass',2,5.1,6.1],['Glow',1,2,2]]);
  await start();
  const again=once(events,'status');
  children[2].emit('close',0);await again;
  assert.deepEqual(children[3].args,['--path',root,'--print-fps']);
  children[3].stdout.write('GPU PROFILE (total 20ms): \n');
  children[3].emit('close',0);
  assert.equal(runner.state().report.gpu,undefined);
});

test('timed slow stretches include samples omitted from the bounded chart',()=>{
  const r={samples:0,below30:0,below60:0,stride:1,series:[],recent:[]};
  const {sample}=require('../game-profile.cjs').capture(r);
  for(let i=0;i<1250;i++)sample(i===1?10:i>=611&&i<=619?20:i===620?30:60,i*1000);
  assert.equal(r.stride,4);
  assert.equal(r.samples,1250);
  assert.equal(r.lowAtMs,1000);
  assert.equal(r.below30,10);
  assert.equal(r.maxGapMs,1000);
  assert.deepEqual(r.slow30,{samples:9,fromMs:611000,toMs:619000});
  assert.deepEqual(r.slow60,{samples:10,fromMs:611000,toMs:620000});
});

for(const mode of ['join','quick'])test('GPU capture via '+mode+' stays ahead of user flags and out of import',async t=>{
  const {start,children,events,root,profile,runner}=setup(t,async(src,dst)=>zedFixture(dst));
  zedFixture(root);
  await playtestPreset(profile,id,{action:'select',id:await onlyOption(profile)});
  if(mode==='join'){
    await runner.start(profile,id,null,()=>true,root);
    await runner.join(id,async()=> 'gpu');
  }else{
    await start(async()=> 'quick-gpu');
    await once(events,'status');
  }
  const ready=once(events,'status');
  assert(!children[0].args.includes('--gpu-profile'));
  children[0].emit('close',0);await ready;
  assert.deepEqual(children[1].args.slice(2),['--print-fps','--gpu-profile','--','--open-routes']);
  children[1].emit('close',0);
});
