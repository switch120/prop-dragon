import pump from '../shared/scenes/pump.gd';
import stage from '../shared/scenes/stage.gd';
import care from '../shared/scenes/care.gd';
import plant from '../shared/scenes/plant.gd';
import manor from '../shared/scenes/manor.gd';
import radio from '../shared/scenes/radio.gd';
import surface from '../shared/scenes/surface.gd';
import woodland from '../shared/scenes/woodland.gd';
import foley from '../shared/scenes/foley.gd';
import expedition from '../shared/scenes/expedition.gd';
import motion from '../shared/scenes/motion.gd';
import effects from '../shared/scenes/effects.gd';
import field from '../shared/field.json';

export type Entry=typeof field[number];
export type Scene={key:string;title:string;summary:string;origin:string;script:string;assets:Entry[]};
function kit(key:string,title:string,summary:string,origin:string,script:string,names:string[]):Scene{
 const assets=names.map(name=>field.find(x=>x.original===name)!);
 if(assets.some(x=>!x))throw Error('Missing kit resource for '+key);
 return {key,title,summary,origin,script,assets};
}
const zed='Broadcast Zed · adapted geometry';
const studio='Prop Dragon · original example';
export const scenes=[
 kit('radio','On air','Swing a boom mic over a 14-channel console and switch the tally lamp.',zed,radio,['mix-cable.wav']),
 kit('care','Wildlife care station','Open the transport carrier beside the feeder and climbing branch.','Gumleaf Grove · adapted geometry',care,['door.wav']),
 kit('plant','Standby generator','Spin up the cooling fan and start its motor loop.',zed,plant,['ambience_fan.wav']),
 kit('manor','Manor hearth','Light the fire beneath a carved stone mantel.',zed,manor,['interact.wav']),
 kit('pump','Coolant pump','Turn the valve and watch the pressure gauge respond.',zed,pump,['focus_servo.wav']),
 kit('surface','Station materials','Compare three albedos with and without packed relief and roughness.',studio,surface,field.filter(x=>x.kind==='texture'&&x.game==='Broadcast Zed').map(x=>x.original)),
 kit('woodland','Woodland trail','Reveal tracks among bark-textured trees and timber steps.',studio,woodland,['ground-tracks.png','eucalyptus-bark.png','grove-timber.png','step_leaves_1.wav']),
 kit('expedition','Survey drone','Launch, hover and land a quadcopter with opposing rotors and motor sound.',studio,expedition,['vehicle_drone.wav']),
 kit('effects','Scanner effects','Cycle through sonar, thermal and rain shader modes.',studio,effects,['tool_scan.wav']),
 kit('foley','Footstep sampler','Audition three variations across seven surfaces.',studio,foley,field.filter(x=>x.original.startsWith('step_')).map(x=>x.original)),
 ...field.filter(x=>x.kind==='model').map(r=>kit(r.id,r.name,r.clips?.length?'Cycle through all '+r.clips.length+' embedded animation clips.':'Inspect the original prop on a rotating turntable.',studio,motion.replace('@MODEL@',r.original),[r.original,'ui_select.wav']))
];
export function projectFiles(s:Scene):Record<string,string>{
 return {
  'project.godot':'config_version=5\n[application]\nconfig/name="'+s.title+'"\nrun/main_scene="res://'+s.key+'.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n',
  [s.key+'.tscn']:'[gd_scene load_steps=2 format=3]\n\n[ext_resource type="Script" path="res://'+s.key+'.gd" id="1_main"]\n\n[node name="Demo" type="Node3D"]\nscript = ExtResource("1_main")\n',
  [s.key+'.gd']:s.script,'stage.gd':stage,
  'README.txt':[s.title,s.summary,'Open project.godot in Godot 4.7 and run the main scene (F5).','Press Space to interact. Drag to orbit and scroll to zoom.','The assembly is generated at runtime by '+s.key+'.gd. Edit its build(), act() and tick() methods.','Keep stage.gd and assets/ with the sample. See CREDITS.txt and PROVENANCE.json.'].join('\n')+'\n'
 };
}
