const {test}=require('node:test');
const assert=require('node:assert/strict');
const {GameIndex,gameSource}=require('../dist/api/game-links');
const {motionAdvice,motionContext}=require('../dist/api/motion-advice');
const {buildSync}=require('esbuild');

function fixture(files){
  const index=new GameIndex();
  for(const [path,text] of Object.entries(files))index.sources.set(path,gameSource(path,text));
  return index;
}

test('Godot resources follow their assigned nodes, aliases and library tracks across scene boundaries',()=>{
  const index=fixture({
    'main.tscn':`[gd_scene format=3]
[ext_resource type="PackedScene" path="res://actor.tscn" id="a"]
[ext_resource type="PackedScene" path="res://prop.glb" id="b"]
[ext_resource type="AudioStream" path="res://ambient.wav" id="c"]
[ext_resource type="AnimationLibrary" path="res://run.tres" id="d"]
[node name="Level" type="Node3D"]
[node name="Hero" parent="." instance=ExtResource("a")]
[node name="Door" parent="." instance=ExtResource("b")]
[node name="Arm" type="Skeleton3D" parent="Hero"]
bones/0/name = "Hand"
[node name="Movement" type="AnimationPlayer" parent="Hero"]
libraries/ = ExtResource("d")
[node name="Music" type="AudioStreamPlayer" parent="."]
stream = ExtResource("c")`,
    'actor.tscn':`[gd_scene format=3]
[ext_resource type="PackedScene" path="res://alias.glb" id="a"]
[node name="Skin" instance=ExtResource("a")]`,
    'run.tres':`[gd_resource type="AnimationLibrary" format=3]
[ext_resource type="AudioStream" path="res://step.wav" id="s"]
[sub_resource type="Animation" id="r"]
resource_name = "Run"
tracks/0/keys = {"stream": ExtResource("s")}
[resource]
_data = {&"Sprint": SubResource("r")}`
  });
  const hero={path:'hero.glb',aliases:['alias.glb']},door={path:'prop.glb',aliases:[]};
  index.connect([hero,door],new Set(['ambient.wav','step.wav']));
  assert.equal(door.gameLinks,undefined);
  assert.deepEqual(door.sceneUses,[{scene:'main.tscn',node:'Door',depth:0}]);
  assert.deepEqual(hero.sceneUses,[{scene:'main.tscn',node:'Hero',depth:1},{scene:'actor.tscn',node:'.',depth:0}]);
  assert.deepEqual(hero.gameLinks.sounds,[{name:'Audio stream',path:'step.wav',source:'run.tres'}]);
  assert.deepEqual(hero.gameLinks.animation.map(r=>r.name),['Movement · AnimationPlayer','Sprint','Run']);
  assert.ok(hero.gameLinks.rig.some(r=>r.name==='Hand'));
});
test('script cues stay scoped, ignore comments, ambiguous references and missing recordings',()=>{
  const index=fixture({'actors/bird.gd':`const skin = preload("../bird.glb")
anim.play("Take off")
rig.find_bone("Wing")
audio.play("flap")
# audio.play("wrong")
# load("res://dog.glb")`,
    'shared.gd':'load("res://bird.glb")\nload("res://dog.glb")\naudio.play("wrong")'});
  const bird={path:'bird.glb',aliases:[]},dog={path:'dog.glb',aliases:[]};
  for(const file of ['a.wav','b.ogg','missing.wav'])index.cue('flap',file,'cues.json');
  index.cue('wrong','wrong.wav','cues.json');
  index.connect([bird,dog],new Set(['a.wav','b.ogg','wrong.wav']));
  assert.deepEqual(bird.gameLinks.sounds.map(r=>r.path),['a.wav','b.ogg']);
  assert.deepEqual(bird.gameLinks.animation.map(r=>r.name),['Take off']);
  assert.equal(bird.gameLinks.rig[0].name,'Wing');
  assert.equal(dog.gameLinks,undefined);
  assert.ok(!JSON.stringify(motionContext(bird)).includes('bird.gd'));
  assert.equal(motionAdvice(bird).trial,false);
});

function field(){
  const list=(key,fn)=>'const '+key+' := [\n'+Array.from({length:10},(_,i)=>fn(i)).join(',\n')+'\n]\n';
  const index=fixture({
    'game/view.gd':'extends Camera3D',
    'game/view_item.gd':'const SLUGS := ["a","b","c","d","e","f","g","kestrel","i","j"]\n'+
      list('FIT',()=>'[.32,.01,-.08,Vector3.ZERO,Vector3(.01,0,0),.17,.08]')+
      list('TRIGGER_PALM',()=>'Vector3(.01,.02,.03)')+
      'var path = "res://assets/field/%s.glb"%SLUGS[id] if id!=6 else "res://special.glb"\n'+
      'if id==7: mechanism = preload("res://game/test_reload.gd").new()',
    'game/rules.gd':list('GEAR',i=>'{"kick":.08,"load":'+(i+1)+'}'),
    'game/audio.gd':list('SHOTS',i=>'"sound_'+i+'"')+'const SHELL_LOADERS := [3,9]',
    'game/view_motion.gd':list('REFILL_TIMES',i=>i===7?'preload("res://game/test_reload.gd").BEATS':'Vector3(.2,.5,.8)')+
      '_duration = [.2,.2,.2,.2,.2,.2,.2,.3,.2,.2][id]',
    'game/test_reload.gd':'const BEATS = Vector3(.1,.4,.9)'
  });
  const models=['assets/field/kestrel.glb','special.glb','elsewhere/kestrel.glb'].map(path=>({path,aliases:[]}));
  for(const i of [6,7])index.cue('sound_'+i,i+'.wav','public/audio/combat_cues.json');
  index.connect(models,new Set(['6.wav','7.wav']));
  return models;
}
test('indexed weapon paths, alternative file and timings come from the selected game',()=>{
  const [weapon,alt,other]=field();
  assert.deepEqual(weapon.gameLinks.field.beats,[.1,.4,.9]);
  assert.equal(weapon.gameLinks.field.sourcePath,weapon.path);
  assert.equal(alt.gameLinks.field.sourcePath,alt.path);
  assert.equal(weapon.gameLinks.field.reload,8);
  assert.equal(weapon.gameLinks.sounds[0].path,'7.wav');
  assert.equal(alt.gameLinks.sounds[0].path,'6.wav');
  assert.equal(other.gameLinks,undefined);
  assert.equal(motionAdvice(weapon).trial,true);
  assert.equal(motionAdvice({...weapon,facts:{clips:['reload'],bones:0}}).trial,false);
  assert.equal(motionAdvice({...weapon,facts:{clips:[],bones:1}}).trial,false);
  assert.equal(motionAdvice({}).trial,false);
});

test('rigid trial preserves the original payload and reloads as playable GLB animation with socket nodes',async()=>{
  const THREE=await import('three');
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const mod={exports:{}};
  const js=buildSync({entryPoints:['ui/field-preview.ts'],bundle:true,platform:'node',format:'cjs',external:['three'],write:false});
  new Function('module','require',js.outputFiles[0].text)(mod,()=>THREE);
  const {trialGlb,fieldBounds,fieldPose,rigidBounds}=mod.exports;
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Original'}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:36}],
    bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3,min:[0,0,0],max:[1,1,0]}]};
  const json=Buffer.from(JSON.stringify(doc)),size=Math.ceil(json.length/4)*4,bin=Buffer.alloc(size+28+36);
  [0x46546c67,2,bin.length,size,0x4e4f534a].forEach((v,i)=>bin.writeUInt32LE(v,i*4));
  bin.fill(32,20,20+size);json.copy(bin,20);bin.writeUInt32LE(36,20+size);bin.writeUInt32LE(0x004e4942,24+size);
  new Float32Array(bin.buffer,size+28).set([0,0,0,1,0,0,0,1,0]);
  const f=field()[0].gameLinks.field,center=new THREE.Vector3(.5,.5,0);
  const output=trialGlb(bin.buffer,f,center,1);
  const bytes=Buffer.from(output),start=28+bytes.readUInt32LE(12);
  assert.deepEqual(bytes.subarray(start,start+36),bin.subarray(size+28));
  const loaded=await new GLTFLoader().parseAsync(output,'');
  assert.deepEqual(loaded.animations.map(c=>c.name),['fire','reload']);
  assert.ok(loaded.scene.getObjectByName('Socket_Muzzle'));
  const mixer=new THREE.AnimationMixer(loaded.scene);
  mixer.clipAction(loaded.animations[1]).play();mixer.update(f.reload*.5);
  const expected=fieldPose(f,'reload',.5);
  const actual=loaded.scene.getObjectByName('Original').localToWorld(center.clone());
  assert.ok(actual.distanceTo(expected.offset.clone().add(center))<1e-5);
  const rest=new THREE.Box3(new THREE.Vector3(-1,-1,-1),new THREE.Vector3(1,1,1));
  assert.ok(fieldBounds(f,'reload',rest).containsPoint(expected.offset.multiplyScalar(3.3)));
  assert.ok(rigidBounds(loaded.animations[1],rest,center,3.3).containsPoint(expected.offset));
  assert.throws(()=>trialGlb(output,f,center,1));
});

test('browser game folders resolve local audio, refresh source-only edits and leave loose imports separate',async()=>{
  const mod={exports:{}};
  const js=buildSync({entryPoints:['ui/browser-library.ts'],bundle:true,platform:'node',format:'cjs',write:false});
  new Function('module','document',js.outputFiles[0].text)(mod,{getElementById:()=>null});
  const {BrowserLibrary,inspectGame}=mod.exports;
  function file(path,content){
    const f=new File([content],path.split('/').pop(),{lastModified:1});
    Object.defineProperty(f,'webkitRelativePath',{value:'Game/'+path});
    return f;
  }
  const files=[file('project.godot','config_version=5'),file('assets/model.glb',new Uint8Array(20)),
    file('sfx/cues.json','{"cues":[{"id":"click","file":"a.wav"}]}'),file('sfx/a.wav','take')];
  const first=new BrowserLibrary();
  await first.linkGame(await inspectGame([...files,file('script.gd','load("res://assets/model.glb")\naudio.play("click")')]));
  assert.equal(first.assets()[0].gameLinks.sounds[0].path,'sfx/a.wav');
  assert.equal(first.gameSounds[0].file,files[3]);
  assert.equal(first.gameSounds[0].url,undefined);
  const second=new BrowserLibrary();
  await second.linkGame(await inspectGame(files));
  second.retainImports(first);
  assert.equal(second.assets()[0].gameLinks,undefined);
  assert.equal(second.assets().length,1);
  const large=file('large.glb','placeholder'),oversize=file('oversize.glb','placeholder');
  Object.defineProperty(large,'size',{value:85*1024*1024});
  Object.defineProperty(oversize,'size',{value:161*1024*1024});
  const viewer=new BrowserLibrary();
  await viewer.linkGame(await inspectGame([files[0],large,oversize]));
  assert.deepEqual(viewer.assets().map(a=>a.name),['large.glb']);
  await assert.rejects(viewer.import(large),/64 MiB/);
});

test('scene test uses placed nodes only, handles nested cycles and keeps locations out of Copper context',()=>{
  const index=fixture({
    'level.tscn':'[gd_scene format=3]\n[ext_resource type="PackedScene" path="res://asset.tscn" id="1"]\n[ext_resource type="PackedScene" path="res://unused.glb" id="2"]\n[node name="Level" type="Node3D"]\n[node name="A" parent="." instance=ExtResource("1")]\n[node name="B" parent="." instance=ExtResource("1")]',
    'asset.tscn':'[gd_scene format=3]\n[ext_resource type="PackedScene" path="res://level.tscn" id="1"]\n[ext_resource type="PackedScene" path="res://tree.glb" id="2"]\n[node name="Root" type="Node3D"]\n[node name="Cycle" parent="." instance=ExtResource("1")]\n[node name="Tree" parent="." instance=ExtResource("2")]'
  });
  const tree={path:'tree.glb',aliases:[],facts:{bones:0,clips:[],triangles:500000,instances:6}};
  const unused={path:'unused.glb',aliases:[]};
  index.connect([tree,unused],new Set());
  assert.deepEqual(tree.sceneUses.map(p=>p.node),['A/Tree','B/Tree','Tree']);
  assert.equal(unused.sceneUses,undefined);
  const ctx=motionContext(tree);
  assert.equal(ctx.checks.placements,3);
  assert.match(ctx.checks.geometry,/500,000 triangles/);
  assert.doesNotMatch(JSON.stringify(ctx),/level\.tscn|A\/Tree|tree\.glb/);
});

test('script references stay distinct from scene paths even with multiple models, comments and dynamic loads',()=>{
  const i=fixture({
    'level.gd':`var shell="res://a.glb"
var second=preload("res://b.glb")
var other=load("res://a.glb")
# preload("res://c.glb")
var built=load("res://"+name+".glb")`,
    'items.gd':'var scene=preload("res://a.glb")'
  });
  const models=['a','b','c'].map(name=>({path:name+'.glb',aliases:[]}));
  i.connect(models,new Set());
  assert.deepEqual(models.map(m=>m.scriptRefs),[['level.gd','items.gd'],['level.gd'],undefined]);
  assert.ok(models.every(m=>!m.sceneUses?.length));
});
