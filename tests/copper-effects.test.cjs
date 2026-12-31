'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {effectEvidence}=require('../dist/api/copper-effects');
const {codeLines}=require('../dist/api/copper-evidence');
const script=(s)=>new Map([['actor.gd',codeLines(s)]]);
const geometry={bounds:{min:[-4,-4,-6],max:[4,4,6]},facePairs:[
  {node:'front vents',face:'-Z',x:[-2,2],y:0,z:-3},
  {node:'engines',face:'+Z',x:[-1.875,1.875],y:.25,z:2.9},
  {node:'lights',face:'+Z',x:[-.25,.25],y:0,z:3.5}
]};

test('paired procedural offsets, siblings and direct child updates retain their own scopes',()=>{
 const files=script(`func assemble():
  var body = load(path).instantiate()
  rig.add_child(body)
  for offset in [-2.0, +2.0]:
    var halo: MeshInstance3D = MeshInstance3D.new()
    halo.position = Vector3(offset, 0, 3)
    rig.add_child(halo)
    halo.scale = Vector3(.8,.5,1)
func another():
  for dx in [2,-2]:
    var fog := GPUParticles3D.new(); craft.add_child(fog);fog.position=Vector3(dx,0,2.5);fog.local_coords=false
`);
 files.set('drive.gd',codeLines(`func animate():
  for item in craft.get_children():
    if item is GPUParticles3D:
      item.emitting = rate >= 45 and phase == "flying"
    elif item is MeshInstance3D:item.scale.z=1+(rate/100)*1.5+(3 if charged else 0)
  item.emitting=false`));
 const result=effectEvidence(files,geometry);
 const [halo,fog]=result.placements;
 assert.equal(result.placements.length,2);
 assert.equal(halo.parent,'rig');
 assert.equal(halo.modelSibling,'body');
 assert.equal(halo.method,'assemble');
 assert.equal(halo.line,6);
 assert.deepEqual(halo.positions,[[-2,0,3],[2,0,3]]);
 assert.deepEqual(halo.scale,[.8,.5,1]);
 assert.deepEqual(halo.candidate,{node:'engines',face:'+Z',deltaX:[-.125,.125],deltaY:-.25,deltaZ:.1});
 assert.equal(fog.localCoords,false);
 assert.equal(fog.candidate.deltaZ,-.4);
 assert.equal(result.updates.length,2);
 assert.deepEqual(result.updates[0],{file:'drive.gd',line:4,parent:'craft',type:'GPUParticles3D',property:'emitting',
   expression:{all:[{field:'rate',op:'>=',value:45},{field:'phase',op:'==',value:'flying'}]}});
 assert.deepEqual(result.updates[1].expression,{sum:[1,{field:'rate',divide:100,multiply:1.5},{when:'charged',then:3,else:0}]});
 assert.match(result.limits,/candidate/i);
});

test('fixed placements without a matching face remain observations and never imply a model binding',()=>{
 const files=script(`func build():
  var haze = CPUParticles3D.new()
  root.add_child(haze)
  haze.position = Vector3(3,4,5)`);
 const result=effectEvidence(files,geometry);
 assert.deepEqual(result.placements[0].positions,[[3,4,5]]);
 assert.equal(result.placements[0].candidate,undefined);
 assert.equal(effectEvidence(files,undefined).placements[0].candidate,undefined);
});

test('comments, text, unrelated variables and computed vectors do not leak or imply placements',()=>{
 const files=script(`func build():
  # var wave = CPUParticles3D.new(); anchor.add_child(wave)
  var sample=";var wave=CPUParticles3D.new();anchor.add_child(wave);wave.position=Vector3(9,0,2);"
  for i in [1,3]:
    var smoke=CPUParticles3D.new()
    anchor.add_child(smoke)
  smoke.position=Vector3(i,0,2)
  var light=MeshInstance3D.new()
  mount.add_child(light)
  light.position=Vector3(my_func(),1,2)
  for n in mount.get_children():
    if n is MeshInstance3D:n.scale.z=access_token()
    elif n is CPUParticles3D:n.emitting=secret=='private'
func other():
  light.position=Vector3(0,0,0)`);
 assert.equal(effectEvidence(files,geometry),undefined);
});

test('operation and output caps prevent runaway evidence and oversized lines',()=>{
 const line='    var spark=GPUParticles3D.new(); mount.add_child(spark);spark.position=Vector3(0,.5,1)';
 const actions=Array.from({length:100},(_,i)=>'func build'+i+'():\n'+line).join('\n');
 const result=effectEvidence(script(actions),geometry);
 assert.ok(result.placements.length>0 && result.placements.length<=4);
 assert.equal(effectEvidence(script('func build():\n'+line+' '.repeat(100000)),geometry),undefined);
});
