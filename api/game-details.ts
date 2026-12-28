import {releaseHint} from './release-targets';
// The same allowlist is used by native scans and user-selected browser folders.
// Do not evaluate project settings or keep script bodies in the catalog.
export function gameDetails(source:string,fallback:string){
  let section='';
  const config=new Map<string,string>(),actions:string[]=[];
  for(const line of source.split(/\r?\n/)){
    const header=/^\s*\[([^\]]+)\]/.exec(line);
    if(header){section=header[1];continue;}
    const setting=/^\s*([\w./-]+)\s*=\s*(.+)/.exec(line);
    if(!setting)continue;
    if(section==='input'&&setting[2].startsWith('{')&&actions.length<64&&/^[a-zA-Z0-9_-]{1,48}$/.test(setting[1]))actions.push(setting[1]);
    config.set(section+'/'+setting[1],setting[2]);
  }
  const value=(key:string)=>/^"((?:\\.|[^"\\])*)"/.exec(config.get(key)??'')?.[1].replace(/\\"/g,'"');
  const features=config.get('application/config/features')??'';
  const description=(value('application/config/description')||'').slice(0,400);
  const platforms=value('application/config/target_platforms')||value('application/config/release_targets');
  const releaseHints=releaseHint('project.godot',description+'\n'+(platforms?'Targets: '+platforms:''));
  return {name:(value('application/config/name')||fallback).slice(0,80),
    description,releaseHints,
    main:(value('application/run/main_scene')||'').slice(0,180), actions,
    renderer:value('rendering/renderer/rendering_method')??(features.includes('"GL Compatibility"')?'gl_compatibility':
      features.includes('"Forward Plus"')?'forward_plus':features.includes('"Mobile"')?'mobile':''),
    version:/"(\d+\.\d+(?:\.\d+)?)"/.exec(features)?.[1]??''};
}
export type GameInfo=ReturnType<typeof gameDetails>&{scripts:number;bindings?:Record<string,number>;inputHelp:boolean;rawKeys:string[]};
export function controls(code:string){
  return {help:/\bInputMap\s*\.\s*action_get_events\s*\(/.test(code),
    raw:/\bInput\s*\.\s*is_(?:physical_)?key_pressed\s*\(\s*KEY_/.test(code)};
}
export function gameAdvice(game:GameInfo){
  const tips=[];
  if(game.rawKeys.length)tips.push({key:'physical',title:'Support remappable controls',
    evidence:'Direct keyboard checks in '+game.rawKeys.slice(0,3).join(', '),
    tip:'For gameplay controls, bind the key in Project Settings → Input Map. Replace the hard-coded check with an action. Keep editor shortcuts separate.',
    code:'if Input.is_action_pressed("'+(game.actions[0]||'move_left')+'"):\n    # Run the existing action here.\n    pass'});
  if(game.actions.length&&!game.inputHelp)tips.push({key:'directions',title:'Show players their current controls',
    evidence:'Found '+game.actions.length+' input actions and no InputMap.action_get_events call in the scanned scripts.',
    tip:'If your game lacks control hints, add a Label to the tutorial or pause menu. Attach this script and refresh the label after rebinding.',
    code:'extends Label\n\nfunc _ready() -> void:\n    var hints := PackedStringArray()\n    for action in '+JSON.stringify(game.actions.slice(0,8))+':\n        var keys := PackedStringArray()\n        for event in InputMap.action_get_events(action):\n            keys.append(event.as_text())\n        if not keys.is_empty():\n            hints.append(action.capitalize() + " · " + " / ".join(keys))\n    text = "\\n".join(hints)'});
  return tips;
}

// Only exact literal consumers count. Mixed bindings stay uncertain.
export function actionEvidence(script:string){
  const out=new Map<string,number>();
  const text=script.replace(/#[^\n]*/g,'');
  for(const match of text.matchAll(/\bInput\.(get_axis|get_vector|get_action_strength|is_action_pressed|is_action_just_pressed)\s*\(([^()]{1,260})\)/g)){
    if(!/^\s*&?"[\w-]+"(?:\s*,\s*&?"[\w-]+")*\s*$/.test(match[2]))continue;
    const flag=match[1]==='is_action_just_pressed'?1:2;
    for(const key of match[2].matchAll(/"([\w-]{1,48})"/g)){
      if(out.size<128||out.has(key[1]))out.set(key[1],(out.get(key[1])??0)|flag);
    }
  }
  return [...out];
}
