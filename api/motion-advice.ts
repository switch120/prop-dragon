import type {GameLinks} from './game-links';

type Evidence={gameLinks?:GameLinks;facts?:{clips:string[];bones:number}};
export function motionAdvice({gameLinks:game,facts}:Evidence){
  const clips=facts?.clips.length??0;
  const field=game?.field;
  if(game?.takes?.length)return {title:'Compare a GLB bake',trial:false,
    reason:'Found '+game.takes.length+' transform animation resource(s). Check the target nodes and compare the recorded keys with a new clip before moving playback.',
    keep:'Preserve the original rig and clips. Keep event routing, state and blending in Godot.'};
  if(field&&!clips&&!facts?.bones){
    return {title:'Try a hybrid reload',trial:true,
      reason:'The '+field.reload+' s action has '+field.beats.length+' timed events. Use a capture to check whether moving parts and hands can follow reusable clips.',
      keep:'Keep input, cancellation, ammo, aim and recoil blending in Godot. Trigger external sounds from markers. Compare contacts and frame cost first.'};
  }
  if(clips)return {title:'Reuse the embedded clips',trial:false,
    reason:'This model already has '+clips+' clip'+(clips===1?'':'s')+'. Check for a matching action before adding another track.',
    keep:'Use Godot for state transitions, adjustable timing and sound triggers. Preserve the existing rig and clip names.'};
  if(game?.animation.length)return {title:'Review the motion first',trial:false,
    reason:'Game references alone do not establish a fixed path. Keep reactive poses in Godot. Test repeatable motion as a GLB clip on '+(facts?.bones?'the existing skeleton.':'a rigid pivot before adding bones.'),
    keep:'Compare the same action at game speed, including interruptions and sound cues. Measure frame time and file size separately.'};
  return {title:facts?.bones?'Keep the existing rig':'Keep this model as is',trial:false,
    reason:'No repeatable motion was identified in the available files. Adding a rig now would add complexity.',
    keep:'For a new action, animate rigid parts with node tracks. Reserve skinning for surfaces that bend.'};
}

// Only derived advice and counts enter a conversation. No game paths or source.
export function motionContext(a:Evidence){
  const advice=motionAdvice(a),g=a.gameLinks;
  return {recommendation:advice.title,reason:advice.reason,keep:advice.keep,
    motionReferences:g?.animation.length??0,rigReferences:g?.rig.length??0,soundEvents:g?.sounds.length??0};
}
