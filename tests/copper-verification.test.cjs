'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {verification}=require('../dist/api/copper-verification');

test('punctuation alone cannot turn broad task hints into a gameplay shortlist',()=>{
  const files=new Map([['shot.gd','func shoot():\n  ammo -= 1']]);
  const items=[{path:'pilot.glb',direct:['shot.gd']}];
  assert.equal(verification(files,items,'Review shoot in shot.gd',2000,'?!...'),undefined);
});

test('shared controllers get one set of bounded read windows with one-based anchors',()=>{
  const file='actors/runner.gd',lines=Array(800).fill('');
  const methods=[10,30,730].map((line,i)=>{
    const name='dash_'+i;
    lines[line-1]='func '+name+'(): pass';
    return {file,line,endLine:line+5,name};
  });
  const files=new Map([[file,lines.join('\r\n')]]);
  const items=['runner.glb','runner_alt.glb'].map(path=>({path,flow:{methods}}));
  const plan=verification(files,items,'Trace dash');
  assert.equal(plan.partial,true);
  assert.equal(plan.files.length,1);
  const [entry]=plan.files;
  assert.equal(entry.file,file);
  assert.equal(entry.weak,undefined);
  assert.deepEqual(entry.at,['dash_0@10','dash_1@30','dash_2@730']);
  assert.equal(entry.read.length,2);
  const [first,last]=entry.read;
  assert.ok(first.offset+first.limit<=last.offset);
  for(const {offset,limit} of entry.read){
    assert.ok(offset>=1&&limit>0&&limit<=240&&offset+limit<=lines.length+1);
  }
  for(const {line} of methods)assert.ok(entry.read.some(w=>w.offset<=line&&line<w.offset+w.limit));
});

test('only safe indexed paths and declaration names surface, with supplemental matches marked weak',()=>{
  const bad=['../dash.gd','/dash.gd','.hidden/dash.gd','dir\\dash.gd','dash.txt','dash\n.gd'];
  const files=new Map(bad.map(file=>[file,'func dash(): pass']));
  files.set('dash.gd',['# func dash_comment():','var dash_token = "PRIVATE_VALUE"',
    'var text = """','func dash_decoy():','"""','func dash(): pass'].join('\n'));
  files.set('dash_binary.gd','func dash(): pass\0');
  files.set('unrelated.tscn','dash = 12');
  const task='Check dash token and ../dash.gd in missing.gd PRIVATE_REQUEST';
  const plan=verification(files,[{path:'runner.glb'}],task);
  assert.deepEqual(plan.files,[{file:'dash.gd',weak:true,read:[{offset:1,limit:6}],at:['dash@6']}]);
});

test('verification observes the remaining byte budget and file cap across all matches',()=>{
  const files=new Map(Array.from({length:15},(_,i)=>['dash_'+i+'.gd','func dash(): pass']));
  const items=[{path:'runner.glb'}],task='Trace dash';
  assert.equal(verification(files,items),undefined);
  assert.equal(verification(files,[],task),undefined);
  assert.equal(verification(files,items,task,100),undefined);
  const plan=verification(files,items,task);
  assert.equal(plan.files.length,7);
  const narrow=verification(files,items,task,410);
  assert.ok(narrow.files.length>0&&narrow.files.length<7);
  assert.ok(Buffer.byteLength(JSON.stringify(narrow))<=410);
  const long=new Map([...files].map(([file,text])=>['鳥'.repeat(180)+'/'+file,text]));
  assert.ok(Buffer.byteLength(JSON.stringify(verification(long,items,task,48000)))<=2000);
});

test('one gameplay shortlist spans every asset, ignoring unrelated keyword hits',()=>{
  const files=new Map(Array.from({length:8},(_,i)=>['dash_'+i+'.gd','func dash():\n  boost -= 1']));
  const methods=[2,3,4,5,6,7].map(i=>({file:'dash_'+i+'.gd',line:1,name:'dash',weak:true}));
  const items=['red.glb','blue.glb'].map((path,i)=>({path,flow:{methods:methods.slice(3*i,3*i+3)}}));
  const plan=verification(files,items,'Change colors',2000,'Does dash spend boost?');
  assert.equal(plan.focus,'gameplay');
  assert.equal(plan.files.length,3);
  assert.equal(new Set(plan.files.map(x=>x.file)).size,3);
  assert.ok(plan.files.every(x=>x.weak&&methods.some(m=>x.file===m.file)));
  assert.ok(plan.files.some(x=>x.file==='dash_2.gd'));
  assert.ok(plan.files.some(x=>x.file==='dash_5.gd'));
});

test('a question prefers a bound controller to a lexical match within the same shortlist',()=>{
  const files=new Map(['other.gd','child.gd','owner.gd'].map(file=>[file,'func catch_ball(): pass']));
  const methods=[...files.keys()].map(file=>({file,line:1,name:'catch_ball',
    weak:file!=='owner.gd',viaScene:file==='child.gd'?'ball.tscn':undefined}));
  const plan=verification(files,[{path:'dog.glb',flow:{methods}}],'Change carry clip',2000,'Can catch_ball fail?');
  assert.deepEqual(plan.files.map(x=>x.file),['owner.gd','child.gd','other.gd']);
  assert.deepEqual(plan.files.map(x=>!!x.weak),[false,true,true]);
});

test('dependency checks preserve weak origins and bound output independently of script fanout',()=>{
 const {dependencyChecks}=require('../dist/api/copper-verification');
 const {controllerIndex}=require('../dist/api/copper-links');
 const files=new Map([['actor.gd',Array.from({length:80},(_,i)=>'func fire_'+i+'():\n  timer_'+i+'_timer.start()\n  fx.finished.connect(queue_free)\nfunc release_'+i+'():\n  timer_'+i+'_timer.start()').join('\n')]]);
 const items=[{path:'actor.glb',flow:{methods:[{name:'fire_0',file:'actor.gd',weak:true,line:1}]}}];
 const index=controllerIndex(files);
 const leads=dependencyChecks(files,index,items,'fire',5000,'when can fire run?');
 assert.ok(leads.partial&&leads.items.length===2);
 assert.ok(leads.items.every(row=>row.weak));
 assert.ok(leads.items.every(row=>!row.receiver||row.receiver==='timer_0_timer'));
 items[0].scripts=['actor.gd'];
 for(const budget of [340,800,5000]){
   const result=dependencyChecks(files,index,items,'fire',budget);
   assert.ok(result.items.length<=6);
   assert.ok(Buffer.byteLength(JSON.stringify(result))<=Math.min(1400,budget));
 }
 assert.equal(dependencyChecks(files,index,items,'fire',100),undefined);
});

test('exact aliases keep other copies and weak controller paths out of shared dependency evidence',()=>{
 const {dependencyChecks}=require('../dist/api/copper-verification');
 const {controllerIndex}=require('../dist/api/copper-links');
 const files=new Map([
  ['owner.gd','var a=load("res://pilot.glb")'],
  ['two.gd','var a=load("res://pilot.glb")'],
  ['menu.gd','var a=load("res://alternate.glb")'],
  ['hint.gd','var a="res://alternate.glb"\nfunc fire():\n    delay_timer.start()\nfunc recoil():\n    delay_timer.start()']
 ]);
 const index=controllerIndex(files);
 const alias={path:'pilot.glb',selectedPath:'alternate.glb',aliases:['alternate.glb'],direct:['owner.gd','two.gd']};
 assert.equal(dependencyChecks(files,index,[alias],'pilot change',5000),undefined);
 const hint={path:'alternate.glb',direct:['hint.gd'],controllers:[{file:'hint.gd',binding:{weak:true}}],
   flow:{methods:[{name:'fire',file:'hint.gd',weak:true,line:2}]}};
 const result=dependencyChecks(files,index,[hint],'fire',5000);
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].weak,true);
 assert.equal(result.items[0].kind,'timer');
});

test('a reused parent does not pull other shared children into a model review',()=>{
 const {dependencyChecks}=require('../dist/api/copper-verification');
 const {controllerIndex}=require('../dist/api/copper-links');
 const files=new Map([
  ['parent.tscn','[ext_resource type="PackedScene" path="res://sibling.tscn" id="1"]\n[node name="Root" type="Node"]\n[node name="Sibling" parent="." instance=ExtResource("1")]'],
  ['sibling.tscn','[node name="Sibling" type="Node"]'],
  ['race.gd','var x = load("res://parent.tscn")\nvar y = load("res://sibling.tscn")'],
  ['menu.gd','var x = load("res://parent.tscn")']
 ]);
 const links=controllerIndex(files);
 const check=item=>dependencyChecks(files,links,[item],'model change',2000).items.map(i=>i.resource);
 assert.deepEqual(check({path:'actor.glb',direct:['parent.tscn']}),['parent.tscn']);
 assert.deepEqual(check({path:'parent.tscn'}),['parent.tscn','sibling.tscn']);
});

test('unrelated cleanup from a shortlisted controller does not answer a playback question',()=>{
 const {dependencyChecks}=require('../dist/api/copper-verification');
 const {controllerIndex}=require('../dist/api/copper-links');
 const files=new Map([['actor.gd','func remove_sparks():\n  glow.queue_free()']]);
 const items=[{path:'actor.glb',scripts:['actor.gd'],flow:{methods:[{file:'actor.gd',name:'remove_sparks',line:1}]}}];
 const links=controllerIndex(files);
 assert.equal(dependencyChecks(files,links,items,'Change jump timing',2000,'Can the actor jump twice?'),undefined);
 const result=dependencyChecks(files,links,items,'Change jump timing',2000,'What needs cleanup?');
 assert.equal(result.items[0].cleanup,'glow.queue_free');
});
