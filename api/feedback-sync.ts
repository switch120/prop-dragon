import {BadRequestException,ConflictException,NotFoundException} from '@nestjs/common';
import {createHash,randomUUID} from 'node:crypto';
import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {Pool} from 'pg';
import {z} from 'zod';
import {assetFile} from './media';
import {gameRoot,nativeProjects} from './paths';
import {assetVersion,type Asset} from './scan';
import {flight,operation,preflight,render} from './feedback-render';

const hash=z.string().regex(/^[0-9a-f]{64}$/);
const item=z.object({key:hash,asset:z.string(),version:z.string(),references:hash,source:hash.optional(),
  use:z.string().max(200),note:z.string().trim().min(1).max(3000),profile:flight.optional()}).strict();
const batch=z.object({revision:z.string(),items:z.array(item).min(1).max(8)}).strict();
const state=z.enum(['pending','approved','rejected']);
const decision=z.object({key:hash,digest:hash,expected:state,value:state}).strict();
const sha=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex');
type Target=Pick<z.infer<typeof item>,'asset'|'version'|'references'>;
type Catalog={revision:string;assets:Asset[]};
export function checkProject(project:string){
  if(!/^[0-9a-f]{16}$/.test(project)||!nativeProjects().includes(project))throw new NotFoundException();
}
async function current(project:string,doc:Catalog,target:Target){
  const a=doc.assets.find(a=>a.id===target.asset);
  const stale=()=>new ConflictException('Source or references changed. Refresh the queue.');
  if(!a||a.version!==target.version)throw stale();
  const refs=Object.entries(a.referenceVersions??{}).sort();
  if(sha(JSON.stringify(refs))!==target.references)throw stale();
  const root=gameRoot(project);
  for(const [path,version] of [[a.path,a.version],...refs]){
    const stat=await lstat(join(root,path)).catch(()=>null);
    if(!stat||!stat.isFile()||assetVersion(stat)!==version)throw stale();
  }
  return a;
}
async function copy(project:string,a:Asset){
  const {fd,size}=await assetFile(gameRoot(project),a.path);
  try{
    if(size!==a.bytes||size>24*1024**2||assetVersion(await fd.stat())!==a.version)throw Error();
    const bytes=Buffer.alloc(size);
    if((await fd.read(bytes,0,size,0)).bytesRead!==size||assetVersion(await fd.stat())!==a.version)throw Error();
    return bytes;
  }finally{await fd.close();}
}

const fields='entry as key,token,decision,info';
export class FeedbackSync{
  constructor(private db:Pool){}
  async init(){
    await this.db.query('CREATE TABLE IF NOT EXISTS feedback_previews ('+
      'project text NOT NULL, entry text NOT NULL, token uuid UNIQUE NOT NULL, decision text NOT NULL DEFAULT \'pending\', '+
      'info jsonb NOT NULL, original bytea NOT NULL, candidate bytea NOT NULL, PRIMARY KEY(project,entry))');
  }
  async list(project:string,input:unknown){
    checkProject(project);
    const keys=z.array(hash).max(100).safeParse(input);
    if(!keys.success)throw new BadRequestException();
    return (await this.db.query('SELECT '+fields+' FROM feedback_previews WHERE project=$1 AND entry=ANY($2::text[])',[project,keys.data])).rows;
  }
  async generate(project:string,get:()=>Catalog,input:unknown,ask:(context:unknown)=>Promise<string>){
    checkProject(project);
    const result=batch.safeParse(input);
    if(!result.success)throw new BadRequestException('Invalid feedback batch.');
    const {items,revision}=result.data,doc=get();
    if(doc.revision!==revision)throw new ConflictException('Refresh project before syncing.');
    const keys=items.map(i=>i.key);
    if(new Set(keys).size!==items.length|| (await this.list(project,keys)).length)
      throw new ConflictException('Previews already exist. Reopen the queue.');
    const sources:Buffer[]=[],brief=[];
    let total=0;
    for(const i of items){
      const a=await current(project,doc,i);
      if((i.profile?a.kind!=='model'||!/\.glb$/i.test(a.path):a.kind!=='sound'||!/\.wav$/i.test(a.path))||
        (total+=a.bytes)>64*1024**2||/sk-(?:proj-)?[\w-]{18,}|-----BEGIN .*PRIVATE KEY-----/i.test(i.use+' '+i.note))
        throw new BadRequestException('Check the notes, formats and batch size (64 MiB maximum).');
      try{
        const bytes=await copy(project,a);
        if(i.source&&i.source!==sha(bytes))throw Error();
        preflight(bytes,i.profile);
        sources.push(bytes);
      }catch{throw new BadRequestException('Check '+a.name+' and its version. Use static single-mesh GLBs or PCM16 WAVs up to 24 MiB.');}
      brief.push({item:brief.length+1,kind:a.kind,use:i.use,note:i.note});
    }
    const reply=await ask({topic:'Feedback',items:brief});
    let plan;
    try{plan=z.record(z.string(),z.unknown()).parse(JSON.parse(reply.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'')));}
    catch{throw new BadRequestException('AI returned an unreadable plan. No copies staged.');}
    const skipped:string[]=[];
    for(const [index,i] of items.entries()){
      const op=operation.safeParse(plan[String(index+1)]);
      if(!op.success){skipped.push(i.key);continue;}
      const original=sources[index];
      let output;
      try{output=render(original,op.data,i.profile);}
      catch{skipped.push(i.key);continue;}
      const {candidate,summary}=output;
      await current(project,get(),i);
      const info={asset:i.asset,version:i.version,references:i.references,source:sha(original),digest:sha(candidate),
        summary,profile:i.profile,operation:op.data};
      await this.db.query('INSERT INTO feedback_previews(project,entry,token,info,original,candidate) VALUES ($1,$2,$3,$4,$5,$6)',
        [project,i.key,randomUUID(),info,original,candidate]);
    }
    return {staged:items.length-skipped.length,skipped};
  }
  async media(project:string,token:string,side:string){
    checkProject(project);
    if(!z.uuid().safeParse(token).success||!['original','candidate'].includes(side))throw new NotFoundException();
    const row=(await this.db.query('SELECT info,'+side+' AS bytes FROM feedback_previews WHERE project=$1 AND token=$2',[project,token])).rows[0];
    if(!row||sha(row.bytes)!==(side==='candidate'?row.info.digest:row.info.source))throw new NotFoundException();
    return {bytes:row.bytes,type:row.info.profile?'model/gltf-binary':'audio/wav'};
  }
  async decide(project:string,doc:Catalog,token:string,input:unknown){
    const parsed=decision.safeParse(input);
    if(!parsed.success)throw new BadRequestException();
    const {key,digest,expected,value}=parsed.data;
    const [row]=await this.list(project,[key]);
    if(!row||row.token!==token||row.info.digest!==digest)throw new NotFoundException();
    if(value==='approved'){
      const a=await current(project,doc,row.info);
      if(sha(await copy(project,a))!==row.info.source)throw new ConflictException('Source changed.');
    }
    const updated=await this.db.query('UPDATE feedback_previews SET decision=$1 WHERE project=$2 AND token=$3 AND decision=$4 RETURNING '+fields,
      [value,project,token,expected]);
    if(!updated.rowCount)throw new ConflictException('Decision changed. Reopen the queue.');
    return updated.rows[0];
  }
}
