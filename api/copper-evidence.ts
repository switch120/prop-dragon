// Extract small facts with line references. Never return script bodies or run game code.
import type {Asset} from './scan';

export function codeLines(text:string){
  // Preserve line numbers. A commented example or documentation block is not a binding.
  return text.replace(/"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g,
    token=>token[0]==='#'||/^("""|''')/.test(token)?token.replace(/[^\n]/g,''):token).split(/\r?\n/);
}
type Lines=ReturnType<typeof codeLines>;
const at=(lines:Lines,re:RegExp)=>lines.findIndex(line=>re.test(line))+1||undefined;
const literal=(s:string)=>s.match(/^&?["']([\w .:/-]{1,96})["']$/)?.[1];

export function controllerEvidence(lines:Lines){
  const constants=new Map<string,string[]>(),bindings=new Map<string,string>();
  const lookups:{clip:string;line:number;guarded:boolean}[]=[],poses:{bone:string;line:number;function:string}[]=[];
  let method='',loop:{name:string;values:string[];indent:number}|undefined;
  const indent=(s:string)=>s.length-s.trimStart().length;
  for(let i=0;i<lines.length;i++){
    const line=lines[i],value=line.trim();
    if(!value)continue;
    if(loop&&indent(line)<=loop.indent)loop=undefined;
    const func=value.match(/^func (\w+)\(/);
    if(func)method=func[1];
    const constant=value.match(/^const (\w+)(?:\s*:\s*[^=]*)?\s*=\s*(.*)$/);
    if(constant){
      const first=constant[2],name=literal(first);
      if(name)constants.set(constant[1],[name]);
      else if(first.startsWith('[')){
        const list=[first,...lines.slice(i+1,i+12)].join('\n').match(/^\[([^\]]{1,2048})\]/)?.[1];
        const entries=list?.split(',').map(x=>x.trim()).filter(Boolean).map(literal);
        if(entries?.length&&entries.every(s=>s!==undefined))constants.set(constant[1],entries as string[]);
      }
    }
    const iter=value.match(/^for (\w+) in (\w+):$/);
    if(iter)loop={name:iter[1],values:constants.get(iter[2])??[],indent:indent(line)};
    const get=value.match(/\b(\w+)\.get_animation\(([^()]+)\)/);
    if(get&&lookups.length<48){
      const key=get[2].trim(),name=literal(key);
      const names=name?[name]:loop?.name===key?loop.values:constants.get(key)??[];
      const previous=lines[i-1]??'';
      const guarded=previous.trim()==='if '+get[1]+'.has_animation('+key+'):'&&indent(previous)<indent(line);
      for(const clip of names.slice(0,48-lookups.length))lookups.push({clip,line:i+1,guarded});
    }
    const bone=value.match(/^(?:var )?(\w+)\s*:?=\s*\w+\.find_bone\(&?["']([\w .:-]{1,80})["']\)/);
    if(bone)bindings.set(bone[1],bone[2]);
    const pose=value.match(/get_bone_global_pose\((\w+)\)/);
    if(pose&&bindings.has(pose[1])&&poses.length<12&&/\breturn\b/.test(value))
      poses.push({bone:bindings.get(pose[1])!,function:method.slice(0,80),line:i+1});
  }
  const facts={
    animationLookups:lookups.length?lookups:undefined,
    playerDisabled:at(lines,/\b\w*player\.active\s*=\s*false\b/i),
    clockPose:at(lines,/^func \w*pose\(clock\b/),
    manualSample:at(lines,/\.sample\([^)]*(?:_time|_cycle|_rest)\b/),
    transformReaders:poses.length?poses:undefined,
    sampledGrip:at(lines,/\b\w*grip\s*=.*\.sample\(.+\)\[\w+\]/),
    groundPlacement:at(lines,/\b_place_leg\(.+feet\[/),
    contactThreshold:at(lines,/\.distance_to\(\w+\(\)\)\s*<\s*[\d.]+/),
    morphLookup:at(lines,/\.find_blend_shape_by_name\(/)
  };
  return Object.values(facts).some(v=>v!==undefined)?facts:undefined;
}

// Extend the existing field adapter only for the recognized table layout.
// Resolve the voice mapping from the current dispatch expressions, and abstain on drift.
export function fieldEvidence(asset:Asset,scripts:Map<string,Lines>){
  const field=asset.gameLinks?.field;
  if(!field)return;
  const {slot,reload,beats}=field;
  const lines=(path:string)=>scripts.get('game/'+path+'.gd')??[];
  const audio=lines('audio'),motion=lines('view_motion'),rules=lines('rules'),view=lines('view_item');
  const rows=asset.gameLinks!.sounds;
  const voice=(suffix:string)=>audio.findIndex(s=>s.includes('_voice("field_%d_'+suffix+'"%item,'));
  const markerNames=['out','in','end'];
  const lift=motion.join('\n').match(/^const REFILL_LIFT\s*:?=\s*([.\d]+)/m);
  const events=beats.map((phase,i)=>{
    const durationPhase=i===2&&slot===4?(lift?Number(lift[1]):undefined):phase;
    const label=['Release','Insert','Lock'][i];
    const linked=rows.filter(s=>s.name.split(' · ')[0]===label);
    const candidates=[...new Set(linked.map(s=>s.cue))];
    const cue=candidates.length===1?candidates[0]:undefined;
    const suffix=markerNames[i],index=voice(suffix),dispatch=audio[index]??'';
    const normal=slot!==6&&motion.some(s=>s.includes('"field_%d_'+suffix+'"%current_id'));
    const selected=index<0?false:i===0?dispatch.includes('item,"'+cue+'"'):
      dispatch.includes(i===1?'item,insert if streams.has(insert)':'item,mechanism if streams.has(mechanism)')&&
      (audio[index-1]??'').includes('"'+cue+'"');
    const routed=normal&&selected&&cue;
    const fallback=routed?dispatch.match(/else "([\w-]+)"/)?.[1]:undefined;
    return {phase:durationPhase,nominalSeconds:durationPhase===undefined?undefined:+(durationPhase*reload).toFixed(6),
      marker:normal?'field_'+slot+'_'+suffix:undefined,soundCue:routed||undefined,fallback,
      audioLine:routed?index+1:undefined,recordings:routed?linked.slice(0,3).map(s=>s.path):undefined};
  });
  const seekLine=audio.findIndex(s=>s.includes('"field_'+slot+'_end"')&&/start\s*=/.test(s));
  const offset=audio[seekLine]?.match(/start\s*=\s*([.\d]+)/)?.[1];
  return {slot,baseSeconds:reload,events,
    lockSeekSecondsIfBankPresent:offset&&Number.isFinite(+offset)?+offset:undefined,
    scope:'Static nominal crossings. Confirm dispatch, rate, cancellation and authoritative ammo state in code. Sample seek offsets are not trigger delays.',
    sourceLines:{
      'game/view_item.gd':{loader:at(view,/%\s*SLUGS\[id\]/)},
      'game/rules.gd':{gear:at(rules,/^const GEAR\b/)},
      'game/view_motion.gd':{table:at(motion,/^const REFILL_TIMES\b/),dispatch:at(motion,/^func _refill\(/)},
      'game/audio.gd':{seek:at(audio,/voice\.play\(start\)/)},
      'game/mastery.gd':{loadMultiplier:at(lines('mastery'),/\.load\s*\*=/)},
      'game/pawn.gd':{tapRate:at(lines('pawn'),/^func tap_reload\(/)},
      'game/match.gd':{interrupt:at(lines('match'),/var interrupt\b.*FIRE/),transfer:at(lines('match'),/hand\[1\]\s*\+=\s*n\b/)}
    }};
}
