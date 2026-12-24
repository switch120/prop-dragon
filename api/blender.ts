import {desktop} from './paths';
import {nativeBlender} from './native';
import {createHash} from 'node:crypto';
import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {assetFile} from './media';
import type {BlenderEdit} from './modeling';
import type {Metrics} from './review-loop';
import {CopperError,type Meter,type MeterScope} from './usage';

const hash=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
export class RevisionNeeded extends CopperError {}
const reasons:Record<string,string>={
  material:'Use an existing Blender material and verify the selected mesh region.',
  bounds:'Check coordinates, scale and dimensions against the original bounds.',
  rig:'Check the joint name, parent, head and tail and the binding order.',
  mesh:'Choose an editable, named original mesh or a unique new part.',
  roundtrip:'The editable file or reimported GLB failed preservation checks. Simplify the edit.',
  edit:'Blender declined the operation. Simplify the recipe.'
};
export interface BlenderTask {
  comparison?:boolean; scope:MeterScope; folder:string; bytes:Buffer; edits:BlenderEdit[];
}
export interface BlenderExecutor {
  run(task:BlenderTask,signal:AbortSignal):Promise<Metrics>;
}
export class OfflineBlender implements BlenderExecutor {
  constructor(private meter:Meter){}
  async run(task:BlenderTask,signal:AbortSignal){
    const {folder,scope,bytes,edits}=task;
    signal.throwIfAborted();
    const finish=await this.meter.begin(scope,scope.pass===0?'baseline':edits.length?'edit':'render');
    let status:'success'|'cancelled'|'failed'='failed';
    const deadline=Date.now()+165000;
    try{
      await mkdir(folder,{recursive:true,mode:0o700});
      await writeFile(join(folder,'model.glb'),bytes,{flag:'wx'});
      if(task.comparison)await writeFile(join(folder,'comparison'),'',{flag:'wx'});
      if(edits.length)await writeFile(join(folder,'recipe.json'),JSON.stringify({edits}),{flag:'wx'});
      signal.throwIfAborted();
      if(desktop)await nativeBlender(folder,scope.pass,signal);
      else await writeFile(join(folder,'pending'),'',{flag:'wx'});
      while(Date.now()<deadline){
        if(!desktop)await sleep(800,undefined,{signal});
        const failure=await readFile(join(folder,'failure'),'utf8').catch(()=>null);
        if(failure!==null){
          if(Object.hasOwn(reasons,failure))throw new RevisionNeeded(reasons[failure]);
          throw new CopperError('Blender could not import or render this GLB safely.');
        }
        const txt=await readFile(join(folder,'metrics.json'),'utf8').catch(()=>null);
        if(!txt){if(desktop)throw new CopperError('Native Blender produced no report.');continue;}
        const m:Metrics=JSON.parse(txt);
        if(m.sourceSha256!==hash(bytes))throw new CopperError('The renderer processed a different model.');
        if(edits.length){
          if(!m.outputSha256||!m.verification?.passed)throw new CopperError('Missing Blender export verification. Update the worker.');
          const {fd}=await assetFile(folder,'output.glb');
          try{
            if(hash(await fd.readFile())!==m.outputSha256)throw new CopperError('The exported model changed.');
          }finally{await fd.close();}
        }
        status='success';
        return m;
      }
      throw new CopperError('The local render timed out. Check the renderer service.');
    }finally{
      if(signal.aborted)status='cancelled';
      if(signal.aborted||Date.now()>=deadline)await writeFile(join(folder,'cancel'),'').catch(()=>{});
      const sizes=await Promise.all(['model.glb','output.glb','model.blend','front.png','side.png','metrics.json','recipe.json']
        .map(name=>stat(join(folder,name)).then(s=>s.size,()=>0)));
      await finish(status,{bytes:sizes.reduce((a,b)=>a+b,0)});
    }
  }
}
