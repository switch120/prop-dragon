const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {createHash}=require('node:crypto');
const {GameIndex,gameSource}=require('../dist/api/game-links');
const {resourceTake}=require('../dist/api/motion-data');
const {motionContext}=require('../dist/api/motion-advice');
const {serveMotion}=require('../dist/api/motion-files');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const mod={exports:{}};
new Function('module','exports',buildSync({entryPoints:['ui/motion-bake.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(mod,mod.exports);
const {bakeMotion,unpackMotion}=mod.exports;
function model(nodes=[{name:'Cabinet',children:[1]},{mesh:0,name:'Lid'}],roots=[0]){
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:roots}],nodes,
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:36}],
    bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3,min:[0,0,0],max:[1,1,0]}]};
  const json=Buffer.from(JSON.stringify(doc)),size=Math.ceil(json.length/4)*4,bin=Buffer.alloc(size+28+36);
  [0x46546c67,2,bin.length,size,0x4e4f534a].forEach((v,i)=>bin.writeUInt32LE(v,i*4));
  bin.fill(32,20,20+size);json.copy(bin,20);bin.writeUInt32LE(36,20+size);bin.writeUInt32LE(0x004e4942,24+size);
  new Float32Array(bin.buffer,size+28).set([0,0,0,1,0,0,0,1,0]);
  return bin.buffer;
}
const block=`[sub_resource type="Animation" id="move"]
resource_name = "Open"
length = 2.0
tracks/0/type = "position_3d"
tracks/0/path = NodePath("Lid")
tracks/0/interp = 1
tracks/0/keys = PackedFloat32Array(0, 1, 0, 0, 0, 1, 1, 0, 3, 0)
tracks/1/type = "scale_3d"
tracks/1/path = NodePath("Lid")
tracks/1/interp = 0
tracks/1/keys = PackedFloat32Array(0,1,1,1,1, 1,1,2,2,2)`;
test('a cabinet scene yields an independent GLB with its Godot keys and hold time',async()=>{
  const index=new GameIndex();
  index.sources.set('room.tscn',gameSource('room.tscn',`[gd_scene format=3]
[ext_resource type="PackedScene" path="res://box.glb" id="box"]
${block}
[sub_resource type="AnimationLibrary" id="lib"]
_data = {&"Open":SubResource("move")}
[node name="Box" instance=ExtResource("box")]
[node name="Player" type="AnimationPlayer" parent="."]
libraries/ = SubResource("lib")`));
  const box={path:'box.glb',aliases:[]};
  index.connect([box],new Set());
  assert.equal(box.gameLinks.takes.length,1);
  assert.equal(motionContext(box).recommendation,'Compare a GLB bake');
  assert.ok(!JSON.stringify(motionContext(box)).includes('Lid'));
  const source=model(),before=source.slice(0);
  const result=bakeMotion(source,box.gameLinks.takes);
  assert.deepEqual(source,before);
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const T=await import('three');
  const g=await new GLTFLoader().parseAsync(result.bytes,'');
  const mixer=new T.AnimationMixer(g.scene);mixer.clipAction(g.animations[0]).play();
  const lid=g.scene.getObjectByName('Lid');
  assert.equal(g.animations[0].duration,2);
  mixer.update(.5);assert.equal(lid.position.y,1.5);assert.equal(lid.scale.x,1);
  mixer.update(1);assert.equal(lid.position.y,3);assert.equal(lid.scale.x,2);
  const more=bakeMotion(result.bytes,box.gameLinks.takes);
  assert.equal(more.takes[0].name,'Open · Copper 1');
});
test('only a player rooted at the actual model can offer resource tracks for comparison',()=>{
  function takes(target,scene,player='.',props=''){
    const index=new GameIndex();
    index.sources.set('level.tscn',gameSource('level.tscn',[
      '[gd_scene format=3]','[ext_resource type="PackedScene" path="res://box.glb" id="box"]',
      block.replaceAll('Lid',target),'[sub_resource type="AnimationLibrary" id="lib"]',
      '_data = {&"Open":SubResource("move")}',scene,
      '[node name="Player" type="AnimationPlayer" parent="'+player+'"]',props,'libraries/ = SubResource("lib")'
    ].join('\n')));
    const box={path:'box.glb',aliases:[]};
    index.connect([box],new Set());
    assert.ok(box.gameLinks.animation.length);
    return box.gameLinks.takes??[];
  }
  const room='[node name="World" type="Node3D"]\n[node name="Box" parent="." instance=ExtResource("box")]';
  const sibling='\n[node name="Lid" type="Node3D" parent="."]';
  for(const target of ['.','Lid']){
    assert.deepEqual(takes(target,room+sibling),[]);
    assert.deepEqual(takes(target,room,'Box','root_node = NodePath("../..")'),[]);
    const direct=takes(target,room+sibling,'Box');
    assert.equal(direct.length,1);
    assert.equal(bakeMotion(model(),direct).takes[0].tracks[0].target,target==='.'?0:1);
  }
  assert.deepEqual(takes('Lid',room+'\n[node name="Lid" type="Node3D" parent="Box"]','Box'),[]);
  const direct=takes('Lid',room,'Box');
  assert.throws(()=>bakeMotion(model([{name:'Box',children:[1]},{name:'Other',children:[2]},{name:'Lid'}]),direct),/Cannot bind/);
  assert.throws(()=>bakeMotion(model([{name:'Box'},{name:'Lid'}],[0,1]),direct),/Cannot bind/);
});
test('relative resource paths keep their target without rebinding a different branch by leaf name',()=>{
  assert.equal(resourceTake(block.replaceAll('Lid','./Lid'),'Open').tracks[0].node,'Lid');
  assert.equal(resourceTake(block.replaceAll('Lid','.'),'Open').tracks[0].node,'.');
  for(const path of ['OtherObject/Lid','./OtherObject/Lid','/Lid','./']){
    assert.equal(resourceTake(block.replace('Lid',path),'Open'),undefined,path);
  }
});
test('declines unsupported interpolation, mixed tracks, missing and ambiguous nodes',()=>{
  for(const v of [block.replace('position_3d','audio'),block.replace('interp = 1','interp = 2'),block.replace('Lid','../Lid')])
    assert.equal(resourceTake(v,'Open'),undefined);
  const take=resourceTake(block,'Open');
  for(const nodes of [[{name:'Door'}],[{name:'Lid'},{name:'Lid'}]])
    assert.throws(()=>bakeMotion(model(nodes),[take]),/Cannot bind/);
  assert.throws(()=>bakeMotion(model(),[{...take,tracks:[...take.tracks,take.tracks[0]]}]),/Multiple/);
});
test('portable captures bind source and rig by content, retain event timing and plateau edges',async()=>{
  const source=model(),rig=model([{name:'Panel',mesh:0}]);
  const sha=b=>createHash('sha256').update(Buffer.from(b)).digest('hex');
  const pack=(data,raw)=>{
    const json=Buffer.from(JSON.stringify(data)),bin=new Uint8Array(4+json.length+raw.byteLength);
    new DataView(bin.buffer).setUint32(0,json.length,true);bin.set(json,4);bin.set(new Uint8Array(raw),4+json.length);
    return bin.buffer;
  };
  const action={name:'Shift',times:[0,.25,.5,.75,1],events:[{time:.75,name:'tap',cue:'step'}],
    tracks:[{node:'Panel',path:'translation',values:[0,0,0, 0,0,0, 0,0,0, 1,2,3, 1,0,0]}]};
  const data={format:'copper-motion-1',revision:'abc',source:sha(source),rig:sha(rig),coverage:'rig',actions:[action]};
  await assert.rejects(unpackMotion(rig,pack(data,rig)),/different model/);
  await assert.rejects(unpackMotion(source,pack(data,source)),/rig is incomplete/);
  const p=await unpackMotion(source,pack(data,rig)),r=bakeMotion(p.rig,p.capture.actions);
  assert.equal(r.outputKeys,4);
  const d=JSON.parse(Buffer.from(r.bytes,20,new DataView(r.bytes).getUint32(12,true)));
  assert.equal(d.animations[0].extras.events[0].time,.75);
  assert.throws(()=>bakeMotion(rig,[{...action,events:[{name:'tap',time:2}]}]));
  assert.throws(()=>bakeMotion(rig,[{...action,times:[0,.25,.25,.75,1]}]));
});
test('desktop captures are scoped to registered IDs and reject symlinks',async t=>{
  const base=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'copper-review-')));
  t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const project='a'.repeat(16),asset='2'.repeat(24),folder=path.join(base,'motion',project);
  await fs.mkdir(folder,{recursive:true});
  const file=path.join(folder,asset+'.copper-motion');
  await fs.writeFile(file,'sample');
  const headers={};const res={setHeader:(k,v)=>headers[k]=v,end(){}};
  await serveMotion(base,project,asset,res,true);
  assert.equal(headers['Content-Length'],6);
  await assert.rejects(serveMotion(base,'..',asset,res,true));
  await fs.symlink(file,path.join(folder,'3'.repeat(24)+'.copper-motion'));
  await assert.rejects(serveMotion(base,project,'3'.repeat(24),res,true));
});
test('engine evidence only applies to the tested bytes, equal sample counts and valid settings',async()=>{
  const source=model(),sha256=createHash('sha256').update(Buffer.from(source)).digest('hex');
  const slow={hz:30,optimizer:true,prune:true,jointMM:5,propMM:8,angle:2,misses:2,samples:100};
  const best={...slow,hz:60,misses:0,jointMM:.001,optimizer:false};
  const checks={sha256,engine:'Godot',runs:[slow,best]};
  const measure=mod.exports.importChecks;
  assert.equal((await measure(source,checks)).best.hz,60);
  assert.equal(await measure(model([{name:'Other'}]),checks),undefined);
  assert.equal(await measure(source,{...checks,runs:[slow,{...best,samples:2}]}),undefined);
  assert.equal(await measure(source,{...checks,runs:[{...best,propMM:-1}]}),undefined);
});
test('recorded runtime results must match the revision, import and export, with consistent outcomes',async()=>{
  const source=model(),sha256=createHash('sha256').update(Buffer.from(source)).digest('hex');
  const run={hz:120,optimizer:false,prune:false,jointMM:.001,propMM:.001,angle:.01,misses:0,samples:100};
  const current={meanUS:80,p95US:100,peakMM:0,failed:0,visibilityDifferences:0,cueDifferences:0,interruptedFailures:0};
  const runtime={revision:'abc',importHz:120,optimizer:false,prune:false,hz:60,frames:300,trials:8,cases:15,toleranceMM:5,current,
    glb:{...current,meanUS:35,peakMM:70,failed:3},interruptions:4,hybrid:{...current,meanUS:45},decision:'retain',comment:'ignore this string'};
  const measure=(changes={},revision='abc')=>mod.exports.importChecks(source,{sha256,engine:'Godot',runs:[run],runtime:{...runtime,...changes}},revision);
  const ok=await measure();
  assert.match(ok.summary,/3\/15 failed cases/);
  assert.match(ok.summary,/keeping the current implementation/);
  assert.doesNotMatch(ok.summary,/ignore this string|abc/);
  assert.equal((await measure({},'def')).runtime,undefined);
  assert.match((await measure({decision:'review-hybrid'})).summary,/reviewing the hybrid/);
  for(const invalid of [{decision:'review-glb'},{decision:'submit'},{optimizer:true},{frames:0},{trials:1.5},{glb:null},
    {draws:{poses:3,current:4,glb:'text'}},{interruptions:16},{glb:{...current,interruptedFailures:1}},
    {hybrid:{...current,cueDifferences:2}},{glb:{...current,failed:16}},{glb:{...current,peakMM:9}},{current:{...current,meanUS:Infinity}}]){
    const checked=await measure(invalid);
    assert.equal(checked.summary,undefined);
    assert.equal(checked.best.hz,120);
  }
});
