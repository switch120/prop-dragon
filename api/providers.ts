import {Agent,Runner,OpenAIProvider} from '@openai/agents';
import OpenAI from 'openai';
import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {readFile,rename,stat,unlink,writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {maxTokens,tokens,engines,CopperError} from './usage';

export type Task=keyof typeof engines|'performance';
type Effort='low'|'medium'|'high';
type Request={task:Task;prompt:string;instructions:string;model:string;effort:Effort;schema:z.ZodObject;
  images:{type:'input_image';image:string;detail:'low'}[];signal:AbortSignal};
type Result={output:unknown;usage?:ReturnType<typeof tokens>};
interface Provider {
  billing:'api'|'subscription'|'agent';images:boolean;tasks:Task[];available:()=>Promise<boolean>;
  ask:(req:Request)=>Promise<Result>;
}
const propDragon:Provider={
  billing:'agent',images:true,tasks:['discuss','performance','labels','plan','review'],
  available:async()=>process.connected===true&&process.env.PD_AI==='1',
  async ask({task,instructions,prompt,images,signal}){
    signal.throwIfAborted();
    const id=randomUUID();
    return new Promise<Result>((resolve,reject)=>{
      const clear=()=>{clearTimeout(timer);process.off('message',receive);signal.removeEventListener('abort',cancel);};
      const cancel=()=>{clear();reject(new CopperError('Prop Dragon AI interrupted. Check your balance before retrying.'));};
      const receive=(message:any)=>{
        if(message?.op!=='agentResult'||message.id!==id)return;
        clear();
        if(message.result)resolve(message.result);
        else reject(new CopperError(message.error||'Prop Dragon AI is unavailable.'));
      };
      const timer=setTimeout(cancel,45000);
      signal.addEventListener('abort',cancel,{once:true});
      process.on('message',receive);
      if(!process.send||!process.connected)return cancel();
      process.send({op:'agent',task,id,instructions,prompt,images:images.map(img=>img.image)},e=>{if(e)cancel();});
    });
  }
};
const openai:Provider={
  billing:'api',images:true,tasks:['discuss','performance','labels','plan','review'],
  available:async()=>Boolean(process.env.OPENAI_API_KEY),
  async ask({prompt,instructions,model,effort,schema,images,signal}){
    const client=new OpenAI({maxRetries:0,timeout:85000});
    const runner=new Runner({modelProvider:new OpenAIProvider({openAIClient:client,useResponses:true}),
      tracingDisabled:true,traceIncludeSensitiveData:false});
    const artist=new Agent({name:'Copper',model,instructions,outputType:schema,
      modelSettings:{maxTokens:maxTokens(model),store:false,reasoning:{effort}}});
    const response=await runner.run(artist,[{role:'user',content:[{type:'input_text',text:prompt},...images]}],
      {maxTurns:1,signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])});
    return {usage:tokens(response.rawResponses[0]?.usage),output:response.finalOutput};
  }
};
const count=z.number().int().nonnegative().max(10_000_000);
const subscriptionReply=z.object({output:z.object({reply:z.string().trim().min(1).max(8000)}),
  usage:z.object({input:count,output:count,cached:count,reasoning:count}).optional()});
// One serial worker handles all subscription conversations. Its atomic rename
// is the admission signal. Fast jobs may publish a reply between two polls.
export async function waitForCodex(path:string,signal:AbortSignal,
  now=()=>performance.now(),poll=()=>wait(500,undefined,{signal})){
  let end=now()+105_000;
  let running=false;
  while(now()<end){
    signal.throwIfAborted();
    await poll();
    signal.throwIfAborted();
    const reply=await readFile(path+'.reply','utf8').catch(()=>null);
    if(reply!==null)return subscriptionReply.parse(JSON.parse(reply));
    if(!running&&await stat(path+'.running').then(s=>s.isFile(),()=>false)){
      running=true;
      end=now()+100_000;
    }
  }
  throw new CopperError(running?'Codex reply timed out. No API fallback.':'Codex queue is busy. Try again later. No API fallback.');
}

const codex:Provider={
  billing:'subscription',images:false,tasks:['discuss','performance'],
  available:async()=>!!process.env.PD_EXCHANGE&&stat(process.env.PD_EXCHANGE+'/pulse').then(s=>Date.now()-s.mtimeMs<12000,()=>false),
  async ask({prompt,instructions,model,effort,images,signal}){
    if(images.length||!await codex.available())throw new CopperError('Codex worker offline. No API fallback.');
    const path=process.env.PD_EXCHANGE+'/'+randomUUID();
    try{
      await writeFile(path+'.new',JSON.stringify({model,effort,prompt:instructions+
        '\nAnswer only from the following context. Use no tools or files.\n'+prompt}),{mode:0o600,flag:'wx'});
      signal.throwIfAborted();
      await rename(path+'.new',path+'.request');
      return await waitForCodex(path,signal);
    }finally{
      await Promise.all(['new','request','running','reply','tmp'].map(ext=>unlink(path+'.'+ext).catch(()=>{})));
    }
  }
};
export const providers={openai,codex};
export const roles=['Art director','Technical artist','Performance engineer'] as const;
export function route(task:Task,env:NodeJS.ProcessEnv=process.env){
  if(env.PD_AI==='1'){
    const model=task==='labels'?'gpt-6-luna':task==='discuss'?'gpt-6.2-sol':'gpt-6.3-astra';
    return {name:'propdragon',model,provider:propDragon,mode:'Prop Dragon AI',effort:'low' as Effort,council:false};
  }
  const mode=env.COPPER_MODE||'balanced';
  if(!['quality','economy','balanced','council'].includes(mode))throw new CopperError('Unknown Copper mode.');
  const name=(task==='discuss'||task==='performance')?env.COPPER_DISCUSS_PROVIDER||(mode==='economy'?'codex':'openai'):'openai';
  if(name!=='openai'&&name!=='codex')throw new CopperError('Unknown provider. No fallback.');
  if(name==='codex'&&env.COPPER_DEPLOYMENT==='hosted')throw new CopperError('Hosted mode requires API routing.');
  const provider=providers[name];
  const effort=env['COPPER_'+task.toUpperCase()+'_EFFORT']||
    (task==='labels'?'low':mode==='quality'||mode==='council'?'high':task==='discuss'?'medium':mode==='economy'?'medium':'high');
  if(effort!=='low'&&effort!=='medium'&&effort!=='high')throw new CopperError('Unsupported reasoning level.');
  const model=name==='codex'?env.COPPER_CODEX_MODEL||'gpt-6.2-sol':task==='performance'?env.COPPER_PERFORMANCE_MODEL||engines.plan:engines[task];
  if(!provider.tasks.includes(task)||!/^gpt-[a-z0-9.-]{1,48}$/.test(model))throw new CopperError('Unsupported task or model.');
  return {name,effort:effort as Effort,model,mode,provider,council:mode==='council'&&task==='review'};
}
export async function routes(){
  return Promise.all(([...Object.keys(engines),'performance'] as Task[]).map(async task=>{
    const {name,effort,model,mode,provider,council}=route(task);
    return {task,provider:name,effort,model,mode,billing:provider.billing,images:provider.images,council,available:await provider.available()};
  }));
}
