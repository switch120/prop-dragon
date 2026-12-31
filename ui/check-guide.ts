import type {Finding,Rule} from './findings';

export const levels=['Step by step','Quick review','Technical'] as const;
export type Level=typeof levels[number];

type Guidance={reason:string;first:string;verify:string;technical:string;record:string};
const guide:Record<Rule,Guidance>={
  world:{
    reason:'The entry scene has few saved nodes. Scripted rooms can be difficult to target from the editor. This check does not measure load time.',
    first:'Find the script that builds the room. Try a named attachment point or turn one fixed area into a reusable scene in a test copy.',
    verify:'Check placement after transitions, destruction and restarts. Compare startup and map switching before changing the rest.',
    technical:'Trace the builder and its parent world. Compare a small PackedScene or Marker3D with the original. Measure time to first input, peak memory and switch latency. Verify server collision, navigation and dynamic spawns.',
    record:'Which placements need stable targets and what changed in play?'
  },
  empty:{
    reason:'The file is empty. The game may have nothing to load.',
    first:'Find the original export or a backup. Restore it in a copy of the project.',
    verify:'Open the scene again and check that the missing asset appears or plays.',
    technical:'Verify a nonzero source and a clean import. Check resource IDs and load errors from the affected scene.',
    record:'Which scene failed and which export restored it?'
  },
  dense:{
    reason:'This model contains many triangles. The cost depends on how often it appears and how close the camera gets.',
    first:'View the model up close and at normal play distance. Check for simpler versions used farther away.',
    verify:'Replay the same scene with a test copy. Keep the original if detail disappears or performance stays the same.',
    technical:'Inspect imported LODs and visible instances. Compare frame time on the target device along the same camera path. Check silhouettes and moving attachments.',
    record:'Which details must survive, at what distance, and did frame time improve?'
  },
  size:{
    reason:'The source takes up space on disk. The game may compress it during export.',
    first:'Find out how much space the asset takes in the exported game before making a smaller copy.',
    verify:'Compare both versions in the same scene. Keep the original if you lose detail or the export barely shrinks.',
    technical:'Compare imported resources, final package bytes and runtime memory separately. Verify identical settings and target hardware.',
    record:'How much smaller was the export and what changed in play?'
  },
  nodes:{
    reason:'The model contains many separate pieces. Rendering them individually may slow down a busy scene.',
    first:'Identify repeated pieces that stay still. Check how many are visible together in play.',
    verify:'Try grouping repeated pieces in a copy. Check for smoother motion and missing or stuck parts.',
    technical:'Compare draw calls and frame time before and after instancing. Verify culling bounds, independent animation and collisions.',
    record:'Which pieces can share a draw call and which must move independently?'
  },
  copies:{
    reason:'The files match, but scenes may use them for different purposes.',
    first:'Check where each copy is used and whether the import settings differ.',
    verify:'In a test copy, point one scene at the other file. Check every affected scene before considering removal.',
    technical:'Check import flags, UIDs and runtime path construction. Compare the exported package and verify consumers after redirecting references.',
    record:'Which uses can share a file and which must stay separate?'
  },
  unknown:{
    reason:'The scanner could not read the model’s geometry. The file might still work in the game.',
    first:'Open the model and check for missing pieces. Look for import errors in the game editor.',
    verify:'If it fails to import, export a fresh copy with its textures and compare it with the original.',
    technical:'Validate GLB accessors, external dependencies and compression support. Compare importer errors with a clean export.',
    record:'Does it load in the game, and which pieces or materials are missing?'
  },
  paths:{
    reason:'A script and a model have similar names and share a caller. They may serve different scenes.',
    first:'Open the scene that uses them. Check whether the script builds the same shape or adds details.',
    verify:'Look at both the menu and gameplay. Keep both files if they appear in different places or at different times.',
    technical:'Trace the shared caller and visibility conditions. Inspect the running scene tree for simultaneous instances and overlapping collision shapes.',
    record:'Which scene uses each version, and do they ever appear together?'
  },
  link:{
    reason:'No direct reference turned up. Code can still load this asset during play.',
    first:'Play the scene or trigger the action you expect to use it. Check the project’s library and loading scripts too.',
    verify:'Keep the file if you find a use or are unsure. Mark this reviewed once you understand its role.',
    technical:'Trace dynamic paths, UID references, cue banks and build inputs. Confirm the resource loads at runtime. Missing static references cannot establish safe deletion.',
    record:'Which trigger, script or library needs this file? What remains unverified?'
  }
};
export function guidance(f:Finding):Guidance{
  const g=guide[f.rule];
  if(f.rule==='size'&&f.a.kind==='model'){
    const textures=f.a.facts?.textures!==0;
    return {...g,
      reason:'This is the size of the source file. Game exports can compress it.',
      first:textures?'Check the exported game size and inspect the embedded textures. If one is large, try a lower resolution in a copy.':
        'Check the exported game size. Look for unused meshes or animation clips in a copy of the model.',
      technical:textures?'Measure the texture share first. Test one lower-resolution texture in a copy with unchanged geometry. Compare source bytes, export size, runtime memory and close-range detail separately.':g.technical,
      verify:'Export again with the same settings. Keep the original if the export barely shrinks or you lose detail in play.'};
  }
  if(f.a.kind==='sound'&&(f.rule==='link'||f.rule==='size'))return {...g,
    first:f.reference?'Trigger the cue in play. Check sound banks, random variations and the ambient mix.':'Compare the exported clip size. Test a compressed copy at the original volume.',
    verify:f.reference?'Keep alternate takes and library sources until you can rule out every use.':'Listen for timing, clicks at loop joins and warnings that disappear under other sounds.',
    record:'Which trigger and mix did you hear it in? What should stay audible?'};
  return g;
}

// Keep paths and caller names out of the editable prompt. The existing Copper
// conversation supplies its normal asset context separately when the user sends.
export function checkQuestion(f:Finding,level:Level){
  const style=level==='Step by step'?'I am new to game development. Use plain language and explain any technical term.':
    level==='Quick review'?'Give me a short practical checklist.':'Include measurements, a control case and a stopping criterion.';
  const g=guidance(f);
  const evidence=f.reference?(f.a.runtime?.length||0)+' possible runtime matches, no direct reference':
    f.rule==='paths'?'Similar names and a shared caller':f.rule==='world'?'Few saved nodes and a script that may build a world at runtime':f.evidence;
  const trace=f.a.kind==='sound'?'Check the playback stream or bank mapping during the expected trigger in normal play.':'Trace the resource at runtime in the relevant scene.';
  const task=f.reference?
    'Only trace whether this exact resource is used. Give one read-only verification. '+trace+' No file changes, deletion, substitutions or optimization. Preserve uncertain sources.':
    (level==='Technical'?g.technical:g.first)+' Give one reversible test and when to keep the original.';
  return [style,'Focus only on this selected '+f.a.kind+'.',f.title+' · '+evidence+'.',task,
    'Use at most 90 words. Include a short feedback template with blanks. No guessed results or invented menus.'].join(' ');
}
