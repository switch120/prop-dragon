import type {Finding} from './findings';

export function canReview(f:Finding){
  return f.a.kind==='model'&&/\.glb$/i.test(f.a.path)&&['dense','nodes','size'].includes(f.rule);
}

export function optimizationAdvice(f:Finding,native:boolean){
  const {a,rule}=f, facts=a.facts;
  const usage=a.sceneUses?.length||a.uses.length;
  const canReduce=native&&rule==='dense'&&a.bytes<=64*1024*1024&&!!facts&&
    facts.instances===1&&!facts.bones&&!facts.clips.length;
  const size=rule==='size';
  const headline=size?'Check the export first':usage?'Test in play before changing the model':'Keep the original for now';
  const test=size?'Check how much space this model takes in the exported game. The source file can be much larger.':
    usage?'Replay the scene on your target device. Only try a lighter copy if frame time is a problem when this model is visible.':
      (native?'No direct references found. Scripts may still load it. ':'')+'Find it in play first. If the scene runs smoothly, you can stop here.';
  const trial=size?(facts?.textures===0?'Remove unused parts from a duplicate and export it as a GLB.':
    'In a duplicate, lower the largest texture by one resolution step. Leave geometry unchanged.'):
    rule==='nodes'?'Try instancing repeated parts in a test scene. Check that hidden parts can still be culled.':
    canReduce?'Try a separate copy with a target of 40% of the triangles. Textures stay the same.':
    'In a duplicate, protect thin parts and moving joints. Simplify one solid mesh at a time, then export a GLB.';
  const verify=size?'Compare exports with the same settings. Keep the original if savings are small or surfaces blur in play.':
    'Check edges and thin details at player distance. Keep the original if detail disappears or frame time doesn’t improve on the same route.';
  return {canReduce,headline,test,trial,verify};
}

export function triangleChange(a:number,b:number){
  if(!a||!b)return '';
  const delta=Math.round(Math.abs(100*(1-b/a)));
  if(!delta)return 'Similar triangle count';
  return (delta===100&&b<a?'Over 99':delta)+'% '+(b<a?'fewer':'more')+' triangles';
}
