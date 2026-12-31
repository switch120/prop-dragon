import type {Asset} from './findings';

// Web scans establish placements via sceneUses without populating the native
// file-reference index. A path into a nested scene can reach the same node.
export function referenceEvidence(asset:Asset,native:boolean){
  const evidence:string[]=[];
  if(asset.kind==='model'){
    const paths=asset.sceneUses??[];
    const direct=paths.filter(p=>p.depth===0).length;
    const nested=paths.length-direct;
    if(direct)evidence.push(direct+' direct scene '+(direct===1?'path':'paths'));
    if(nested)evidence.push(nested+' nested scene '+(nested===1?'path':'paths'));
    if(!paths.length)evidence.push('No verified scene paths');
    if(nested)evidence.push('Nested paths can show the same node');
  }
  // A literal file reference is separate from an instanced scene node.
  if(native||asset.uses.length){
    const n=asset.uses.length;
    evidence.push(n+' direct file '+(n===1?'reference':'references'));
  }
  const scripts=asset.scriptRefs?.length;
  if(scripts)evidence.push(scripts+' script '+(scripts===1?'reference':'references'));
  const possible=asset.runtime?.length;
  if(possible)evidence.push(possible+' possible runtime '+(possible===1?'match':'matches'));
  if(asset.kind==='model')evidence.push('Scripted loads may be missing');
  return evidence.join(' · ')||'References unknown';
}
