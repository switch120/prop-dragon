'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join,dirname}=require('node:path');
const {tmpdir}=require('node:os');
const {glb,fitted}=require('../../infra/starter/model.cjs');
const {validate,inspect,plan,apply,status,undo}=require('../creation-placement.cjs');
const data=glb(fitted('lantern','{"height":1,"body":"fff000","trim":"222222","accent":"666666"}'));
const options={name:'Field radio',revision:4,bytes:data,mode:'files'};
const scene='scenes/shop.tscn',node='Pickup/Visual';
const place={...options,mode:'place',scene,node:'Pickup',position:[1,-2,3],rotation:[0,90,0],scale:2};
const replace={...options,mode:'replace',scene,node};
const text=`[gd_scene load_steps=4 format=3 uid="uid://store"]

[ext_resource type="Script" path="res://pickup.gd" id="1_code"]
[ext_resource type="PackedScene" path="res://old.glb" id="2_model"]

[sub_resource type="BoxMesh" id="Box_b"]

[node name="Store" type="Node3D"]

[node name="Pickup" type="Area3D" parent="."]
script = ExtResource("1_code")

[node name="Visual" parent="Pickup" instance=ExtResource("2_model")]
transform = Transform3D(1,0,0,0,1,0,0,0,1,5,4,3)

[node name="Trigger" type="CollisionShape3D" parent="Pickup"]

[node name="Other" parent="." instance=ExtResource("2_model")]

[node name="Box" type="MeshInstance3D" parent="."]
mesh = SubResource("Box_b")

[connection signal="body_entered" from="Pickup" to="." method="award_once"]
`;
function fixture(t){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'pd-create-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=join(base,'Game'),store=join(base,'private','imports');
  const path=p=>join(root,p);
  const put=(p,bytes)=>{fs.mkdirSync(dirname(path(p)),{recursive:true});fs.writeFileSync(path(p),bytes);};
  const read=p=>fs.readFileSync(path(p),'utf8');
  put('project.godot','[application]\nconfig/name="Shop"');
  put('pickup.gd','extends Area3D\n');
  put('old.glb',data);
  put(scene,text);
  const install=async o=>apply(root,store,o,(await plan(root,o)).digest);
  return {base,root,store,path,put,read,install};
}
function changed(change){
  const n=data.readUInt32LE(12);
  const doc=JSON.parse(data.toString('utf8',20,20+n));
  change(doc);
  const content=Buffer.from(JSON.stringify(doc));
  const json=Buffer.alloc(Math.ceil(content.length/4)*4,32);content.copy(json);
  const result=Buffer.concat([data.subarray(0,20),json,data.subarray(20+n)]);
  result.writeUInt32LE(result.length,8);
  result.writeUInt32LE(json.length,12);
  return result;
}

test('Copper output passes structural checks, side-loaded and malformed GLBs do not',()=>{
  assert.equal(validate(new Uint8Array(data)),true);
  for(const broken of [
    Buffer.alloc(0),Buffer.alloc(128),data.subarray(0,data.length-4),
    changed(doc=>doc.buffers[0].uri='../private.bin'),
    changed(doc=>doc.nodes[0].children=[0]),
    changed(doc=>doc.scenes[0].nodes=[-1]),
    changed(doc=>doc.images=[{uri:'https://example.com/skin.png'}]),
    changed(doc=>doc.extensions={unknown:{uri:'file:///external.png'}}),
    changed(doc=>doc.bufferViews[0].byteOffset=1e12),
    changed(doc=>doc.accessors[0].count=1e12),
    changed(doc=>doc.meshes[0].primitives[0].attributes.POSITION=1e12)
  ])assert.throws(()=>validate(broken),/GLB/);
});
test('inspection finds local Godot targets and skips nested, ignored, linked and scripted replacements',async t=>{
  const {root,path,put}=fixture(t);
  put('nested/project.godot','[application]');
  put('nested/elsewhere.tscn',text);
  put('hidden/.gdignore','');
  put('hidden/unavailable.tscn',text);
  put('build/backup.tscn',text);
  fs.symlinkSync(path(scene),path('linked.tscn'));
  const {scenes}=await inspect(root);
  assert.deepEqual(scenes.map(s=>s.path),[scene]);
  const find=p=>scenes[0].nodes.find(n=>n.path===p);
  assert.equal(find('.').place,true);assert.equal(find('.').replace,false);
  assert.equal(find('Pickup').scripted,true);assert.equal(find('Pickup').replace,false);
  assert.equal(find(node).replace,true);assert.equal(find('Box').replace,true);
  assert.equal(find('Pickup/Trigger'),undefined);
  for(const candidate of ['nested/elsewhere.tscn','hidden/unavailable.tscn','build/backup.tscn','linked.tscn','../g.tscn','/outside.tscn'])
    await assert.rejects(plan(root,{...place,scene:candidate}));
  for(const candidate of ['.','Pickup','Pickup/Trigger','Pickup/RuntimeThing'])
    await assert.rejects(plan(root,{...replace,node:candidate}));
  for(const extra of ['script = ExtResource("1_code")','material_override = null','[node name="Child" type="Node3D" parent="Pickup/Visual"]']){
    put(scene,text.replace('\n\n[node name="Trigger"','\n'+extra+'\n\n[node name="Trigger"'));
    await assert.rejects(plan(root,replace));
  }
});
test('file-only plan is inert, never overwrites existing names and survives app restart for undo',async t=>{
  const {path,root,store,read,put,install}=fixture(t);
  assert.equal(await status(store),null);
  const review=await plan(root,options);
  assert.equal(review.files.length,1);assert.equal(review.files[0].before,null);
  assert.equal(review.model,'prop_dragon/field_radio.glb');
  assert.equal(fs.existsSync(dirname(path(review.model))),false);
  assert.equal(fs.existsSync(store),false);
  put(review.model,'original');
  await assert.rejects(apply(root,store,options,review.digest),/changed/);
  const one=await install(options),two=await install(options);
  assert.notEqual(one.model,two.model);
  assert.equal(read(scene),text);assert.equal(read(review.model),'original');
  assert.deepEqual(fs.readFileSync(path(one.model)),data);
  assert.equal((await status(store)).id,two.id);
  await assert.rejects(undo(root,store,one.id));
  await undo(root,store,two.id);
  assert.equal((await status(store)).id,one.id);
  assert.equal(fs.existsSync(path(two.model)),false);
  await undo(root,store,one.id);
  assert.equal(await status(store),null);assert.equal(read(review.model),'original');
});
test('place under an existing Node3D uses YXZ transform and does not alter behavior',async t=>{
  const {path,root,store,read,put}=fixture(t);
  put(scene,text.replaceAll('\n','\r\n'));
  const review=await plan(root,place);
  assert.equal(review.files.length,2);
  assert.match(review.files[1].diff,/Transform3D\(0, 0, 2, 0, 2, 0, -2, 0, 0, 1, -2, 3\)/);
  const applied=await apply(root,store,place,review.digest);
  const after=read(scene);
  assert.match(after,/load_steps=5/);
  assert.match(after,/name="PD_field_radio" parent="Pickup" instance=ExtResource/);
  assert(after.includes('res://'+review.model));assert(after.includes('method="award_once"'));
  assert.equal(after.replaceAll('\r\n','').includes('\n'),false);
  assert.equal(read('pickup.gd'),'extends Area3D\n');
  await undo(root,store,applied.id);
  assert.equal(read(scene),text.replaceAll('\n','\r\n'));
  assert.equal(fs.existsSync(path(applied.model)),false);
});
test('replace a specific GLB instance or mesh without affecting the other instances or transforms',async t=>{
  const {root,store,read,install}=fixture(t);
  const first=await install(replace);
  const after=read(scene);
  assert.match(after,/name="Visual" parent="Pickup" instance=ExtResource\("pd_/);
  assert.match(after,/name="Other" parent="." instance=ExtResource\("2_model"\)/);
  assert(after.includes('transform = Transform3D(1,0,0,0,1,0,0,0,1,5,4,3)'));
  assert(after.includes('method="award_once"'));
  const second=await install({...replace,node:'Box'});
  assert.match(read(scene),/name="Box" type="MeshInstance3D" parent="."\]\nmesh = null/);
  assert.match(read(scene),/parent="Box" instance=ExtResource/);
  await undo(root,store,second.id);assert.equal(read(scene),after);
  await undo(root,store,first.id);assert.equal(read(scene),text);
});
test('review digest binds the revision, source, target, transform, scene, and project',async t=>{
  const {root,store,put,path}=fixture(t);
  const {digest,model}=await plan(root,place);
  for(const delta of [{revision:5},{name:'new title'},{position:[1,2,3]},
      {bytes:changed(d=>d.asset.generator='New')},{node:'.'},{scale:1},{scale:NaN},{scale:0},{position:[0,0,100001]},
      {rotation:[0,0,-361]},{rotation:[0,0,'0']},{mode:'run-script'}])
    await assert.rejects(apply(root,store,{...place,...delta},digest));
  put(scene,text+'; revised\n');
  await assert.rejects(apply(root,store,place,digest));
  put(scene,text);put('project.godot','[application]\nconfig/name="Other"');
  await assert.rejects(apply(root,store,place,digest));
  assert.equal(fs.existsSync(path(model)),false);assert.equal(await status(store),null);
});
test('links, traversals and replacement of private storage are refused',async t=>{
  const {root,store,base,path}=fixture(t);
  const outside=join(base,'elsewhere');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside,path('prop_dragon'));
  await assert.rejects(plan(root,place));
  fs.unlinkSync(path('prop_dragon'));
  fs.linkSync(path(scene),join(outside,'duplicate'));
  await assert.rejects(plan(root,place));
  const {digest}=await plan(root,options);
  fs.symlinkSync(outside,dirname(store));
  await assert.rejects(apply(root,store,options,digest));
  await assert.rejects(apply(root,path('private'),options,digest));
  assert.deepEqual(fs.readdirSync(outside),['duplicate']);
  const hostile=await plan(root,{...options,name:'../../outside";[node]'});
  assert.match(hostile.model,/^prop_dragon\/[a-z0-9_]+\.glb$/);
});
test('undo refuses edits, new references by file or UID, and inactive sessions before restoring either file',async t=>{
  const {root,store,read,put,install,path}=fixture(t);
  const result=await install(place),after=read(scene);
  const undoLast=()=>undo(root,store,result.id);
  put(scene,after+';new\n');await assert.rejects(undoLast(),/scene changed/);
  put(scene,after);put(result.model,'new');await assert.rejects(undoLast(),/model changed/);
  put(result.model,data);put('collect.gd','preload("res://'+result.model+'")');
  await assert.rejects(undoLast(),/refers/);
  put(result.model+'.import','[remap]\nuid="uid://pd123"\n');
  put('collect.gd','preload("uid://pd123")');await assert.rejects(undoLast(),/refers/);
  put('collect.gd','# cleared');await assert.rejects(undo(root,store,result.id,()=>false));
  assert.equal(read(scene),after);assert.equal(fs.existsSync(path(result.model)),true);
  await undoLast();assert.equal(read(scene),text);
  assert.equal(fs.existsSync(path(result.model)),false);
  assert.equal(fs.existsSync(path(result.model+'.import')),true);
});

// Optional engine check. Import a disposable fixture inside Linux only and
// prove a visual replacement leaves the existing pickup signal connected.
if(process.env.PD_CREATION_TEST_GODOT_IMAGE)test('Godot loads placed and replaced scenes and still signals the original pickup',async t=>{
  const {spawnSync}=require('node:child_process');
  const {root,put,install}=fixture(t);
  put('shop.gd','extends Node3D\nvar awards := 0\nfunc award_once(_body):\n\tawards += 1\n');
  put(scene,text.replace('load_steps=4','load_steps=5')
    .replace('[sub_resource','[ext_resource type="Script" path="res://shop.gd" id="3_shop"]\n\n[sub_resource')
    .replace('[node name="Store" type="Node3D"]','[node name="Store" type="Node3D"]\nscript = ExtResource("3_shop")'));
  await install(place);await install(replace);await install({...replace,node:'Box'});
  put('check.gd',`extends SceneTree
func _initialize():
    var s = load("res://scenes/shop.tscn").instantiate()
    var a = s.get_node("Pickup/PD_field_radio")
    var b = s.get_node("Pickup/Visual")
    var c = s.get_node("Box/PD_field_radio_3")
    s.get_node("Pickup").body_entered.emit(s)
    var good = a.position.is_equal_approx(Vector3(1,-2,3))
    good = good and a.basis.is_equal_approx(Basis(Vector3.UP, PI/2.0).scaled(Vector3.ONE*2))
    # A positive quarter-turn about Y must carry local +X toward global -Z.
    good = good and (a.basis * Vector3.RIGHT).is_equal_approx(Vector3(0,0,-2))
    good = good and b.position.is_equal_approx(Vector3(5,4,3))
    good = good and b.scene_file_path == "res://prop_dragon/field_radio_2.glb"
    good = good and s.get_node("Other").scene_file_path == "res://old.glb"
    good = good and c.scene_file_path == "res://prop_dragon/field_radio_3.glb"
    good = good and s.get_node("Box").mesh == null and s.awards == 1
    print(a.position, a.basis, b.scene_file_path, b.position, c.scene_file_path, s.get_node("Other").scene_file_path, s.get_node("Box").mesh, s.awards)
    s.free()
    if good:
        print("PLACEMENT VERIFIED")
    quit(0 if good else 1)
`);
  const run=spawnSync('docker',['run','--rm','--pull','never','--network','none','--read-only',
    '--tmpfs','/tmp:size=256m','--mount','type=bind,src='+root+',dst=/fixture,readonly',
    '--entrypoint','/bin/sh',process.env.PD_CREATION_TEST_GODOT_IMAGE,'-ec',
    'cp -R /fixture /tmp/game; export HOME=/tmp; cd /tmp/game; godot --headless --editor --import --quit >/tmp/import.log 2>&1 || { tail -25 /tmp/import.log; exit 1; }; grep -E "ERROR:" /tmp/import.log || true; godot --headless --script check.gd 2>&1'],
    {encoding:'utf8',timeout:60000});
  const result=run.stdout+run.stderr;assert.equal(run.status,0,result);
  assert.doesNotMatch(result,/SCRIPT ERROR:|ERROR:/);
  assert.match(result,/PLACEMENT VERIFIED/);
});

test('existing binary resources are safe but changes since import block blind removal',async t=>{
  const {root,path,store,put,install}=fixture(t);
  put('art/old.res','A binary resource');put('props/other.tscn','[ext_resource path="res://props/field_radio.glb"]');
  const first=await install(options);
  await undo(root,store,first.id);
  const review=await plan(root,options);
  await assert.rejects(apply(root,store,options,review.digest,async()=>false),/session/);
  assert.equal(fs.existsSync(path(first.model)),false);
  const next=await install(options);
  put('art/new.res','A new reference');
  await assert.rejects(undo(root,store,next.id),/Binary game/);
  assert.equal(fs.existsSync(path(next.model)),true);
});

test('recover interruption between the new GLB and the scene edit without removing a later copy',async t=>{
  const {root,store,path,read,install}=fixture(t);
  const rename=fs.renameSync;
  const hook=t.mock.method(fs,'renameSync',(from,to)=>{
    if(to===path(scene))throw Error('Fixture interruption');
    return rename(from,to);
  });
  await assert.rejects(install(place),/Import interrupted/);
  hook.mock.restore();
  const interrupted=await status(store);
  assert.equal(read(scene),text);
  assert.deepEqual(fs.readFileSync(path(interrupted.model)),data);
  await undo(root,store,interrupted.id);
  assert.equal(fs.existsSync(path(interrupted.model)),false);
  const second=await install(place);
  const file=path(second.model);
  fs.copyFileSync(file,file+'.copy');
  fs.renameSync(file+'.copy',file);
  await assert.rejects(undo(root,store,second.id),/model changed/);
  assert.deepEqual(fs.readFileSync(file),data);
  assert(read(scene).includes(second.model));
});
