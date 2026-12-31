'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {traceControllers,controllerIndex}=require('../dist/api/copper-links');
const ext=(id,path)=>'[ext_resource type="'+(path.endsWith('.gd')?'Script':'PackedScene')+'" path="res://'+path+'" id="'+id+'"]';
const root='[node name="Root" type="Node3D"]';
const model='[node name="Body" parent="." instance=ExtResource("a")]';
const control='script = ExtResource("c")';
const scene=(...rows)=>rows.join('\n');
const trace=(files,targets=['art/hull.glb'])=>traceControllers(new Map(Object.entries(files)),targets);

test('downstream scene leads require a reference and an attached script',()=>{
 const files=new Map(Object.entries({
  'gun.gd':scene('const ROUND = preload("res://bullet.tscn")','# var fake = load("res://comment.tscn")'),
  'gun.tscn':scene(ext('z','unused.tscn'),root,'round_path = "res://missile.tscn"','; decoy = "res://comment.tscn"'),
  'bullet.tscn':scene(ext('c','bullet.gd'),ext('u','unused.gd'),root,control),
  'missile.tscn':scene(ext('c','missile.gd'),root,control),
  'comment.tscn':scene(ext('c','comment.gd'),root,control),
  'unused.tscn':scene(ext('c','unused.gd'),root,control),
  'bullet.gd':'extends Node','missile.gd':'extends Node','comment.gd':'extends Node','unused.gd':'extends Node'
 }));
 const index=controllerIndex(files);
 assert.deepEqual(index.downstream(['gun.gd']),new Map([['bullet.gd','bullet.tscn']]));
 assert.deepEqual(index.downstream(['gun.tscn']),new Map([['missile.gd','missile.tscn']]));
});

test('reuses an index across aliases, nested instance owners, node pointers and connected siblings',()=>{
 const index=controllerIndex(new Map(Object.entries({
   'parts/hull.tscn':scene(ext('a','art/alias.glb'),'[node name="Hull" instance=ExtResource("a")]'),
   'vehicle.tscn':scene(ext('a','parts/hull.tscn'),ext('c','vehicle.gd'),root,control,model),
   'stage.tscn':scene(ext('a','vehicle.tscn'),ext('c','counter.gd'),ext('d','camera.gd'),ext('e','other.gd'),
     root,model,'[node name="Counter" parent="."]',control,
     '[node name="Camera" parent="."]','script = ExtResource("d")','follow = NodePath("../Body")',
     '[node name="Other" parent="."]','script = ExtResource("e")',
     '[connection signal="landed" from="Body" to="Counter" method="_on_landed"]'),
   'vehicle.gd':'extends Node3D','camera.gd':'extends Node3D','counter.gd':'extends Label','other.gd':'extends Node'
 })));
 assert.deepEqual(index(['art/hull.glb']),[]);
 const result=index(['art/hull.glb','art/alias.glb']);
 assert.deepEqual(result.map(x=>x.file),['vehicle.gd','camera.gd','counter.gd']);
 assert.deepEqual(result[0],{file:'vehicle.gd',via:['art/alias.glb','parts/hull.tscn','vehicle.tscn'],
   kind:'ancestor',weak:true,line:4,at:'vehicle.tscn'});
 assert.equal(result[1].kind,'nodePath');
 assert.equal(result[2].kind,'connection');
 assert.equal(result[2].line,14);
});

test('traces an assigned resource to its typed array consumer without sweeping in unrelated scripts',()=>{
 const result=trace({
  'kit.tres':scene(ext('a','art/hull.glb'),ext('c','kit.gd'),'[resource]',control,'shape = ExtResource("a")'),
  'game.tscn':scene(ext('r','kit.tres'),ext('c','loadout.gd'),ext('t','kit.gd'),root,
   '[node name="Loadout" parent="."]',control,'kits = Array[ExtResource("t")]([ExtResource("r")])'),
  'kit.gd':'extends Resource','loadout.gd':'extends Node',
  'unused.tscn':scene(ext('a','art/hull.glb'),ext('c','unused.gd'),root,control,
    'tooltip_text = \'ExtResource("a")\''),
  'unused.gd':'extends Node'
 });
 assert.deepEqual(result.map(x=>x.file),['kit.gd','loadout.gd']);
 assert.deepEqual(result[1].via,['art/hull.glb','kit.tres','game.tscn']);
});

test('named calls require a real matching method and retain the inferred status of an autoload',()=>{
 const found=trace({
   'autoload/part_db.gd':scene('const PATH = "res://art/hull.glb"','func get_part(): pass'),
   'controller.gd':'func show_item():\n  var p = PartDB.get_part()',
   'noise.gd':scene('# PartDB.get_part()','var label = "PartDB.get_part()"','PartDB.not_a_method()',
     "var example = 'load(\"res://art/hull.glb\")'",'"""','PartDB.get_part()','"""'),
   'factory.gd':scene('class_name Factory','static func build():','  return preload("res://art/hull.glb")'),
   'shop.gd':'var item = Factory.build()',
   'startup.gd':'const helper = preload("res://factory.gd")',
 });
 assert.deepEqual(found.map(x=>x.file).sort(),['autoload/part_db.gd','controller.gd','factory.gd','shop.gd','startup.gd']);
 const inferred=found.find(x=>x.file==='controller.gd');
 assert.equal(inferred.kind,'autoloadCall');
 assert.ok(inferred.weak);
 assert.equal(inferred.line,2);
 assert.equal(found.find(x=>x.file==='shop.gd').kind,'classCall');
 assert.deepEqual(found.find(x=>x.file==='startup.gd').via,['art/hull.glb','factory.gd']);
});

test('scene targets link root script, matching unique sibling and explicit scene loader',()=>{
 const result=trace({
  'parts/ticket.tscn':scene(ext('c','ticket.gd'),'[node name="Ticket" type="Area2D"]',control),
  'ticket.gd':'@onready var score = %Score',
  'arena.tscn':scene(ext('c','counter.gd'),ext('a','parts/ticket.tscn'),root,
    '[node name="Score" parent="."]','unique_name_in_owner = true',control,model),
  'counter.gd':'extends Node',
  'scripts/summon.gd':'var t = preload("../parts/ticket.tscn")'
 },['parts/ticket.tscn']);
 assert.deepEqual(result.map(x=>x.file),['ticket.gd','scripts/summon.gd','counter.gd']);
 assert.equal(result[2].kind,'uniqueName');
});

test('skips ambiguous parents, conflicting class names, missing scripts and unsafe paths',()=>{
 const result=trace({
   'stage.tscn':scene(ext('a','art/hull.glb'),ext('b','art/wall.glb'),ext('c','level.gd'),
     root,control,model,'[node name="Other" parent="." instance=ExtResource("b")]'),
   'missing.tscn':scene(ext('a','art/hull.glb'),ext('c','missing.gd'),root,control,model),
   'level.gd':'extends Node3D',
   'test.gd':'var part = Part.load_item()',
   'duplicate.gd':'class_name Part',
   'owner.gd':scene('class_name Part','static func load_item():','  return load("res://art/hull.glb")'),
   '../bad.gd':'var part = preload("res://art/hull.glb")',
   '/outside.gd':'var part = preload("res://art/hull.glb")',
   'binary.gd':'\0var part = preload("res://art/hull.glb")',
 });
 assert.deepEqual(result.map(x=>x.file),['owner.gd']);
});

test('caps fanout and stops recursive scenes without returning arbitrary text',()=>{
 const files={'nested.tscn':scene(ext('a','art/hull.glb'),ext('b','nested.tscn'),root,model,
  '[node name="Again" parent="." instance=ExtResource("b")]')};
 for(let i=0;i<25;i++)files['script'+i+'.gd']='var t = load("res://nested.tscn") # DO_NOT_LEAK';
 const links=trace(files);
 assert.equal(links.length,8);
 assert.ok(links.every(x=>x.via.length===2));
 assert.doesNotMatch(JSON.stringify(links),/DO_NOT_LEAK|res:\/\//);
});

test('a log message is not a controller and a root NodePath only implicates its named branch',()=>{
 const links=trace({
   'stage.tscn':scene(ext('a','art/hull.glb'),ext('c','root.gd'),ext('b','other.tscn'),root,control,
     'subject = NodePath("Body")',model,'[node name="Other" parent="." instance=ExtResource("b")]'),
   'root.gd':'extends Node3D',
   'debug.gd':'print("res://art/hull.glb")',
   'info.gd':'var entry = {"model": "res://art/hull.glb"}',
 });
 assert.deepEqual(links.map(x=>[x.file,x.kind,x.weak]),[['info.gd','literal',true],['root.gd','nodePath',true]]);
});

test('an explicit controller child path resolves an otherwise ambiguous ancestor without matching sibling prefixes',()=>{
 const files={'actor.tscn':scene(ext('a','art/hull.glb'),ext('c','root.gd'),ext('b','other.tscn'),root,control,model,
   '[node name="BodyExtra" parent="." instance=ExtResource("b")]'),
   'root.gd':'var other = $BodyExtra\n# $Body\nvar value = "$Body"'};
 assert.deepEqual(trace(files),[]);
 files['root.gd']+='\n@onready var target = $Body/Mount';
 const [link]=trace(files);
 assert.equal(link.kind,'nodePath');assert.equal(link.at,'root.gd');assert.equal(link.line,4);assert.ok(link.weak);
});

test('shared resources require real assignments or loads and retain consumer lines even without scripts',()=>{
 const map=new Map(Object.entries({
   'tower.tscn':scene(ext('x','fire.tres'),ext('z','idle.tres'),root,'effect = ExtResource("x")'),
   'missile.tscn':scene(ext('x','fire.tres'),root,'effect = ExtResource("x")'),
   'spawner.gd':'const flare = preload("res://fire.tres")',
   'unused.tscn':scene(ext('x','fire.tres'),root,'text = \'ExtResource("x")\''),
   'note.gd':'var example = "res://fire.tres"',
   'fire.tres':'[resource]','idle.tres':'[resource]'
 }));
 const index=controllerIndex(map);
 const expected=[{resource:'fire.tres',uses:[
  {file:'tower.tscn',line:4},{file:'missile.tscn',line:3},{file:'spawner.gd',line:1}]}];
 assert.deepEqual(index.shared(new Set(['tower.tscn'])),expected);
 assert.deepEqual(index.shared(new Set(['fire.tres'])),expected);
 for(const other of ['note.gd','unused.tscn','idle.tres'])assert.deepEqual(index.shared(new Set([other])),[]);
});

test('decimal resource IDs connect a legacy model wrapper to sibling scenes and a parent controller',()=>{
 const files=new Map(Object.entries({
  'parts/ride.tscn':scene('[gd_scene format=2]','[ext_resource path="res://art/hull.glb" type="PackedScene" id=1]','[node name="Vehicle" instance=ExtResource( 1 )]'),
  'shop.tscn':scene('[ext_resource path="res://parts/ride.tscn" type="PackedScene" id=11]',root,'[node name="Showcase" parent="." instance=ExtResource( 11 )]'),
  'race.tscn':scene('[ext_resource path="res://parts/ride.tscn" type="PackedScene" id=2]',
   '[ext_resource path="res://driver.gd" type="Script" id=3]',ext('x','other.tscn'),root,
   'script = ExtResource( 3 )','[node name="Vehicle" parent="." instance=ExtResource( 2 )]','[node name="Other" parent="." instance=ExtResource("x")]'),
  'driver.gd':'onready var visual = $Vehicle/AnimationPlayer'
 }));
 const index=controllerIndex(files);
 assert.deepEqual(index(['art/hull.glb']),[{file:'driver.gd',kind:'nodePath',line:1,at:'driver.gd',weak:true,via:['art/hull.glb','parts/ride.tscn','race.tscn']}]);
 assert.deepEqual(index.shared(new Set(['art/hull.glb'])),[
  {resource:'parts/ride.tscn',wraps:{asset:'art/hull.glb',line:3},uses:[{file:'shop.tscn',line:3},{file:'race.tscn',line:6}]}
 ]);
});

test('only one directly instanced wrapper level counts, excluding props, comments, children and ambiguous IDs',()=>{
 const make=text=>controllerIndex(new Map(Object.entries({
   'wrapped.tscn':text,
   'showcase.gd':'var item = preload("res://wrapped.tscn")',
   'garage.gd':'var item = load("res://wrapped.tscn")'
 })));
 const head='[ext_resource path="res://art/hull.glb" type="PackedScene" id=1]';
 const direct='[node name="Body" instance=ExtResource( 1 )]';
 for(const text of [
   scene(head,root,'display = ExtResource( 1 )'),
   scene(head,root,'[node name="Body" parent="." instance=ExtResource( 1 )]'),
   scene(head,root,'display = "ExtResource( 1 )"','; example = ExtResource( 1 )'),
   scene(head,ext('1','other.glb'),direct),
   scene(head.replace('id=1','id=1x'),direct),
   scene(head,direct.replace(' 1 ',' 1.5 ')),
   scene(head,root,'display = "unused"')
 ]){
   const index=make(text);
   assert.deepEqual(index.shared(new Set(['art/hull.glb'])),[],text);
 }
});

test('file constants resolve only unambiguous literal load sites with caller locations',()=>{
 const files=new Map(Object.entries({
  'garage.gd':scene('const SKIN_PATH := "res://art/hull.glb" # Appearance','func prepare():','    var model := load(SKIN_PATH) as PackedScene'),
  'stage.gd':scene("const SKIN_PATH: String = 'res://art/hull.glb'",'const MODEL = preload( SKIN_PATH )'),
  'menu.gd':'var p = preload("res://art/hull.glb")',
  'catalog.gd':'const SKIN_PATH = "res://art/hull.glb"'
 }));
 const index=controllerIndex(files);
 assert.deepEqual(index(['art/hull.glb']).map(m=>[m.file,m.kind,m.line]),[
  ['garage.gd','load',3],['stage.gd','load',2],['menu.gd','load',1],['catalog.gd','literal',1]
 ]);
 assert.deepEqual(index.shared(new Set(['art/hull.glb'])),[{resource:'art/hull.glb',uses:[
  {file:'garage.gd',line:3},{file:'stage.gd',line:2},{file:'menu.gd',line:1}
 ]}]);
});

test('shadowed, mutable, composed, aliased or incidental paths stay out of confirmed resource users',()=>{
 const c='const DISPLAY = "res://art/hull.glb"';
 for(const source of [
   scene(c,'func show(DISPLAY):','    return load(DISPLAY)'),
   scene(c,'func show():','    var DISPLAY = other','    return load(DISPLAY)'),
   scene(c,'func show():','    for DISPLAY in options:','        load(DISPLAY)'),
   scene(c,'const DISPLAY = "res://other.glb"','func show():','    load(DISPLAY)'),
   scene(c.replace('const','var'),'func show():','    load(DISPLAY)'),
   scene(c+' + suffix','func show():','    load(DISPLAY)'),
   scene(c,'func show():','    load(DISPLAY + suffix)'),
   scene(c,'func show():','    actor.load(DISPLAY)'),
   scene(c,'func load(source):','    return null','func show():','    load(DISPLAY)'),
   scene(c,'func show(load):','    load(DISPLAY)'),
   scene(c,'"""','load(DISPLAY)'),
   scene(c,'func show():','    load(other.DISPLAY)'),
   scene(c,'# load(DISPLAY)','var message = "load(DISPLAY)"','"""','load(DISPLAY)','"""')
 ]){
   const index=controllerIndex(new Map([['test.gd',source],['other.gd','var m = preload("res://art/hull.glb")']]));
   assert.deepEqual(index.shared(new Set(['art/hull.glb'])),[],source);
   assert.ok(index(['art/hull.glb']).every(m=>m.file==='other.gd'||m.weak),source);
 }
});
