'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash,randomUUID}=require('node:crypto');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {scan}=require('../dist/api/scan');
const {render}=require('../dist/api/feedback-render');
const {gameChanges}=require('../dist/api/game-changes');
const {permits}=require('../desktop/host.cjs');
const project='0123456789abcdef';
const sha=data=>createHash('sha256').update(data).digest('hex');
const yes=async()=>true;
async function setup(t){
  const dir=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'pd-change-')));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'game'),home=join(dir,'home');
  fs.mkdirSync(root);fs.mkdirSync(home);
  fs.writeFileSync(join(home,'projects.json'),JSON.stringify({[project]:root}));
  fs.writeFileSync(join(root,'project.godot'),'[application]\nconfig/name="Fixture"\n');
  const source=Buffer.alloc(44+1600,1);
  source.write('RIFF');source.writeUInt32LE(source.length-8,4);source.write('WAVEfmt ',8);
  source.writeUInt32LE(16,16);source.writeUInt16LE(1,20);source.writeUInt16LE(1,22);
  source.writeUInt32LE(8000,24);source.writeUInt32LE(16000,28);source.writeUInt16LE(2,32);
  source.writeUInt16LE(16,34);source.write('data',36);source.writeUInt32LE(source.length-44,40);
  const file=join(root,'foot.wav');
  fs.writeFileSync(file,source);
  const a=(await scan(root)).assets.find(a=>a.path==='foot.wav');
  const operation=['fade',30,75],{candidate}=render(source,operation);
  const key=sha('local'),token=randomUUID(),digest=sha(candidate);
  const row={key,token,decision:'approved',info:{asset:a.id,version:a.version,
    source:sha(source),references:sha(JSON.stringify(Object.entries(a.referenceVersions??{}).sort())),digest,operation}};
  const apply={project,action:'apply',items:[{token,key,digest}]};
  const run=(req=apply,confirm=yes,active=()=>true)=>gameChanges(home,req,async()=>row,confirm,active);
  return {file,source,candidate,row,apply,run,root,home};
}
test('native gate accepts authenticated review IDs, never arbitrary files or edit instructions',async t=>{
  const {apply}=await setup(t);
  const gate=(arg,online=true,auth=true,page='studio')=>permits(page,'boot','studio',online,'gameChanges',arg,auth);
  assert.equal(gate(apply),true);
  for(const result of [gate(apply,false),gate(apply,true,false),gate(apply,true,true,'boot'),
    gate({...apply,path:'other.wav'}),gate({...apply,items:[{...apply.items[0],operation:['fade',1,5]}]}),
    gate({...apply,items:Array(9).fill(apply.items[0])})])assert.equal(result,false);
});
test('cancel, stale approval, duplicate, changed review and session loss cannot write',async t=>{
  const {file,source,row,apply,run}=await setup(t);
  assert.ok((await run(apply,async()=>false)).cancelled);
  for(const decision of ['pending','rejected']){
    row.decision=decision;
    await assert.rejects(run());
  }
  row.decision='approved';
  await assert.rejects(run({...apply,items:[...apply.items,...apply.items]}));
  await assert.rejects(run(apply,async()=>{row.decision='pending';return true;}));
  row.decision='approved';
  let active=true;
  await assert.rejects(run(apply,async()=>{active=false;return true;},()=>active));
  assert.deepEqual(fs.readFileSync(file),source);
  assert.deepEqual((await run({project,action:'status'})).undo,[]);
});
test('review lists the exact target, backs up privately, restores bytes and rejects stale replay',async t=>{
  const {file,source,candidate,apply,run,root,home}=await setup(t);
  assert.equal((await run(apply,async(_,detail)=>{
    assert(detail.includes(root)&&detail.includes('Files to change\nfoot.wav'));return true;
  })).applied,1);
  assert.deepEqual(fs.readFileSync(file),candidate);
  assert.equal(fs.statSync(join(home,'feedback-changes',project,sha(source))).mode&0o777,0o600);
  const undo={project,action:'undo'};
  assert.deepEqual((await run(undo,async()=>false)).undo,['foot.wav']);
  assert.deepEqual(fs.readFileSync(file),candidate);
  assert.equal((await run(undo)).restored,1);
  assert.deepEqual(fs.readFileSync(file),source);
  await assert.rejects(run());
  await assert.rejects(run(undo));
});
test('preserve edits during review, after installation and when a backup is damaged',async t=>{
  const {file,run,apply,source,home}=await setup(t);
  await run();
  const undo={project,action:'undo'};
  const backup=join(home,'feedback-changes',project,sha(source));
  fs.writeFileSync(backup,'broken');
  await assert.rejects(run(undo));
  fs.writeFileSync(backup,source);
  await assert.rejects(run(undo,async()=>{fs.writeFileSync(file,'newer');return true;}));
  assert.equal(fs.readFileSync(file,'utf8'),'newer');
  await assert.rejects(run(apply));
});
test('sound status reports redirected catalog IDs and rechecks the route after confirmation',async t=>{
  const {root,file,row,apply,source,run}=await setup(t);
  const status=async()=>(await run({project,action:'status'})).redirectedSounds;
  assert.deepEqual(await status(),[]);
  fs.mkdirSync(join(root,'catalog_swaps'));
  const routes=join(root,'catalog_swaps','sounds.json');
  for(const invalid of ['[]','{"broken"']){
    fs.writeFileSync(routes,invalid);
    assert.equal(await status(),null);
    await assert.rejects(run());
  }
  fs.writeFileSync(routes,'{}');
  await assert.rejects(run(apply,async()=>{
    fs.writeFileSync(routes,'{"foot.wav":"other.wav"}');
    return true;
  }),/redirected/);
  assert.deepEqual(await status(),[row.info.asset]);
  assert.deepEqual(fs.readFileSync(file),source);
});
test('refuse redirected routes, linked files and changes during confirmation',async t=>{
  const {root,file,apply,source,run}=await setup(t);
  fs.mkdirSync(join(root,'catalog_swaps'));
  const routes=join(root,'catalog_swaps','sounds.json');
  fs.writeFileSync(routes,'{"foot.wav":"other.wav"}');
  await assert.rejects(run(),/redirected/);
  fs.writeFileSync(routes,'{}');
  await assert.rejects(run(apply,async()=>{fs.renameSync(file,file+'.saved');fs.symlinkSync(file+'.saved',file);return true;}));
  assert.deepEqual(fs.readFileSync(file+'.saved'),source);
});

test('Changes checks receipt paths only and leaves external changes alone',async t=>{
  const {file,source,candidate,run,home}=await setup(t);
  const status=()=>run({project,action:'status'});
  const entries=fs.readdirSync(home);
  assert.deepEqual((await status()).files,[]);
  assert.deepEqual(fs.readdirSync(home),entries);
  await run();
  async function confirm(state,expected){
    assert.deepEqual((await status()).files,[{path:'foot.wav',state}]);
    if(expected)assert.deepEqual(fs.readFileSync(file),expected);
    else assert(!fs.existsSync(file));
  }
  await confirm('Applied',candidate);
  fs.writeFileSync(file,'new recording');
  await confirm('Changed on disk',Buffer.from('new recording'));
  await assert.rejects(run({project,action:'undo'}));
  fs.writeFileSync(file,source);
  await confirm('Original on disk',source);
  fs.unlinkSync(file);
  await confirm('Needs review');
});

test('a familiar file name cannot activate game-specific settings on an unverified project',async t=>{
  const {run,root}=await setup(t);
  fs.mkdirSync(join(root,'game'));
  for(const name of ['field_supplies','field_gesture','throwables'])
    fs.writeFileSync(join(root,'game',name+'.gd'),'# another game');
  assert.equal((await run({project,action:'status'})).canPatchThrows,false);
});

test('a verified restoration outlives the undo stack and follows later disk changes',async t=>{
  const {run,row,source,file,home,root}=await setup(t);
  const status=()=>run({project,action:'status'}),undo={project,action:'undo'};
  const initial=await run();
  assert.deepEqual(initial.installed,[row.token]);
  assert.deepEqual(initial.reviewAgain,[]);
  const applied=fs.readFileSync(file);
  fs.writeFileSync(file,'another take');
  const changed=await status();
  assert.deepEqual(changed.reviewAgain,[row.token]);
  assert.deepEqual(changed.installed,[]);
  assert.equal(changed.files[0].state,'Changed on disk');
  assert.equal(fs.readFileSync(file,'utf8'),'another take');
  fs.unlinkSync(file);
  assert.deepEqual((await status()).reviewAgain,[row.token]);
  fs.writeFileSync(file,applied);
  assert.deepEqual((await status()).reviewAgain,[]);
  assert.equal(initial.activity.length,1);
  assert.ok(initial.activity[0].appliedAt);
  await run(undo,async()=>false);
  assert.deepEqual((await status()).activity,initial.activity);
  await run(undo);
  const returned=await status();
  assert.deepEqual(returned.undo,[]);
  assert.deepEqual(returned.installed,[]);
  assert.deepEqual(returned.restoredTokens,[row.token]);
  assert.deepEqual(returned.reviewAgain,[]);
  assert.deepEqual(returned.files,[{path:'foot.wav',state:'Original restored'}]);
  assert.equal(returned.activity[0].appliedAt,initial.activity[0].appliedAt);
  assert.ok(returned.activity[0].restoredAt);
  assert.deepEqual(returned.activity[0].paths,['foot.wav']);
  assert(!JSON.stringify(returned.activity).includes(root));
  fs.writeFileSync(file,'later edit');
  assert.equal((await status()).files[0].state,'Changed on disk');
  assert.deepEqual((await status()).restoredTokens,[]);
  assert.deepEqual((await status()).reviewAgain,[row.token]);
  await assert.rejects(run(undo));
  assert.equal(fs.readFileSync(file,'utf8'),'later edit');
  fs.unlinkSync(file);
  assert.equal((await status()).files[0].state,'Needs review');
  fs.writeFileSync(file,source);
  assert.deepEqual((await status()).restoredTokens,[row.token]);
  const other=join(root,'other');
  fs.mkdirSync(other);fs.copyFileSync(join(root,'project.godot'),join(other,'project.godot'));
  fs.writeFileSync(join(home,'projects.json'),JSON.stringify({[project]:other}));
  assert.deepEqual((await status()).activity,[]);
  assert.deepEqual((await status()).files,[]);
});

test('a legacy active receipt can still be restored without inventing an apply date',async t=>{
  const {run,home,file,source}=await setup(t);
  await run();
  const path=join(home,'feedback-changes',project,'history.json');
  const {active}=JSON.parse(fs.readFileSync(path));
  fs.writeFileSync(path,JSON.stringify(active.map(({appliedAt,...receipt})=>receipt)));
  const result=await run({project,action:'undo'});
  assert.deepEqual(fs.readFileSync(file),source);
  assert.equal(result.activity[0].appliedAt,undefined);
  assert.ok(result.activity[0].restoredAt);
});
