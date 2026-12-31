import {lstat,readFile,readdir,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {BadRequestException,NotFoundException} from '@nestjs/common';
import {z} from 'zod';
import {desktop} from './paths';
import {checkProject} from './feedback-sync';

const key=z.string().regex(/^\d{13}-[0-9a-f-]{36}$/);
const nonnegative=z.number().nonnegative();
const fps=nonnegative.max(100000);
const report=z.object({
  project:z.string(),id:key,start:nonnegative,quick:z.literal(true).optional(),preset:z.string().regex(/^(?:[a-zA-Z][a-zA-Z0-9_-]{0,47}|~[a-f0-9]{24})$/).optional(),
  presetName:z.string().max(48).optional(),
  git:z.object({branch:z.string().max(150),commit:z.string().max(64),dirty:z.boolean()}).optional(),
  outcome:z.enum(['Interrupted','Stopped','Failed','Exited']),exit:z.string().max(20).optional(),
  importMs:nonnegative,playMs:nonnegative,firstSampleMs:nonnegative.optional(),lowAtMs:nonnegative.optional(),
  mean:fps.optional(),min:fps.optional(),fps:fps.optional(),samples:nonnegative,
  below30:nonnegative,below60:nonnegative,series:z.array(fps).max(601),stride:nonnegative,
  warnings:nonnegative,errors:nonnegative,
  issues:z.array(z.object({type:z.enum(['WARNING','ERROR','SCRIPT ERROR']),phase:z.enum(['running','importing']),
    atMs:nonnegative,location:z.string().max(185).optional()})).max(20)
});
export type GameReport=z.infer<typeof report>;
export const comparison=z.object({id:key,baseline:key.optional(),provider:z.string().max(30)}).strict();
async function folder(project:string){
  checkProject(project);
  const dir=join(desktop!,'game-runs',project);
  if(await realpath(dir)!==dir)throw new NotFoundException();
  return dir;
}
export async function readRun(project:string,id:string){
  if(!key.safeParse(id).success)throw new BadRequestException();
  const path=join(await folder(project),id+'.json');
  const stat=await lstat(path);
  if(!stat.isFile()||stat.nlink!==1||stat.size>100000)throw new NotFoundException();
  const row=report.parse(JSON.parse(await readFile(path,'utf8')));
  if(row.id!==id||row.project!==project)throw new NotFoundException();
  return row;
}
export async function runPage(project:string,before?:string){
  if(before&&!key.safeParse(before).success)throw new BadRequestException();
  let files:string[];
  try{files=await readdir(await folder(project));}
  catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {rows:[],missing:0};throw e;}
  const keys=files.filter(name=>name.endsWith('.json')).map(f=>f.slice(0,-5))
    .filter(id=>key.safeParse(id).success&&(!before||id<before)).sort().reverse();
  const rows:GameReport[]=[];
  let missing=0;
  for(const id of keys.slice(0,25)){
    try{rows.push(await readRun(project,id));}catch{missing++;}
  }
  return {rows,missing,next:keys.length>25?keys[24]:undefined};
}
// This allowlist also supplies the exact preview shown before a paid request.
export function metrics(r:GameReport){
  return {outcome:r.outcome,importMs:r.importMs,playMs:r.playMs,samples:r.samples,
    averageFps:r.mean===undefined?undefined:Number(r.mean.toFixed(1)),lowestFps:r.min,lowestAtMs:r.lowAtMs,
    samplesBelow30:r.below30,samplesBelow60:r.below60,warnings:r.warnings,errors:r.errors};
}
