import type {Idea,Review} from './artist';
import type {Inventory,Evidence} from './modeling';

type Check={review:Review;safe:boolean;reason:string};
export type Attempt=Check&{index:number;idea:Idea;accepted:boolean};
export async function runLoop(ideas:Idea[],slots:number,
  run:(idea:Idea,index:number,retry:boolean)=>Promise<Check>,record:(item:Attempt)=>Promise<void>,signal:AbortSignal){
  const attempts:Attempt[]=[],seen=new Set<string>(),queue=ideas.map(idea=>({idea,retry:false}));
  let remaining=Math.min(2,slots);
  signal.throwIfAborted();
  while(remaining>0 && queue.length && attempts.length<3){
    signal.throwIfAborted();
    const {idea,retry}=queue.shift()!;
    if(!idea.edits.length||idea.edits.length>8)continue;
    const signature=JSON.stringify(idea.edits.map(e=>'color' in e?[e.kind,e.target,e.color.toLowerCase(),e.factor,e.metallic,e.roughness]:e));
    if(seen.has(signature))continue;
    seen.add(signature);
    const index=attempts.length+1;
    const result=await run(idea,index,retry);
    signal.throwIfAborted();
    const accepted=result.safe&&result.review.decision==='ready';
    const attempt={index,idea,...result,accepted};
    await record(attempt);
    attempts.push(attempt);
    if(accepted)remaining--;
    else if(result.review.decision==='revise')queue.unshift({idea:result.review.revision,retry:true});
  }
  signal.throwIfAborted();
  return attempts;
}

export type Metrics={inventory?:Inventory;verification?:Evidence;outputSha256?:string;sourceSha256:string;meshes:number;triangles:number;vertices:number;bones:number;
  clips:string[];materials:string[];packedImages:number;visible:boolean;clipped:boolean;coverage:number};
export function compareMetrics(original:Metrics,take:Metrics){
  const failed:string[]=[];
  for(const k of ['meshes','triangles','vertices','bones','packedImages','materials','clips'] as const){
    if(JSON.stringify(original[k])!==JSON.stringify(take[k]))failed.push(k+' changed');
  }
  if(!take.visible||!Number.isFinite(take.coverage)||take.coverage<=0)failed.push('empty render');
  if(take.clipped)failed.push('framing clips the model');
  return {safe:!failed.length,reason:failed.join(', ')||'Both views clear. Geometry, rig, texture count and clip names match.'};
}
