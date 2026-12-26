'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter,once}=require('node:events');
const fs=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {gameRunner}=require('../game-runner.cjs');
const {permits}=require('../host.cjs');
const id='123456789abcdeff';
const yes=async()=>true;
function setup(t){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'pd-launch-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=join(base,'Tiny game'),profile=join(base,'profile');
  fs.mkdirSync(root);fs.mkdirSync(profile);
  fs.writeFileSync(join(profile,'projects.json'),JSON.stringify({[id]:root}));
  const config=join(root,'project.godot');
  fs.writeFileSync(config,'[application]\nconfig/name="Runner test"\n');
  const children=[],events=new EventEmitter();
  const runner=gameRunner(s=>events.emit('status',s),{available:yes,launch:(exe,args,opts)=>{
    const child=new EventEmitter();
    Object.assign(child,{exe,args,opts,stdout:new (require('node:stream').PassThrough)(),kill:s=>{child.signal=s;return true;}});
    children.push(child);return child;
  }});
  return {runner,root,profile,config,events,children,start:(confirm=yes,active=()=>true)=>runner.start(profile,id,confirm,active)};
}
test('only an authenticated Studio frame can start a registered project or stop its own game',()=>{
  const gate=(action,data,page='studio',on=true,auth=true)=>permits(page,'boot','studio',on,action,data,auth);
  assert(gate('playGame',id));assert(gate('stopGame'));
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
