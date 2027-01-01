import {createHash,randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {open,realpath,lstat,rename,unlink} from 'node:fs/promises';
import {join,sep,isAbsolute} from 'node:path';
import {z} from 'zod';
import {priorities,dispositions,closed,type Choice,type Decision,type Finding} from './finding-queue';
import {reviewSet} from './review-set';

export const projectID=(root:string)=>createHash('sha256').update(root).digest('hex').slice(0,16);
export const disposition=z.enum(Object.keys(dispositions) as [keyof typeof dispositions,...(keyof typeof dispositions)[]]);
export const publicReason=z.string().trim().min(1).max(220).regex(/^[^\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]+$/);
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const key=z.string().regex(/^[a-f0-9]{24}-(?:dense|size|nodes|link|copies|paths|unknown|empty|world)$/);
const stamp=z.string().max(4096);
const priority=z.enum(priorities);
const event=z.strictObject({at:z.int().positive(),stamp,disposition,reason:publicReason.optional(),source:sha.optional(),candidate:sha.optional()});
const choice=z.strictObject({priority:priority.optional(),ack:stamp.optional(),history:z.array(event).max(12).optional()});
const ledger=z.strictObject({identity:sha,revision:z.uuid(),choices:z.record(key,choice)});
export type Ledger=z.infer<typeof ledger>;
export const desktopChange=z.discriminatedUnion('op',[
  z.strictObject({op:z.literal('initialize'),legacy:z.array(z.strictObject({key,ack:stamp.optional(),priority:priority.optional()})).max(25),complete:z.boolean(),revision:z.string()}),
  z.strictObject({op:z.literal('priority'),key,stamp,priority:priority.nullable(),revision:z.uuid()}),
  z.strictObject({op:z.literal('decision'),key,stamp,disposition,revision:z.uuid()})
]);
export function record(choices:Record<string,Choice>,finding:Finding,input:Omit<Decision,'at'|'stamp'>){
  const old=choices[finding.key];
  const decision={...input,stamp:finding.stamp,at:Date.now()};
  choices[finding.key]={...old,ack:closed(input.disposition)?finding.stamp:'',
    history:[...(old?.history??[]).slice(-11),decision]};
}

// One member profile, one workspace, one atomic file. Never load Electron's
// storage, the list of projects, or private notes. Fail closed on corruption.
const stored=ledger.extend({ready:z.boolean()});
const limit=4*1024*1024;
// A rejection applies to a particular copy. An explicit successor is a
// reason to revisit it, never evidence of the successor's quality.
async function reopenReplacements(profile:string,id:string,choices:Record<string,Choice>){
  const rejected=Object.entries(choices).filter(([,c])=>c.ack&&c.history?.at(-1)?.disposition==='rejected');
  if(!rejected.length)return;
  const index=join(profile,'optimizations',id,'index.json');
  try{
    if(await realpath(index)!==index)return;
    const fd=await open(index,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);
    try{
      const info=await fd.stat();
      if(!info.isFile()||info.nlink!==1||info.size>1000000)return;
      const {items}=reviewSet(await fd.readFile('utf8'));
      for(const [key,c] of rejected){
        const last=c.history!.at(-1)!;
        if(last.candidate&&last.source&&items.some(p=>p.source===last.source&&p.supersedes===last.candidate&&
          key.startsWith(createHash('sha256').update(p.file).digest('hex').slice(0,24)+'-')))c.ack='';
      }
    }finally{await fd.close();}
  }catch{/* A missing or invalid optional comparison cannot erase review history. */}
}
export async function checkLedger(profile:string,root:string){
  if(!isAbsolute(profile)||profile===sep||profile===root||profile.startsWith(root+sep)||root.startsWith(profile+sep))throw Error('Separate profile required');
  const file=join(profile,'checks-'+projectID(root)+'.json');
  async function identity(){
    if(await realpath(profile)!==profile||await realpath(root)!==root)throw Error('Folder changed');
    const dir=await lstat(root,{bigint:true});
    if(!dir.isDirectory()||!(await lstat(join(root,'project.godot'))).isFile())throw Error('Game changed');
    return createHash('sha256').update([root,dir.dev,dir.ino,dir.birthtimeNs].join(':')).digest('hex');
  }
  const initial=await identity();
  async function verify(){
    if(await identity()!==initial)throw Error('Game changed');
  }
  async function read(){
    await verify();
    let fd;
    try{fd=await open(file,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);}
    catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw e;}
    try{
      const info=await fd.stat();
      if(!info.isFile()||info.nlink!==1||info.size>limit||await realpath(file)!==file)throw Error('Invalid check history');
      const data=stored.parse(JSON.parse(await fd.readFile('utf8')));
      if(data.identity!==initial)throw Error('Wrong workspace');
      await reopenReplacements(profile,projectID(root),data.choices);
      return data;
    }finally{await fd.close();}
  }
  async function commit(revision:string,change:(choices:Record<string,Choice>)=>void,initialize?:boolean){
    await verify();
    const lock=file+'.lock',temp=file+'.'+randomUUID();
    const guard=await open(lock,'wx',0o600);
    try{
      const old=await read();
      if((old?.revision??'')!==revision||!!old?.ready!==(initialize===undefined))throw Error('Checks changed');
      const choices=old?.choices??{};
      change(choices);
      const next=stored.parse({identity:initial,revision:randomUUID(),ready:initialize??true,choices});
      const text=JSON.stringify(next);
      if(Buffer.byteLength(text)>limit)throw Error('Check history full');
      const fd=await open(temp,'wx',0o600);
      try{await fd.writeFile(text);await fd.sync();}finally{await fd.close();}
      await verify();
      await rename(temp,file);
      return next;
    }finally{
      await guard.close();
      await unlink(temp).catch(()=>{});
      await unlink(lock);
    }
  }
  return {read,commit};
}
