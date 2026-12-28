const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {stage,sha}=require('../dist/api/sandbox-stage');
const {suggest,openSuite,matches,propose}=require('../dist/api/sandbox-copper');
const {SandboxRun,SandboxController,containerArgs}=require('../dist/api/sandbox');
const {actionEvidence}=require('../dist/api/game-details');

async function fixture(t){
  const dir=await fs.mkdtemp(join(await fs.realpath(tmpdir()),'pd-rooms-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const src=join(dir,'source'),dst=join(dir,'clone');
  await fs.mkdir(src);await fs.mkdir(dst);
  await fs.writeFile(join(src,'project.godot'),'[application]\nrun/main_scene="res://entry.tscn"\n[input]\nmove_right={ }\n');
  await fs.writeFile(join(src,'pilot.glb'),'fixture');
  return {src,dst,dir};
}
test('sandbox copies only local inputs and changes texture settings on the copy alone',async t=>{
  const {dir,src,dst}=await fixture(t);
  for(const d of ['.godot','.git','build','assets']){
    await fs.mkdir(join(src,d));
    await fs.writeFile(join(src,d,'item.tscn'),'[gd_scene]');
  }
  const original='importer="texture"\ncompress/mode=2\nprocess/size_limit=0\n';
  await fs.writeFile(join(src,'a.png.import'),original);
  await fs.writeFile(join(src,'other.glb'),'omit');
  await fs.writeFile(join(src,'export_credentials.cfg'),'no');
  await fs.writeFile(join(dir,'bad.gd'),'outside');
  await fs.symlink(join(dir,'bad.gd'),join(src,'escape.gd'));
  await fs.link(join(dir,'bad.gd'),join(src,'hardlink.gd'));
  await stage(src,dst,new AbortController().signal,new Set(['other.glb']));
  assert.deepEqual((await fs.readdir(dst)).sort(),['a.png.import','assets','pilot.glb','project.godot']);
  assert.equal(await fs.readFile(join(src,'a.png.import'),'utf8'),original);
  assert.match(await fs.readFile(join(dst,'a.png.import'),'utf8'),/mode=0\nprocess\/size_limit=1024/);
  assert.equal(await sha(join(src,'pilot.glb')),await sha(join(dst,'pilot.glb')));
  await fs.writeFile(join(dst,'pilot.glb'),'change');
  assert.equal(await fs.readFile(join(src,'pilot.glb'),'utf8'),'fixture');
  await assert.rejects(stage(src,join(src,'sub'),new AbortController().signal));
  await assert.rejects(stage(src,dst,AbortSignal.abort()));
});
test('offline runner has fixed mounts, no pull or network, hard resource limits and no model-selected command',()=>{
  const args=containerArgs('123','/private/tmp/copy');
  for(const [key,value]of [['--network','none'],['--pull','never'],['--cap-drop','ALL'],['--security-opt','no-new-privileges'],['--memory','6g']])
    assert.equal(args[args.indexOf(key)+1],value);
  assert.ok(args.includes('--read-only'));
  assert.equal(args.filter(x=>x.includes('type=bind')).length,2);
  assert.ok(args.some(x=>x.endsWith('target=/work/control,readonly')));
  assert.doesNotMatch(args.join(' '),/docker\.sock|--privileged/);
});
test('explicit input predicates outrank a model, mixed predicates stay uncertain and unknown actions default to a tap',()=>{
  const model={weights:{jump:3,move:-3},bias:0};
  assert.equal(suggest('jump',model).ticks,12);
  assert.equal(suggest('move',model).ticks,1);
  assert.equal(suggest('move',model,2).ticks,12);
  assert.deepEqual(suggest('jump',model,1),{name:'jump',ticks:1,via:'binding'});
  assert.equal(suggest('jump').via,'manual');
  assert.equal(suggest('unknown',model).via,'manual');
  assert.deepEqual(actionEvidence('Input.get_axis(&"left","right")\nInput.is_action_just_pressed("use")\nInput.is_action_pressed("use")\n# Input.is_action_pressed("bad")\nInput.is_action_pressed("move"+player)'),
    [['left',2],['right',2],['use',3]]);
});
test('scene and gameplay preserve selection and handle a dynamic spawn without claiming a placed model',async t=>{
  const {src}=await fixture(t);
  const model={path:'pilot.glb',sceneUses:[{scene:'level.tscn',node:'P1'},{scene:'level.tscn',node:'P2'}]};
  const a=await propose(src,model,'scene',1,'r');
  assert.equal(a.plan.node,'P2');assert.equal(a.plan.scene,'res://level.tscn');
  assert.equal(a.proposal.actions.length,0);
  assert.equal(a.driver,undefined);
  assert.equal(await matches(src,{'pilot.glb':a.plan.source}),true);
  await assert.rejects(propose(src,model,'scene',2,'r'));
  model.sceneUses=[];
  assert.equal((await propose(src,model,'scene',0,'r')).plan.node,'.');
  const game=await propose(src,model,'gameplay',0,'r',{move_right:2});
  assert.equal(game.plan.node,undefined);assert.equal(game.plan.scene,'res://entry.tscn');
  assert.equal(game.proposal.actions[0].via,'binding');
  assert.doesNotMatch(JSON.stringify(game.proposal),/weights|driver|proof|pilot\.glb/);
  await fs.writeFile(join(src,'pilot.glb'),'new');
  assert.equal(await matches(src,{'pilot.glb':a.plan.source}),false);
  assert.equal(openSuite(Buffer.from('{"schema":1,"driver":"untrusted"}')),undefined);
});
test('strict command API rejects caller-supplied paths, unknown fields, unconfirmed launch and stale sessions',async()=>{
  const c=new SandboxController({get:assert.fail});
  const target={project:'a'.repeat(16),asset:'a'.repeat(24),index:0,mode:'scene'};
  await assert.rejects(c.plan({...target,scene:'../evil'}));
  await assert.rejects(c.plan({...target,project:'workshop'}));
  await assert.rejects(c.begin({...target,source:'0'.repeat(64),scenario:false,revision:'x',confirm:false}));
  assert.throws(()=>c.action({id:require('node:crypto').randomUUID(),key:'run',script:'bad'}));
  assert.throws(()=>c.report({id:require('node:crypto').randomUUID(),after:0}));
  const run=new SandboxRun('/invalid',{plan:{actions:[]}});
  await assert.rejects(run.command({key:'play'}));
  run.state.frame={seq:1,ack:0,camera:false};
  await assert.rejects(run.command({key:'left'}));
  await assert.rejects(run.command({key:'action',index:2}));
  assert.equal(run.poll(1).frame,undefined);
  assert.equal(run.poll(0).frame.seq,1);
});
