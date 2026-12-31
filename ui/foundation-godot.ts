import type {Fits} from './game-pieces';
import {pngSize,spriteFiles} from './piece-fit';
import {zipSync} from 'three/examples/jsm/libs/fflate.module.js';
import firstScene from './first-scene.gd';
import {firstHorizon,plume} from './first-platform';
import {firstKit} from './first-kit';
import trailController from './trail.gd';
import {trailState} from './trail-route';
import {trailScene} from './trail-scene';
import {nightCue,bonusId} from './atlas-parts';
import {opening,expansion,openingHeading,type Expansion} from './foundation';
import {stageCue} from './stage-effects';
import {actionLegs,actionKit} from './action-plan';
import {overheadPlan,overheadBackdrop} from './overhead-plan';
import {platformPlan,platformBackdrop} from './platform-stage';
import actionCode from './action-stage.gd';
import platformCode from './platform-stage.gd';
import overheadCode from './overhead-stage.gd';
import voyageCode from './atlas-voyage.gd';
import {trailTexture} from './trail-world';
import {board} from './atlas';
import atlasCode from './atlas.gd';
import nightCode from './atlas-night.gd';
import {kitAssets,atlas,featured,sceneryPart,extent,wayfinding,instructions,catalog,keys,layout,modes,palettes,valid,type Recipe} from './foundation';
import {scenarioColors} from './scenario-world';
import {effects,terrain,png,backdrop} from './foundation-world';
import {starterFile,parts,landscape} from './foundation-art';

import {cues,cuePath,cueId,fingerprint,type PrivateModel} from './reuse';

import depthCode from './depth/game.gd';
import {depthPlan} from './depth/game';

export const stable='4.8';
const color=(hex:string)=>'Color('+hex.slice(1).match(/../g)!.map(c=>parseInt(c,16)/255).join(', ')+', 1)';
const text=(s:string)=>new TextEncoder().encode(s);
const controls={left:65,right:68,forward:87,back:83,turn_left:4194319,turn_right:4194321,action:32,interact:69,restart:82};
function settings(r:Recipe,name:string){
  // No arbitrary paths, sections or scripts can be introduced by a project title.
  const title=name.replace(/[^\p{L}\p{N} _.-]/gu,' ').trim().slice(0,80)||'Foundation';
  return `config_version=5

[application]
config/name="${title}"
config/description="${modes[r.mode][0]+' · '+instructions(r)}"
config/features=PackedStringArray("4.7", "GL Compatibility")
run/main_scene="res://Main.tscn"

[display]
window/size/viewport_width=960
window/size/viewport_height=540
window/stretch/mode="viewport"

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
${r.pixel?'scaling_3d/scale=0.333333\ntextures/default_filters/use_nearest_mipmap_filter=true\ntextures/canvas_textures/default_texture_filter=0':'anti_aliasing/quality/msaa_3d=1'}
environment/defaults/default_clear_color=${color(palettes[r.theme][1])}

[input]
${Object.entries(controls).map(([action,key])=>action+'={\n"deadzone": 0.5,\n"events": [Object(InputEventKey,"physical_keycode":'+key+')]\n}').join('\n')}`;
}
function scene(recipe:Recipe,act:Expansion|undefined,customPilot:boolean){
  const r=opening(recipe),heading=openingHeading(recipe);
  const flat=r.mode==='platform',dim=flat?'2D':'3D';
  const {land}=extent(r),guide=wayfinding(recipe,customPilot);
  const over=r.mode==='sim'||r.mode==='rpg';
  const {pads,decor}=layout(r);
  const [horizon,zenith]=scenarioColors(r);
  const ordered=r.scenario==='airmail'||r.scenario==='harbor';
  const markerMaterials=guide.marker?`
[sub_resource type="StandardMaterial3D" id="Halo"]
shading_mode = 0
albedo_color = Color(1, 0.96, 0.35, 1)
[sub_resource type="StandardMaterial3D" id="Outline"]
shading_mode = 0
cull_mode = 1
albedo_color = Color(0.01, 0.02, 0.05, 1)
[sub_resource type="SphereMesh" id="Beacon"]
material = SubResource("Halo")
radius = 0.177
height = 0.545
radial_segments = 4
rings = 1
[sub_resource type="TorusMesh" id="Rim"]
material = SubResource("Halo")
inner_radius = 0.93
outer_radius = 1.0
rings = 48
ring_segments = 6`:'';
  const marker=(i:number)=>guide.marker?`
[node name="Outline" type="MeshInstance3D" parent="Goal${i}"]
mesh = SubResource("Beacon")
material_override = SubResource("Outline")
position = Vector3(0, ${guide.beacon}, 0)
scale = Vector3(1.45, 1.45, 1.45)
cast_shadow = 0
[node name="Beacon" type="MeshInstance3D" parent="Goal${i}"]
mesh = SubResource("Beacon")
position = Vector3(0, ${guide.beacon}, 0)
cast_shadow = 0
[node name="Ring" type="MeshInstance3D" parent="Goal${i}"]
mesh = SubResource("Rim")
position = Vector3(0, 0.04, 0)
cast_shadow = 0`:'';
  const at=(role:string,name:string,x:number,y:number,s=1)=>flat?
    `[node name="${name}" type="Sprite2D" parent="."]
texture = ExtResource("${role}")
position = Vector2(${x}, ${y})`:
    `[node name="${name}" parent="." instance=ExtResource("${role}")]
position = Vector3(${x}, 0, ${y})
scale = Vector3(${s}, ${s}, ${s})`;
  return `[gd_scene format=3]
[ext_resource type="Script" path="res://controller.gd" id="logic"]${act?`
[ext_resource type="AudioStream" path="res://sounds/${act}.wav" id="bonusSound"]
${flat?'':'[ext_resource type="PackedScene" path="res://assets/bonus.glb" id="extra"]'}`:''}
${catalog(r).map(a=>'[ext_resource type="'+(flat?'Texture2D':'PackedScene')+'" path="res://'+a.path+'" id="'+a.role+'"]').join('\n')}
${Object.keys(effects).map(k=>'[ext_resource type="AudioStream" path="res://sounds/'+k+'.wav" id="'+k+'"]').join('\n')}
${flat?'[ext_resource type="Texture2D" path="res://textures/horizon.svg" id="horizon"]':`[ext_resource type="Texture2D" path="res://textures/terrain.png" id="terrain"]
[ext_resource type="PackedScene" path="res://assets/landscape.glb" id="landscape"]
[sub_resource type="StandardMaterial3D" id="Grass"]
albedo_texture = ExtResource("terrain")
texture_filter = ${r.pixel?0:5}
[sub_resource type="BoxMesh" id="Land"]
material = SubResource("Grass")
size = Vector3(${land}, 0.5, ${land})
[sub_resource type="ProceduralSkyMaterial" id="Weather"]
sky_top_color = ${color(r.scenario?zenith:palettes[r.theme][1])}
sky_horizon_color = ${r.scenario?color(horizon):'Color(1,0.9,0.77,1)'}
[sub_resource type="Sky" id="Dome"]
sky_material = SubResource("Weather")
[sub_resource type="Environment" id="Sky"]
background_mode = 2
sky = SubResource("Dome")
fog_enabled = ${!featured(r)&&(r.v===1||!over)}
fog_density = ${r.v===1?0.013:0.006}
fog_light_color = ${color(r.scenario?horizon:palettes[r.theme][1])}
background_color = ${color(palettes[r.theme][1])}
ambient_light_source = 3
ambient_light_color = Color(1,1,1,1)
ambient_light_energy = ${featured(r)?0.85:0.6}${markerMaterials}`}

[node name="Foundation" type="Node${dim}"]
script = ExtResource("logic")

${Object.keys(effects).map(k=>'[node name="'+k+'" type="AudioStreamPlayer" parent="."]\nstream = ExtResource("'+k+'")\nvolume_db = -8.0').join('\n')}
${flat?`[node name="Horizon" type="Sprite2D" parent="."]
texture = ExtResource("horizon")
centered = false${r.v===2?'\n[node name="View" type="Camera2D" parent="."]\nposition = Vector2(480, 270)':''}
${pads.map(([x,y],i)=>at('landmark','Ledge'+i,x,y+10)).join('\n')}`:
`[node name="Sun" type="DirectionalLight3D" parent="."]
rotation_degrees = Vector3(-52, -30, 0)
shadow_enabled = true
[node name="Sky" type="WorldEnvironment" parent="."]
environment = SubResource("Sky")
[node name="Landscape" parent="." instance=ExtResource("landscape")]
[node name="Ground" type="MeshInstance3D" parent="."]
position = Vector3(0, -0.25, 0)
mesh = SubResource("Land")
[node name="View" type="Camera3D" parent="."]
fov = 58.0
${decor.map(([x,z,s],i)=>at('landmark','Prop'+i,x,z,s)).join('\n')}`}
${pads.map(([x,y],i)=>at('objective','Goal'+i,x,flat?y-52:y,guide.goal)+(ordered&&i?'\nvisible = false':'')+marker(i)).join('\n')}
${at('pilot','Pilot',flat?40:0,flat?464:r.scenario==='post'||r.scenario==='spirit'||r.scenario==='lotus'?6:0,guide.pilot)}${heading===undefined?'':'\nrotation = Vector3(0, '+heading+', 0)'}
${act?`
[node name="bonus_sound" type="AudioStreamPlayer" parent="."]
stream = ExtResource("bonusSound")
${flat?'':'[node name="Bonus" parent="." instance=ExtResource("extra")]\nvisible = false'}`:''}
[node name="Overlay" type="CanvasLayer" parent="."]
[node name="Panel" type="ColorRect" parent="Overlay"]
offset_right = 960.0
offset_bottom = 42.0
color = Color(0.05,0.08,0.12,0.86)
[node name="Status" type="Label" parent="Overlay"]
offset_left = 12.0
offset_top = 9.0
theme_override_font_sizes/font_size = ${featured(r)?13:15}
${r.mode==='shooter'?`[node name="Reticle" type="Label" parent="Overlay"]
offset_left = 472.0
offset_top = 251.0
theme_override_font_sizes/font_size = 26
text = "+"`:''}
`;
}
function controller(r:Recipe,markDelivery:boolean){
  const flat=r.mode==='platform',sim=r.mode==='sim',shooter=r.mode==='shooter',over=r.mode==='rpg'||sim;
  const {edge,width,overhead}=extent(r);
  const guide=r.v===2&&!flat;
  const rally=r.scenario==='rally',lotus=r.scenario==='lotus',umbra=r.scenario==='umbra';
  const flight=r.scenario==='airmail',clock=r.scenario==='clock',bugs=r.scenario==='swarm';
  const ordered=flight||r.scenario==='harbor',post=r.scenario==='post',rescue=lotus||r.scenario==='spirit';
  const range=bugs?14:umbra||r.scenario==='reactor'?8:0;
  const travel=post?`
    if letters == 0 and pilot.position.length() < 3:
        letters = 2
        $pulse.play()`:rescue?`
    if friend != null:
        friend.position = pilot.position + Vector3(1.8, 0, 1.2)
        if pilot.position.length() < 3:
            friend.visible = false
            score += 1
            friend = null
            $pickup.play()`:'';
  const home=post?'letters == 0':rescue?'friend != null':'';
  const homeCue=post?'Refill at post office':lotus?'Walk to lotus':'Lead home';
  const notice=lotus||umbra;
  const leap=lotus?`
    leap = maxf(0, leap - delta)
    if axis.length() > 0 and leap == 0 and friend == null and Input.is_action_just_pressed("action"):
        notice = 0
        leap = 1.15
        $jump.play()
    pilot.position.y = 1.5 * sin((1.15 - leap) * PI / 0.36) if leap > 0.79 else 0.0
    if leap > 0.79: movement *= 2`:'';
  const penalty=umbra?`
    if Input.is_action_just_pressed("action"):
        if score == before:
            remaining = maxf(0, remaining - 3)
            notice = 1.25
        else: notice = 0`:lotus?`
    if Input.is_action_just_pressed("interact") and friend == null: notice = 1.25`:'';
  const compass=guide?`
    var cue := ""
    var nearest := INF${markDelivery?'\n    var address := -1':''}${umbra?'\n    var aim_right := false':''}${range?'\n    var aimed := INF':''}
    for i in TOTAL:
        var point: Node3D = get_node("Goal%d" % i)
        if not point.visible: continue${rally?'\n        if score == 0 and i != 0: continue':''}
        var offset := ${home?'(Vector3.ZERO if '+home+' else point.position)':'point.position'} - pilot.position
        var distance := Vector2(offset.x, offset.z).length()
        ${range?`var sight := offset.rotated(Vector3.UP, -yaw)
        if sight.z < 0 and absf(sight.x) < 0.62: aimed = minf(aimed, distance)
        `:''}if distance < nearest:
            nearest = distance${markDelivery?'\n            address = i':''}${umbra?'\n            aim_right = sight.x >= 0':''}
            var direction := roundi((atan2(offset.x, -offset.z) + yaw) * 4.0 / PI)
            cue = "  %s %dm" % [["↑","↗","→","↘","↓","↙","←","↖"][posmod(direction, 8)], ceili(distance)]${markDelivery?`
    for i in TOTAL:
        get_node("Goal%d/Ring" % i).visible = letters > 0 and i == address`:''}${lotus?`
    if friend == null:
        if nearest < 2.2: cue = "  Press E"
        elif notice > 0: cue = "  Move closer" + cue
        else: cue = ("  Charging" if leap > 0 else "  Leap ready") + cue`:over?'\n    if nearest < 2.2: cue = "  Press E"':''}${home?'\n    if '+home+': cue = "  '+homeCue+'" + cue':''}${post?'\n    else: cue = "  %d mail" % letters + cue':''}${range?`
    if aimed < INF${umbra?' and (aimed <= 8 or nearest > 8)':''}:
        cue = ("  SHOOT ${umbra?'Space ':''}" if aimed <= ${range} else "  Approach ") + str(ceili(aimed)) + "m"${umbra?`
    elif nearest <= 8:
        cue = ("  Aim right " if aim_right else "  Aim left ") + str(ceili(nearest)) + "m"
    if notice > 0: cue = "  Miss −3s" + cue`:''}
    $Overlay/Reticle.modulate = Color(0.48, 1.0, 0.65) if aimed <= ${range} else Color.WHITE`:''}`:'';
  return `extends Node${flat?'2D':'3D'}

const SPEED = ${r.speed}.0
const TOTAL = ${r.count}
const HINT = "${instructions(r)}"
var score := 0
var vertical := 0.0
var grounded := true
var yaw := 0.0
var remaining := ${r.seconds}.0${notice?'\nvar notice := 0.0':''}${lotus?'\nvar leap := 0.0':''}${post?'\nvar letters := 2':rescue?'\nvar friend: Node3D':bugs?'\nconst BASE_X = '+JSON.stringify(layout(r).pads.map(p=>p[0])):''}
@onready var pilot: Node${flat?'2D':'3D'} = $Pilot

func _physics_process(delta: float) -> void:
    if Input.is_action_just_pressed("restart"):
        get_tree().reload_current_scene()
        return
    if score == TOTAL or remaining <= 0:
        $Overlay/Status.text = ("Complete!" if score == TOTAL else "Time up") + "    %d / %d    R to restart" % [score, TOTAL]
        return
    var axis := Input.get_vector("left", "right", "forward", "back")${rally?'\n    remaining -= delta':''}${notice?'\n    notice = maxf(0, notice - delta)':''}${umbra?'\n    var before := score':''}
    ${flat?`pilot.position.x = clampf(pilot.position.x + axis.x * SPEED * 52 * delta, 18, ${width-18})${r.v===2?`\n    $View.position.x = clampf(pilot.position.x + 80, 480, ${width-480})`:''}
    if grounded${clock?'':' and Input.is_action_just_pressed("action")'}:
        ${clock?'if Input.is_action_just_pressed("action"): ':''}$jump.play()
        vertical = ${clock?'-475 if Input.is_action_pressed("action") else -660':'-660'}
    vertical += 1150 * delta
    var foot := pilot.position.y + 22
    pilot.position.y += vertical * delta
    var floor_y := 486.0
    for i in TOTAL:
        var ledge: Sprite2D = get_node("Ledge%d" % i)
        if absf(ledge.position.x - pilot.position.x) < 68 and foot <= ledge.position.y - 10:
            floor_y = minf(floor_y, ledge.position.y - 10)
    grounded = pilot.position.y + 22 >= floor_y and vertical >= 0
    if grounded:
        vertical = 0
        pilot.position.y = floor_y - 22`:
`    ${over?'if axis.length() > 0: pilot.rotation.y = atan2(-axis.x, -axis.y)':
`yaw += Input.get_axis("turn_right", "turn_left") * 2.0 * delta
    pilot.rotation.y = yaw` }
    var movement := Vector3(axis.x, 0, axis.y).rotated(Vector3.UP, yaw)${leap}
    pilot.position += movement * SPEED * delta${flight?' * (1.85 if Input.is_action_pressed("action") else 1.0)':''}
    pilot.position.x = clampf(pilot.position.x, -${edge}, ${edge})
    pilot.position.z = clampf(pilot.position.z, -${edge}, ${edge})
    ${over?`$View.projection = Camera3D.PROJECTION_ORTHOGONAL
    $View.size = ${overhead}
    $View.position = Vector3(0, ${r.v===2?'42, 43':'32, 14'})
    $View.look_at(Vector3.ZERO)${r.v===2?'\n    $View.position.z += pilot.position.z * 0.35':''}`:shooter?`remaining -= delta
    if Input.is_action_just_pressed("action"): $pulse.play()
    pilot.visible = false
    $View.position = pilot.position + Vector3.UP * ${r.scenario?1:0.55}
    $View.rotation.y = yaw`:flight?`pilot.position.y = 2.7
    $View.position = pilot.position + Vector3(0, 3.8, 7).rotated(Vector3.UP, yaw)
    $View.look_at(pilot.position + Vector3(0, 0.7, -3).rotated(Vector3.UP, yaw))`:`if pilot.position.y <= 0 and Input.is_action_just_pressed("action"):
        $jump.play()
        vertical = 7.0
    vertical -= 18 * delta
    pilot.position.y = maxf(0, pilot.position.y + vertical * delta)
    $View.position = pilot.position + Vector3(0.65, 3, 5).rotated(Vector3.UP, yaw)
    $View.look_at(pilot.position + Vector3(0, 0.7, -3).rotated(Vector3.UP, yaw))`}`.trim()}${travel}
    for i in TOTAL:${home?'\n        if '+home+': break':''}
        var goal: Node${flat?'2D':'3D'} = get_node("Goal%d" % i)
        if not goal.visible: continue
        ${shooter?`goal.rotation.y = yaw${bugs?'\n        goal.position.x = BASE_X[i] + 2.4 * sin(remaining * 1.5 + i)':''}
        var offset := (goal.position - pilot.position).rotated(Vector3.UP, -yaw)
        if Input.is_action_just_pressed("action") and offset.z < 0 and absf(offset.x) < 0.62${range?' and Vector2(offset.x, offset.z).length() <= '+range:''}:`:
flight?`goal.rotation.y = yaw
        if Vector2(goal.position.x - pilot.position.x, goal.position.z - pilot.position.z).length() < 2.9:`:
`if ${lotus?'Vector2(goal.position.x - pilot.position.x, goal.position.z - pilot.position.z).length()':'goal.position.distance_to(pilot.position)'} < ${flat?'38':over?'2.2 and Input.is_action_just_pressed("interact")':'1.5'}:`}
            ${rescue?`friend = goal${lotus?`
            leap = 0
            notice = 0
            pilot.position.y = 0
            for marker in ["Beacon", "Outline", "Ring"]:
                goal.get_node(marker).visible = false`:''}
            $pulse.play()`:`goal.visible = false
            score += 1${rally?'\n            remaining += 8':''}
            $pickup.play()${post?'\n            letters -= 1':''}${ordered?'\n            if score < TOTAL: get_node("Goal%d" % score).visible = true':''}`}
            ${sim?`var built := $Prop0.duplicate()
            add_child(built)
            built.position = goal.position
            built.scale = Vector3.ONE`:''}
            break${penalty}${compass}
    $Overlay/Status.text = "%d / %d   " % [score, TOTAL] + ${shooter||rally?'("%ds   " % ceili(remaining)) + ':''}${guide?'cue + "   " + ':''}HINT + "   R to reset"
`;
}
function firstSceneCode(r:Recipe){
  const data={...firstKit(r),count:r.count};
  const parts=JSON.stringify(data,(_,value)=>typeof value==='number'?Math.round(value*1e6)/1e6:value);
  return '\n'+firstScene.replace('__INTRO__',parts);
}
export async function generate(r:Recipe,name:string,pilot?:PrivateModel,fits:Fits={}){
  if(!valid(r))throw Error('Unsupported foundation version.');
  const files=await parts(r,pilot);
  const slots=catalog(r).map(slot=>pilot&&slot.role==='pilot'?{
    ...slot,model:pilot.spec.title,id:'private-'+pilot.sourceHash,fitted:true,fit:'Up to 1.8 m · base pivot'
  }:slot);
  const replacement=spriteFiles(r,fits);
  const replacements=new Map<string,string>();
  const scenePaths=new Map<string,string>();
  for(const slot of slots){
    const item=fits[slot.role];
    if(!item&&!r.swaps?.[slot.role])continue;
    if(!item||item.piece.hash!==r.swaps?.[slot.role]||pilot)throw Error('Reopen the game and load its artwork before export.');
    delete files[slot.path];
    slot.id='private-'+item.piece.hash;
    slot.model=item.piece.name;
    slot.fitted=true;
    slot.fit=item.size?'Camera-facing picture · base pivot':item.path.endsWith('.glb')?'Static model · base pivot':slot.fit;
    if(item.size){
      const path='assets/'+slot.role+'.tscn';
      const height=pngSize(item.bytes)[1]*item.size;
      files[path]=text('[gd_scene format=3]\n[ext_resource type="Texture2D" path="res://'+item.path+'" id="image"]\n'+
        '[node name="Piece" type="Node3D"]\n[node name="Drawing" type="Sprite3D" parent="."]\n'+
        'texture = ExtResource("image")\nbillboard = 1\npixel_size = '+item.size+'\nposition = Vector3(0, '+height/2+', 0)\n');
      scenePaths.set(slot.path,path);
      replacements.set(path,item.piece.hash);
    }else scenePaths.set(slot.path,item.path);
    slot.path=item.path;
    for(const [path,bytes] of Object.entries(replacement))if(bytes===item.bytes)replacements.set(path,item.piece.hash);
  }
  Object.assign(files,replacement);
  const stock=new Map(slots.map(s=>[s.path,s.id]));
  const game=atlas(r);
  const act=expansion(r),baseRecipe=opening(r);
  const overhead=r.mode==='sim'||r.mode==='rpg';
  const flat=r.mode==='platform';
  const bonus=r.v===3&&game?bonusId(game):undefined;
  if(act&&!game){
    const item=kitAssets(r).find(slot=>slot.path.startsWith('assets/bonus.'))!;
    files[item.path]=await starterFile(r,item.path);
    stock.set(item.path,item.id);
    const audio='sounds/'+act+'.wav';
    files[audio]=stageCue(act);
    stock.set(audio,item.id+'-sound');
    if(overhead)files['textures/district.svg']=text(overheadBackdrop(r));
    if(flat)files['textures/passage.svg']=text(platformBackdrop(r));
  }
  if(r.mode==='depth'){
    for(const slot of kitAssets(r))stock.set(slot.path,slot.id);
    stock.set('textures/backdrop.jpg','pd-v3-'+r.scenario+'-backdrop');
  }else if(game){
    const prop=sceneryPart(r)!;
    stock.set(prop.path,prop.id);
    stock.set('textures/backdrop.jpg','pd-v2-'+game+'-backdrop');
    if(bonus){
      const slots=kitAssets(r);
      const item=slots.find(slot=>slot.path==='assets/bonus.svg')!;
      for(const slot of slots)if(slot.path.endsWith('.svg'))stock.set(slot.path,slot.id);
      stock.set('sounds/'+bonus+'.wav',item.id+'-sound');
    }
  }else if(r.mode==='platform')files['textures/horizon.svg']=text(act?firstHorizon(backdrop(baseRecipe),r.scenario==='clock',layout(r).pads):backdrop(baseRecipe));
  else{
    const prop=sceneryPart(r);
    if(prop){files[prop.path]=await starterFile(r,prop.path);stock.set(prop.path,prop.id);}
    if(r.scenario==='trail'){
      for(const slot of kitAssets(r))if(slot.role==='scenery'){
        files[slot.path]=await starterFile(r,slot.path);
        stock.set(slot.path,slot.id);
        if(slot.path==='assets/relay.glb'){
          files['sounds/relay.wav']=nightCue('relay');
          stock.set('sounds/relay.wav',slot.id+'-sound');
        }
      }
    }
    files['textures/terrain.png']=png(r.scenario==='trail'?trailTexture(r):terrain(r));
    files['assets/landscape.glb']=await landscape(r);
  }
  for(const cue of keys(cues)){
    files[cuePath(cue)]=effects[cue].slice();
    stock.set(cuePath(cue),cueId(cue));
  }
  const assets=await Promise.all(Object.entries(files).map(async([path,data])=>{
    const id=stock.get(path);
    const source=replacements.has(path)?{origin:'private-asset',sourceHash:replacements.get(path),visibility:'private'}:pilot&&path==='assets/pilot.glb'?
      {origin:'private-render',sourceHash:pilot.sourceHash,transform:'pilot-v1',visibility:'private'}:
      id?{origin:'prop-dragon',id}:{origin:'local-scenery'};
    return {path,sha256:await fingerprint(data),bytes:data.length,source};
  }));
  files['project.godot']=text(settings(r,name));
  if(game||r.mode==='depth'){
    files['Main.tscn']=text('[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://controller.gd" id="1"]\n\n[node name="Main" type="Node2D"]\nscript = ExtResource("1")\n');
  }
  if(r.mode==='depth'){
    files['controller.gd']=text(depthCode.replace('__PLAN__',JSON.stringify(depthPlan(r))).replace('__SPECIAL__',r.scenario==='vault'?'sigil':'hook'));
  }else if(game){
    const {after,...intro}=board(r);
    const base=text(atlasCode.replace('__BOARD__',JSON.stringify(intro)));
    if(after&&bonus){
      files['base.gd']=base;
      files['controller.gd']=text((act?voyageCode:nightCode).replace('__AFTER__',JSON.stringify(after)).replace('__CUE__',bonus));
    }else files['controller.gd']=base;
  }else if(r.scenario==='trail'){
    files['Main.tscn']=text(trailScene(r));
    files['controller.gd']=text(trailController.replace('__TRAIL__',JSON.stringify(trailState(r)))+firstSceneCode(r));
  }else{
    files['Main.tscn']=text(scene(r,act,!!pilot));
    const intro=text(controller(baseRecipe,act==='post'));
    if(act){
      files['base.gd']=intro;
      if(overhead)files['controller.gd']=text(overheadCode.replace('__OVERHEAD__',JSON.stringify(overheadPlan(r)))+firstSceneCode(r));
      else if(flat){
        const extra=r.swaps?.pilot||slots[0].model==='Runner'?[]:plume(slots[0].model==='Finch');
        files['controller.gd']=text(platformCode.replace('__COURSE__',JSON.stringify(platformPlan(r)))
          .replace('__PLUME__',JSON.stringify(extra)).replace('__FINCH__',String(slots[0].model==='Finch')));
      }
      else{
        const pads=layout(baseRecipe).pads;
        const config={...r,pixel:!!r.pixel,pads,legs:actionLegs(r,pads),kit:actionKit(r)};
        // Different engines disagree in the last bits of trig and hypot.
        // Keep sub-micron precision without leaking that noise into a script diff.
        const stage=JSON.stringify(config,(_,v)=>typeof v==='number'?Math.round(v*1e8)/1e8:v);
        files['controller.gd']=text(actionCode.replace('__STAGE__',stage)+firstSceneCode(r));
      }
    }else files['controller.gd']=intro;
  }
  if(scenePaths.size){
    let sceneText=new TextDecoder().decode(files['Main.tscn']);
    for(const [before,after] of scenePaths)sceneText=sceneText.replaceAll('res://'+before,'res://'+after);
    files['Main.tscn']=text(sceneText);
  }
  files['foundation.json']=text(JSON.stringify({godot:stable,format:'pd-foundation/1',generator:'pd-foundation/'+r.v,recipe:r,slots,assets},null,2));
  files['CREDITS.txt']=text(['Prop Dragon · Foundation assets',...assets.map(a=>a.path+' · '+
    (a.source.origin==='private-asset'?'Private library copy · original rights retained':
     a.source.origin==='private-render'?'Private Copper render · fitted copy · no sharing rights granted':
      'Prop Dragon · '+(a.source.id??'Local scenery')))].join('\n'));
  files['README.txt']=text('Open project.godot in Godot '+stable+'. Press F5 to play. '+instructions(r)+
    (r.mode==='depth'?' Adjust PLAN at the top of controller.gd to change the encounters. Replace the transparent action frames in assets/ with the same feet pivot.':'')+
    ' R to restart.\n'+(r.scenario==='trail'?'Copy assets/relay.glb and sounds/relay.wav to reuse the lantern and its latch.\n':'')+(act?
      'Finish the opening, then press E to continue. Keep base.gd next to controller.gd. Copy assets/bonus.'+
      (flat||game?'svg (256 × 256, centered)':'glb (2 m, base pivot)')+' and sounds/'+act+'.wav to reuse the new part.\n':
      bonus?
      (bonus==='jam'?
        'At night, numbers count turns until impact. Shooting and volleys cost one turn. Aim freely. Three hits fill a jar. Spend it on one hit per lane with E or freeze one lane for two turns with U.':
        'At night, survive the first blizzard and deliver wood to the fire. Both gold circles restore warmth. Take the extra log to a blue site and press E to build one shelter.')+
      ' Press E after a night run to try again.\nCopy assets/bonus.svg and sounds/'+bonus+'.wav to reuse them. Keep a 256 × 256 transparent artboard and a centered pivot.\n':'')+(game?
      (bonus?'Stage two also uses assets/detail.svg, a separate 256 × 256 illustration with a centered pivot.\n':'')+
      'To replace a sprite, inspect its original PNG under assets/ for the pixel dimensions. Keep the same canvas size, transparency and centered pivot, including for scenery.png.':
      'Replace files under assets/ with the same format, size and pivot listed in foundation.json.')+
    ' Keep the node names. Changes made here stay local to this copy. No add-ons required.');
  return files;
}
export async function archive(r:Recipe,name:string,pilot?:PrivateModel,fits:Fits={}){
  return zipSync(await generate(r,name,pilot,fits),{level:6});
}
