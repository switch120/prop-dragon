import {compareUV,type UVRegression} from './uv-regression';
import {inspectAppearance,type VisualReport,type DetailReport,type DetailProof} from './visual-regression';
import {compareMaterials,type MaterialReport,type LightReport} from './material-regression';

type SurfaceChecks={detail:DetailReport;materials:MaterialReport;lighting:LightReport};

// A pass only clears the automatic screen. An artist still has to review the
// asset, including animated motion, shading and detail outside these views.
export function combineChecks(visual:VisualReport,uv:UVRegression,surface?:SurfaceChecks){
  const tests:{status:string;reason:string}[]=uv.applicable?[visual,uv]:[visual];
  if(surface)tests.push(surface.detail,surface.materials,surface.lighting);
  const status=tests.some(t=>t.status==='hold')?'hold' as const:
    tests.every(t=>t.status==='pass')?'pass' as const:'unavailable' as const;
  const reason=status==='pass'
    ?'No hold in '+visual.views.length+' static views'+(uv.applicable?', UV mapping':'')+(surface?' or surface checks.':'.')
    :tests.filter(t=>t.status!=='pass').map(t=>t.reason).join(' ');
  return {version:2 as const,status,reason,visual,uv,...surface};
}
export type OptimizationCheck=ReturnType<typeof combineChecks>;
export async function checkOptimization(source:Buffer,candidate:Buffer,proof?:DetailProof):Promise<OptimizationCheck>{
  const {visual,detail}=await inspectAppearance(source,candidate,proof);
  const {materials,lighting}=await compareMaterials(source,candidate);
  return combineChecks(visual,compareUV(source,candidate),{detail,materials,lighting});
}

export function optimizationDecision(outline:number,check?:OptimizationCheck){
  if(!check||check.status!=='pass')
    return {safe:false,reason:check?.reason??'Visual comparison unavailable. Run the optimization again.'};
  if(!Number.isFinite(outline)||outline<0||outline>=5)
    return {safe:false,reason:'Blender could not confirm less than 5% change to the visible silhouette.'};
  return {safe:true,reason:check.reason+' Blender verified the mesh counts and material and image inventory.'};
}
