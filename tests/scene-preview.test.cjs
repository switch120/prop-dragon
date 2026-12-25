const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {scan,readSceneSource}=require('../dist/api/scan');
const {assetFile}=require('../dist/api/media');
const {scriptLayout,sceneLayout,matrixValues}=require('../dist/api/scene-layout');
const {buildFrame,serveScene}=require('../dist/api/scene-preview');

const scene=[
  '[gd_scene format=3]',
  '[sub_resource type="StandardMaterial3D" id="mat"]',
  'albedo_color = Color(0.2, 0.6, 0.7, 1)',
  '[sub_resource type="BoxMesh" id="box"]',
  'size = Vector3(8, 1, 4)',
  'material = SubResource("mat")',
  '[node name="World" type="Node3D"]',
  'position = Vector3(1, 2, 3)',
  '[node name="Child" type="Node3D" parent="."]',
  'transform = Transform3D(2, 0, 0, 0, 2, 0, 0, 0, 2, 3, 4, 5)',
  '[node name="Visible" type="MeshInstance3D" parent="Child"]',
  'position = Vector3(2, 2, 1)',
  'mesh = SubResource("box")',
  '[node name="Disabled" type="Node3D" parent="."]',
  'visible = false',
  '[node name="Hidden" type="MeshInstance3D" parent="Disabled"]',
  'mesh = SubResource("box")'
].join('\n');

test('scene extraction preserves parent transforms and dimensions, suppressing hidden subtrees',()=>{
  const {items,outline}=sceneLayout(scene);
  assert.equal(items.length,1);
  assert.deepEqual(outline[2],{name:'Visible',type:'MeshInstance3D',depth:2});
  assert.deepEqual(items[0].shape,{kind:'BoxMesh',size:[8,1,4],color:[0.2,0.6,0.7]});
  assert.deepEqual(matrixValues(items[0].world),[2,0,0,0,2,0,0,0,2,8,10,10]);
});

test('script studies use literal primitive data and never send names, code or evaluated expressions to Godot',async()=>{
  const text=[
    '@tool','extends Node3D','# var secret = PlaneMesh.new()',
    'var message = """','var reference = CylinderMesh.new()','"""',
    'var cube: BoxMesh = BoxMesh.new()','cube.size = Vector3(0.4, 2, 7)',
    'var ball := SphereMesh.new()','ball.radius = calculate_radius()',
    'pillar.mesh = CylinderMesh.new()','pillar.mesh.height = 4',
    'OS.execute("secret", [])','var unused = SurfaceTool.new()'
  ].join('\n');
  const item={kind:'procedural'};
  const study=scriptLayout(text);
  assert.deepEqual(study.outline.map(row=>row.name),['cube','ball','pillar.mesh']);
  const {shapes,buffers}=await buildFrame('',[],item,text,new AbortController().signal);
  assert.deepEqual(shapes.map(({transform,...s})=>s),[{kind:'BoxMesh',size:[0.4,2,7]},{kind:'SphereMesh'},{kind:'CylinderMesh',height:4}]);
  assert.deepEqual(buffers,[]);
  assert.doesNotMatch(JSON.stringify(shapes),/secret|calculate_radius|cube|ball/);
});

async function project(t,files){
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pd-scene-test-')));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  for(const [name,data] of Object.entries({'project.godot':'config_version=5',...files}))
    await fs.writeFile(join(root,name),data);
  const {assets}=await scan(root);
  return {root,assets,item:name=>assets.find(a=>a.path===name)};
}

test('only exact scanned sources are inspectable and the media endpoint remains closed to .gd and .tscn',async t=>{
  const code='var part = BoxMesh.new()';
  const {root,item}=await project(t,{'start.tscn':scene,'builder.gd':code,'private-key.gd':code});
  for(const path of ['start.tscn','builder.gd']){
    const f=item(path);
    assert.equal(await readSceneSource(root,f),path.endsWith('.gd')?code:scene);
    await assert.rejects(assetFile(root,path));
    assert.equal(await readSceneSource(root,{...f,kind:'model'}),undefined);
    assert.equal(await readSceneSource(root,{...f,version:'stale'}),undefined);
  }
  assert.equal(item('private-key.gd'),undefined);
  await fs.writeFile(join(root,'builder.gd'),code+' # changed');
  assert.equal(await readSceneSource(root,item('builder.gd')),undefined);
  await fs.unlink(join(root,'builder.gd'));
  await fs.symlink(join(root,'private-key.gd'),join(root,'builder.gd'));
  assert.equal(await readSceneSource(root,item('builder.gd')),undefined);
});

test('nested scenes resolve only catalogued links and ignore external and unlisted resources',async t=>{
  const world=[
    '[gd_scene format=3]',
    '[ext_resource type="PackedScene" path="res://part.tscn" id="1"]',
    '[ext_resource type="PackedScene" path="res://../external.tscn" id="2"]',
    '[ext_resource type="PackedScene" path="res://private-key.tscn" id="3"]',
    '[ext_resource type="PackedScene" path="res://main.tscn" id="4"]',
    '[node name="Top" type="Node3D"]','position = Vector3(10, 0, 0)',
    ...['1','2','3','4'].map(id=>'[node name="N'+id+'" parent="." instance=ExtResource("'+id+'")]')
  ].join('\n');
  const {root,item,assets}=await project(t,{'main.tscn':world,'part.tscn':scene,'private-key.tscn':scene});
  const {shapes}=await buildFrame(root,assets,item('main.tscn'),world,new AbortController().signal);
  assert.equal(shapes.length,1);
  assert.deepEqual(shapes[0].transform.slice(-3),[18,10,10]);
});

test('scene requests require the scoped header, correct kind, version and project revision',async()=>{
  const doc={id:'local',revision:'latest'},item={id:'example',kind:'scene',version:'v2'};
  const req={method:'GET',headers:{'x-studio-preview':'local'},query:{v:'v2',r:'latest'}};
  for(const patch of [{method:'HEAD'},{headers:{}},{query:{v:'v1',r:'latest'}},{query:{v:'v2',r:'old'}}]){
    await assert.rejects(serveScene({},doc,item,'inspect',{...req,...patch},{}),e=>e.getStatus()===404);
  }
  await assert.rejects(serveScene({},doc,{...item,kind:'sound'},'frame',req,{}),e=>e.getStatus()===404);
});
