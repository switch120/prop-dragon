'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {inspect2D}=require('../dist/api/copper-2d');
const scene=(s,resources)=>inspect2D('levels/beacon.tscn','[gd_scene format=3]\n'+s,resources);
const atlas=`[ext_resource type="Texture2D" path="res://sprite sheets/flare.png" id="img"]
[sub_resource type="AtlasTexture" id="frame1"]
atlas = ExtResource("img")
region = Rect2(0, 2, 24, 28)
[sub_resource type="AtlasTexture" id="frame2"]
atlas = ExtResource("img")
region = Rect2(24, 2, 24, 28)`;
const frames=`animations = [{
"frames": [{"texture": SubResource("frame1")}, {"texture": SubResource("frame2")}],
"loop": true,
"name": &"lit",
"speed": 8.5
}, {
"frames": [{"texture": ExtResource("img")}],
"name": "still", "loop": 0, "speed": 1
}]`;

test('2D scene links atlas frames in order, node paths, collision, signal and audio',()=>{
  const r=scene(`${atlas}
[ext_resource type="Script" path="res://scripts/on_touch.gd" id="logic"]
[ext_resource type="AudioStream" path="res://fx/tick.wav" id="tone"]
[sub_resource type="SpriteFrames" id="strip"]
${frames}
[sub_resource type="RectangleShape2D" id="box"]
size = Vector2(20, 10)
[node name="Receiver" type="Area2D"]
collision_layer = 4
collision_mask = 0 ; explicitly off
script = ExtResource("logic")
[node name="Body" type="CollisionShape2D" parent="."]
shape = SubResource("box")
[node name="Light" type="AnimatedSprite2D" parent="Body"]
sprite_frames = SubResource("strip")
autoplay = "lit"
animation = &"still"
[node name="Tone" type="AudioStreamPlayer2D" parent="."]
stream = ExtResource("tone")
bus = &"Chimes"
[connection signal="area_entered" from="." to="." method="_entered"]`);
  assert.equal(r.root,'Receiver');
  assert.deepEqual(r.scripts,['scripts/on_touch.gd']);
  assert.equal(r.collisions[0].layer,4);
  assert.equal(r.collisions[0].mask,0);
  assert.deepEqual(r.collisions[1].size,[20,10]);
  assert.equal(r.sprites[0].node,'Body/Light');
  assert.equal(r.sprites[0].autoplay,'lit');
  assert.equal(r.sprites[0].animation,'still');
  assert.deepEqual(r.sprites[0].animations[0],{clip:'lit',frames:2,speed:8.5,loop:true,
    sheets:['sprite sheets/flare.png'],regions:[[0,2,24,28],[24,2,24,28]]});
  assert.equal(r.sprites[0].animations[1].loop,0);
  assert.equal(r.connections[0].method,'_entered');
  assert.deepEqual(r.sounds,[{node:'Tone',stream:'fx/tick.wav',bus:'Chimes'}]);
  assert.equal(r.truncated,false);
});

test('external SpriteFrames uses its own IDs and only the explicitly supplied resource',()=>{
  const file='fx/sun.tres';
  const resource=`[gd_resource type="SpriteFrames" format=3]
${atlas}
[resource]
${frames}`;
  const src=`[ext_resource type="SpriteFrames" path="res://fx/sun.tres" id="fx"]
[ext_resource type="Texture2D" path="res://unrelated.png" id="img"]
[node name="Sun" type="AnimatedSprite2D"]
sprite_frames = ExtResource("fx")`;
  const result=scene(src,new Map([[file,resource],['other.tres','unexpected']]));
  assert.equal(result.sprites[0].framesFile,file);
  assert.deepEqual(result.sprites[0].animations[0].sheets,['sprite sheets/flare.png']);
  assert.doesNotMatch(JSON.stringify(result),/unexpected|unrelated/);
  const missing=scene(src);
  assert.equal(missing.truncated,true);
  assert.equal(missing.sprites[0].animations,undefined);
});

test('only player-bound track keys are returned, and arbitrary method arguments never appear',()=>{
  const track=(id,type,target,time,val)=>`tracks/${id}/type = "${type}"
tracks/${id}/enabled = ${id!==2}
tracks/${id}/path = NodePath("${target}")
tracks/${id}/keys = {
"times": PackedFloat32Array(${time}),
"values": [${val}]
}`;
  const output=scene(`[sub_resource type="Animation" id="unbound"]
${track(0,'value','Secret:visible','0','true')}
[sub_resource type="Animation" id="fade"]
${track(0,'value','Face:visible','0, 0.2','true, false')}
${track(1,'value','Hit:disabled','0.5','true')}
${track(2,'value','Alarm:playing','0.25','true')}
${track(3,'method','.','1.25','{"method": &"queue_free", "args": ["private"]}')}
${track(4,'method','.','0.2','{"method": &"sensitive", "args": []}')}
${track(5,'value','Label:text','0','"raw text"')}
[sub_resource type="AnimationLibrary" id="pack"]
_data = {&"fade_out": SubResource("fade")}
[node name="Orb" type="Node2D"]
[node name="Timeline" type="AnimationPlayer" parent="."]
libraries = {&"effects": SubResource("pack")}`);
  assert.equal(output.timelines.length,1);
  const t=output.timelines[0];
  assert.equal(t.clip,'effects/fade_out');
  assert.deepEqual(t.tracks.map(x=>x.keys),[
    [{seconds:0,value:true},{seconds:.2,value:false}],[{seconds:.5,value:true}],
    [{seconds:.25,value:true}],[{seconds:1.25,method:'queue_free'}]]);
  assert.equal(t.tracks[2].enabled,false);
  assert.doesNotMatch(JSON.stringify(output),/Secret|private|sensitive|raw text/);
});

test('Sprite2D uses a local sheet and never exposes an escaped or hidden path',()=>{
  const read=path=>scene(`[ext_resource type="Texture2D" path="${path}" id="art"]
[node name="Relic" type="Sprite2D"]
texture = ExtResource("art")
region_enabled = true
region_rect = Rect2(2, 4, 8, 16)
hframes = 3
visible = false`);
  const sprite=read('res://objects/chest.webp').sprites[0];
  assert.equal(sprite.texture.path,'objects/chest.webp');
  assert.deepEqual(sprite.regionRect,[2,4,8,16]);
  assert.equal(sprite.visible,false);
  for(const path of ['res://../sensitive.png','res://.state/file.png','res:///outside.png','/outside.png','user://file.png','res://file.cfg'])
    assert.equal(read(path).sprites[0].texture,undefined);
});

test('quoted examples, comments and unrelated 3D scenes cannot create 2D evidence',()=>{
  assert.equal(scene(`[node name="Root" type="Node3D"]
; [node name="Fake" type="Sprite2D"]
text = "example
[node name=\\"Fake\\" type=\\"Sprite2D\\"]
end"`),undefined);
  assert.equal(inspect2D('../scene.tscn','[node name="N" type="Node2D"]'),undefined);
  assert.equal(scene('x'.repeat(2*1024**2)),undefined);
  const many=scene('[node name="Start" type="Node2D"]\n'+Array.from({length:450},(_,i)=>
    '[node name="Copy_'+i+'" type="Sprite2D" parent="."]\n').join(''));
  assert.ok(many.truncated);
  assert.equal(many.sprites.length,10);
  assert.ok(Buffer.byteLength(JSON.stringify(many))<9*1024);
});
