import {desktop,jobs} from './paths';
import {nativeGodot} from './native';
import {z} from 'zod';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {join} from 'node:path';
import {CopperError} from './usage';
import {assetFile} from './media';
import type {Asset} from './scan';
import {levels} from './reduction';

type Take={index:number;digest?:string;profile?:{triangles:number};accepted:boolean;safe:boolean;decision?:string;review:{decision:string}};
type Run={optimization?:boolean;phase:string;baseline?:{triangles:number};attempts:Take[];id:string;digest:string;version:string};
const positive=z.number().positive();
const timing=z.object({ms:positive,p95:positive,draws:positive.int(),primitives:positive.int(),samples:z.array(positive).length(24)});
const row=z.object({level:z.string(),widths:positive,current:timing,automatic:timing,copper:timing});
const report=z.object({rows:z.array(row).length(3),bias:positive,frames:z.literal(24),width:z.literal(1280),height:z.literal(720),
  renderer:z.literal('gl_compatibility'),godot:z.string(),adapter:z.string()});
export type Lod={status:'running'|'done'|'failed';bias:number;at:string;result?:z.infer<typeof report>;message?:string;recommendation?:string;analysis?:string;provider?:string};

export function offer(job:Run,asset:Pick<Asset,'lodHints'|'version'|'mtime'>){
  if(!job.optimization||job.phase!=='done'||job.version!==String(asset.version??asset.mtime)||!job.baseline||
    job.attempts.length!==3||job.attempts.some((t,i)=>!t.safe||!t.accepted||t.decision==='rejected'||
    t.review.decision!=='ready'||!t.digest||t.index!==i+1||!t.profile||
    t.profile.triangles>=(i?job.attempts[i-1].profile!.triangles:job.baseline!.triangles)))return;
  const hints=asset.lodHints??[],biases=new Set(hints.map(h=>h.bias));
  return {bias:biases.size===1?hints[0].bias:1,hints};
}

export function verifyReport(value:unknown,job:Run,bias:number){
  const data=report.parse(value);
  if(data.bias!==bias||data.rows.some((r,i)=>r.level!==levels[i].title||r.widths!==[1,3,9][i]||
    r.copper.primitives!==job.attempts[i].profile!.triangles||
    [r.copper,r.current,r.automatic].some(t=>t.draws!==1||t.primitives>job.baseline!.triangles||
      Math.abs(t.ms-(t.samples[11]+t.samples[12])/2)>.001||t.samples[22]!==t.p95||
      t.samples.some((x,k)=>k>0&&x<t.samples[k-1]))))throw new CopperError('Godot counters differ from the reviewed geometry.');
  return data;
}

export async function measure(job:Run,bias:number,signal:AbortSignal){
  const dir=join(jobs,'lod-'+randomUUID());
  await mkdir(dir,{mode:0o700});
  try{
    for(let i=0;i<4;i++){
      const file=await assetFile(join(jobs,job.id,i?'take-'+i:'original'),'model.glb');
      try{
        if(file.size>64*1024*1024)throw new CopperError('Draft exceeds the size limit.');
        const bytes=await file.fd.readFile();
        const digest=createHash('sha256').update(bytes).digest('hex');
        if(digest!==(i?job.attempts[i-1].digest:job.digest))throw new CopperError('A reviewed mesh changed. Generate a fresh set.');
        await writeFile(join(dir,'mesh'+i+'.glb'),bytes,{flag:'wx'});
      }finally{await file.fd.close();}
    }
    signal.throwIfAborted();
    // The marker contains one numeric bias. No game scripts or import
    // settings are transferred into the offline engine.
    if(desktop)return verifyReport(await nativeGodot(dir,bias,signal),job,bias);
    await writeFile(join(dir,'bias'),String(bias));
    await rename(join(dir,'bias'),join(dir,'ready'));
    const end=Date.now()+320000;
    while(Date.now()<end){
      await sleep(1200,undefined,{signal});
      if(await readFile(join(dir,'failed')).catch(()=>null))break;
      const bytes=await readFile(join(dir,'result.json')).catch(()=>null);
      if(bytes)return verifyReport(JSON.parse(bytes.toString()),job,bias);
    }
    throw new CopperError('Godot did not complete. Check the benchmark worker and retry.');
  }finally{await rm(dir,{recursive:true,force:true});}
}

export function selection(data:NonNullable<Lod['result']>){
  const bands=['Close','Medium','Far'];
  const rows=data.rows.map((r,i)=>{
    const choices=[
      {label:'Godot auto (1×)',time:r.automatic},
      {label:'Baseline ('+data.bias+'×)',time:r.current},
      {label:r.level,time:r.copper}
    ];
    const fastest=choices.reduce((best,c)=>c.time.ms<best.time.ms?c:best);
    return {band:bands[i],widths:r.widths,pick:fastest.label,
      timings:choices.map(c=>({strategy:c.label,median:c.time.ms,p95:c.time.p95,triangles:c.time.primitives})),
      ms:fastest.time.ms,savings:100*(1-fastest.time.ms/r.current.ms)};
  });
  const recommendation='Lowest median in each isolated Godot view ('+(/apple/i.test(data.adapter)?'native GPU':'software rendering')+')\n'+
    rows.map(r=>r.band+' · '+r.pick+' — '+r.ms.toFixed(2)+' ms ('+r.savings.toFixed(1)+'% less frame time vs baseline)').join('\n');
  return {rows,recommendation};
}
