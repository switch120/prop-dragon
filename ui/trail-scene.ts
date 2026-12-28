import {roseSetting} from './trail-world';
import type {Recipe} from './foundation';
import {elevation,trailSites} from './trail-route';

// Keep the authored world editable in Godot. Locations and terrain come from
// the same recipe as the Web preview, including the two optional cave finds.
export function trailScene(r:Recipe):string{
  const model=(name:string,asset:string,x:number,z:number,scale=1)=>`
[node name="${name}" parent="." instance=ExtResource("${asset}")]
position = Vector3(${x}, ${elevation(x)}, ${z})
scale = Vector3(${scale}, ${scale}, ${scale})`;
  const sites=trailSites(r);
  const cues=['pickup','pulse','jump','relay'];
  const sky={forest:'0.15, 0.31, 0.41',snow:'0.26, 0.40, 0.54',desert:'0.44, 0.25, 0.40',dusk:'0.09, 0.18, 0.34'}[r.theme];
  return `[gd_scene format=3]
[ext_resource type="Script" path="res://controller.gd" id="logic"]
${['pilot','landmark','objective','landscape','relay','ferry'].map(asset=>`[ext_resource type="PackedScene" path="res://assets/${asset}.glb" id="${asset}"]`).join('\n')}
${cues.map(name=>`[ext_resource type="AudioStream" path="res://sounds/${name}.wav" id="sound_${name}"]`).join('\n')}

[sub_resource type="ProceduralSkyMaterial" id="Twilight"]
sky_top_color = Color(0.026, 0.046, 0.135, 1)
sky_horizon_color = Color(${sky}, 1)
ground_horizon_color = Color(${sky}, 1)
ground_bottom_color = Color(0.025, 0.035, 0.092, 1)
[sub_resource type="Sky" id="Dome"]
sky_material = SubResource("Twilight")
[sub_resource type="Environment" id="Dusk"]
background_mode = 2
sky = SubResource("Dome")
ambient_light_source = 2
ambient_light_color = Color(0.54, 0.66, 0.94, 1)
ambient_light_energy = 0.53
fog_enabled = true
fog_density = 0.009
fog_light_color = Color(${sky}, 1)

${roseSetting.map(({top,bottom,h,ink},i)=>`
[sub_resource type="StandardMaterial3D" id="Enamel${i}"]
shading_mode = 0
albedo_color = Color(${[1,3,5].map(k=>parseInt(ink.slice(k,k+2),16)/255).join(', ')}, 1)
[sub_resource type="CylinderMesh" id="Setting${i}"]
material = SubResource("Enamel${i}")
radial_segments = 8
top_radius = ${top}
bottom_radius = ${bottom}
height = ${h}`).join('\n')}

[sub_resource type="StandardMaterial3D" id="Gold"]
shading_mode = 0
albedo_color = Color(1, 0.85, 0.42, 1)
[sub_resource type="TorusMesh" id="Ring"]
material = SubResource("Gold")
inner_radius = 1.0
outer_radius = 1.1
rings = 40
ring_segments = 6
[sub_resource type="StandardMaterial3D" id="Tide"]
resource_local_to_scene = true
shading_mode = 0
albedo_color = Color(0.39, 1, 0.72, 1)
[sub_resource type="StandardMaterial3D" id="Cyan"]
shading_mode = 0
albedo_color = Color(0.26, 0.95, 1, 1)
[sub_resource type="StandardMaterial3D" id="Ink"]
shading_mode = 0
cull_mode = 1
albedo_color = Color(0.027, 0.067, 0.153, 1)
[sub_resource type="SphereMesh" id="Marker"]
material = SubResource("Cyan")
radius = 0.28
height = 0.84
radial_segments = 4
rings = 1

[sub_resource type="StandardMaterial3D" id="Copper"]
albedo_color = Color(0.69, 0.33, 0.16, 1)
[sub_resource type="StandardMaterial3D" id="Sail"]
shading_mode = 0
albedo_color = Color(1, 0.75, 0.345, 1)
[sub_resource type="BoxMesh" id="Spar"]
material = SubResource("Copper")
size = Vector3(0.18, 2.15, 0.18)
[sub_resource type="BoxMesh" id="Canvas"]
material = SubResource("Sail")
size = Vector3(0.44, 1.35, 0.1)
[sub_resource type="CylinderMesh" id="Hub"]
material = SubResource("Copper")
top_radius = 0.28
bottom_radius = 0.33
height = 0.6
radial_segments = 10

[node name="LanternTrail" type="Node3D"]
script = ExtResource("logic")
[node name="Sky" type="WorldEnvironment" parent="."]
environment = SubResource("Dusk")
[node name="Moon" type="DirectionalLight3D" parent="."]
rotation_degrees = Vector3(-48, -28, 0)
light_color = Color(0.69, 0.79, 1, 1)
light_energy = 0.56
shadow_enabled = true
directional_shadow_max_distance = 68.0
[node name="View" type="Camera3D" parent="."]
fov = 58.0
near = 0.06
current = true
${model('Landscape','landscape',0,0)}
${model('Prop0','landmark',21,-43,1.5)}
${model('Prop1','landmark',-42,-23,1.8)}
[node name="Mill" type="Node3D" parent="."]
position = Vector3(${sites[2].x}, 4.65, ${sites[2].z-1.25})
[node name="Hub" type="MeshInstance3D" parent="Mill"]
rotation_degrees = Vector3(90, 0, 0)
mesh = SubResource("Hub")
${[0,90,180,270].map((angle,i)=>`[node name="Arm${i}" type="Node3D" parent="Mill"]
rotation_degrees = Vector3(0, 0, ${angle})
[node name="Spar" type="MeshInstance3D" parent="Mill/Arm${i}"]
position = Vector3(0, 1.075, 0)
mesh = SubResource("Spar")
[node name="Sail" type="MeshInstance3D" parent="Mill/Arm${i}"]
position = Vector3(0.13, 1.44, 0.11)
mesh = SubResource("Canvas")`).join('\n')}
${model('Ferry','ferry',0,45)}
${model('Pilot','pilot',0,36)}
[node name="Lantern" type="OmniLight3D" parent="."]
position = Vector3(0.48, 1.7, 35.22)
light_color = Color(1, 0.64, 0.27, 1)
light_energy = 3.6
omni_range = 9.0
omni_attenuation = 0.7

${[-1,1].map((side,i)=>`[node name="Grotto${i}" type="OmniLight3D" parent="."]
position = Vector3(${side*3}, 1.4, ${side*7})
light_color = Color(0.16, 0.68, 1, 1)
light_energy = 5.5
omni_range = 9.0
omni_attenuation = 0.6`).join('\n')}
${sites.map(({x,z},i)=>model('Goal'+i,'objective',x,z,1.2)+model('Relay'+i,'relay',x+Math.sign(x)*1.6,z)+`
${roseSetting.map(({y},j)=>`
[node name="Setting${j}" type="MeshInstance3D" parent="Goal${i}"]
position = Vector3(0, ${y}, 0)
mesh = SubResource("Setting${j}")`).join('\n')}
[node name="Ring" type="MeshInstance3D" parent="Goal${i}"]
position = Vector3(0, 0.15, 0)
mesh = SubResource("Ring")${i===1?'\nmaterial_override = SubResource("Tide")':''}
[node name="Marker" type="MeshInstance3D" parent="Goal${i}"]
position = Vector3(0, ${2.65/1.2}, 0)
mesh = SubResource("Marker")
cast_shadow = 0
[node name="Outline" type="MeshInstance3D" parent="Goal${i}/Marker"]
scale = Vector3(1.407, 1.407, 1.407)
material_override = SubResource("Ink")
mesh = SubResource("Marker")
cast_shadow = 0
[node name="Lamp" type="OmniLight3D" parent="Relay${i}"]
position = Vector3(0, 2.75, 0)
light_color = Color(1, 0.64, 0.26, 1)
light_energy = 6.0
omni_range = 10.0
visible = false`).join('\n')}

${cues.map(name=>`[node name="${name}" type="AudioStreamPlayer" parent="."]
stream = ExtResource("sound_${name}")
volume_db = -8.0`).join('\n')}

[node name="Overlay" type="CanvasLayer" parent="."]
[node name="Panel" type="ColorRect" parent="Overlay"]
offset_right = 960.0
offset_bottom = 46.0
color = Color(0.024, 0.043, 0.094, 0.91)
[node name="Status" type="Label" parent="Overlay"]
offset_left = 18.0
offset_top = 10.0
theme_override_colors/font_color = Color(1, 0.84, 0.51, 1)
theme_override_font_sizes/font_size = 18
[node name="Progress" type="Label" parent="Overlay"]
offset_left = 540.0
offset_top = 12.0
offset_right = 942.0
horizontal_alignment = 2
theme_override_font_sizes/font_size = 15
[node name="Controls" type="Label" parent="Overlay"]
offset_left = 18.0
offset_top = 503.0
theme_override_constants/outline_size = 5
theme_override_colors/font_outline_color = Color(0.015, 0.028, 0.07, 1)
theme_override_font_sizes/font_size = 15
text = "WASD  Move     ← →  Turn     Space  Jump     E  Interact     M  Reduce motion     R  Reset trail"
`;
}
