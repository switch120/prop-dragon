import type {GameLinks,SceneUse} from './game-links';

type Evidence={gameLinks?:GameLinks;facts?:{clips:string[];bones:number;triangles?:number;instances?:number};sceneUses?:SceneUse[]};

// The same checks apply to a landscape, actor or prop. Counts describe a
// single model, not the visible triangle workload of an entire frame.
export function modelChecks(a:Evidence){
  const f=a.facts,t=f?.triangles,uses=a.sceneUses??[];
  const geometry=t===undefined?'Inspect the geometry before choosing a triangle budget.':
    t.toLocaleString('en-US')+(t===1?' triangle':' triangles')+
    (f?.instances===undefined?'':' in '+f.instances+(f.instances===1?' mesh node':' mesh nodes'))+'. '+
    'Check how many copies are visible at typical camera distances before simplifying. '+
    'Compare silhouettes, shading and frame cost on the target device.';
  const rig=f?.bones?'Check skin weights, joint motion and attachment points at extreme poses. Preserve the rest pose.':
    a.gameLinks?.rig.length?'Verify game attachments and pivots before adding bones.':'Use rigid pivots for moving parts. Add skinning only for deformation.';
  const animation=f?.clips.length||a.gameLinks?.animation.length?'Check transitions, loops and interruptions in context.':'Confirm whether code drives motion before authoring clips.';
  const audio='Check the event, recording and timing together. Keep variants, stops and spatial mixing under game control.';
  const scene=uses.length?'Inspect the placed model with its surrounding scene, then isolate it. Verify the active camera and game state.':
    'No placed instance found. Use the model viewer first. Dynamic spawning may need a recorded game session.';
  return {geometry,rig,animation,audio,scene,placements:uses.length};
}
export function motionAdvice({gameLinks:game,facts}:Evidence,candidateClips=0){
  const clips=facts?.clips.length??0;
  const field=game?.field;
  if(candidateClips&&!clips&&!field&&!game?.takes?.length&&!game?.animation.length)
    return {title:'Compare the reported motion',trial:false,
      reason:'The scan found no fixed action. The matched roster report lists '+candidateClips+' candidate clip'+(candidateClips===1?'':'s')+'. Match the candidate GLB to inspect the motion and event timing.',
      keep:'Check the action against a game capture. Keep interactive controls and sound dispatch in the game.'};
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
  return {checks:modelChecks(a),hybrid:hybridPlan(a),recommendation:advice.title,reason:advice.reason,keep:advice.keep,
    motionReferences:g?.animation.length??0,rigReferences:g?.rig.length??0,soundEvents:g?.sounds.length??0};
}

// Shared presentation contract. Project-specific capture, training and scoring stay in Labs.
export function hybridPlan(a:Evidence,studio={rig:0,animation:0,sound:0},markers=0,candidateClips=0){
  const g=a.gameLinks,clips=a.facts?.clips.length??0,bones=a.facts?.bones??0;
  const animated=clips||candidateClips||g?.animation.length||g?.takes?.length||studio.animation;
  const audio=g?.sounds.length||studio.sound||markers;
  const library=clips>1||candidateClips>0||!!g?.takes?.length||!!g?.animation.length||studio.animation>1;
  const portable=animated?
    (bones?'Keep skin weights and the existing skeleton. ':'Animate rigid parts on named pivots. ')+
    (clips?'Reuse compatible clips. ':candidateClips?'Check the reported clips before recording new motion. ':'Capture repeatable movement before baking. ')+
    (audio?'Keep cue times with the motion.':'Preserve sockets and rest transforms.'):
    'Keep the current geometry'+(bones?' and rig':'')+'. Add clips only for repeatable actions.';
  const runtime=animated?'Godot controls input, interruptions, blends and live reach. '+(audio?'Route markers to external sounds.':'Keep reactive poses live.'):
    audio?'Have Godot trigger external sounds on gameplay events.':'Keep interactive behavior in Godot.';
  const loading=library?'Share meshes, textures and LODs. For frequent switches, test preloading motion libraries against on-demand playback. Measure startup, memory, contacts and p95 frame time.':
    'No evidence that a separate preloaded library would help.';
  return {portable,runtime,loading,library,markers,studio};
}
