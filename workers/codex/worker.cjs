// The CLI receives a fixed discussion task on stdin. No host files, project
// mounts, API credentials, plugins or user configuration are supplied.
const fs=require('node:fs/promises');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {setTimeout:sleep}=require('node:timers/promises');
const root=process.env.PD_EXCHANGE;
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const schema={type:'object',additionalProperties:false,properties:{reply:{type:'string'}},required:['reply']};
async function signedIn(){
  try{
    const {stdout,stderr}=await promisify(execFile)('codex',['login','status'],{timeout:5000});
    return /logged in using chatgpt/i.test(stdout+stderr);
  }catch{return false;}
}
function command({model,effort},schemaPath="/tmp/reply.json"){
  if(typeof model!=='string'||typeof effort!=='string'||!/^gpt-[a-z0-9.-]{1,48}$/.test(model)||!['low','medium','high'].includes(effort))throw Error();
  return ['exec','--ignore-user-config','--ephemeral','--no-subagents','--no-read-memories',
    '--web-search','disabled','--disable','shell_tool','--disable','apps','--disable','plugins','--disable','js_repl','--sandbox','read-only','--skip-git-repo-check',
    '--model',model,'--effort',effort,'--json','--output-schema',schemaPath,'-'];
}
async function solve(job){
  const dir=await fs.mkdtemp(join(tmpdir(),'copper-'));
  try{
    const schemaPath=join(dir,'reply.json');
    await fs.writeFile(schemaPath,JSON.stringify(schema),{mode:0o600});
    return await invoke(job,dir,schemaPath);
  }finally{await fs.rm(dir,{recursive:true,force:true});}
}
async function invoke(job,dir,schemaPath){
  if(typeof job.prompt!=='string'||Buffer.byteLength(job.prompt)>20000||!(await signedIn()))throw Error();
  const raw=await new Promise((resolve,reject)=>{
    const child=execFile('codex',command(job,schemaPath),{cwd:dir,timeout:90000,maxBuffer:1024*1024,killSignal:'SIGKILL'},
      (e,stdout)=>e?reject(e):resolve(stdout));
    child.stdin.on('error',reject);
    child.stdin.end(job.prompt);
  });
  const events=raw.trim().split('\n').map(line=>JSON.parse(line));
  if(events.some(e=>e.item&&!['reasoning','agent_message'].includes(e.item.type)))throw Error();
  const last=events.findLast(e=>e.item?.type==='agent_message'&&e.type==='item.completed');
  const u=events.findLast(e=>e.type==='turn.completed')?.usage;
  return {output:JSON.parse(last.item.text),usage:u&&{input:u.input_tokens,output:u.output_tokens,cached:u.cached_input_tokens??0,reasoning:u.reasoning_output_tokens??0}};
}
async function run(){
  if(!root)throw Error();
  if(!await signedIn())throw Error();
  if(process.argv[2]==='--test'){
    const result=await solve({model:process.argv[3],effort:'medium',
      prompt:'Respond with only the two words Copper ready in the reply field. No tools.'});
    if(!/^Copper ready[.!]?$/i.test(result.output?.reply?.trim()||''))throw Error();
    console.log('Codex text check passed.',result.usage);
    return;
  }
  const pulse=()=>fs.writeFile(root+'/pulse',String(Date.now()));
  await pulse();
  setInterval(()=>pulse().catch(()=>{}),3000);
  for(;;){
    for(const name of await fs.readdir(root)){
      if(!/^[a-f0-9-]{36}\.request$/.test(name))continue;
      const base=root+'/'+name.slice(0,-8);
      try{
        await fs.rename(base+'.request',base+'.running');
        const stat=await fs.lstat(base+'.running');
        // Match the provider's queue deadline. Inference has its own limit.
        if(!stat.isFile()||stat.size>40000||Date.now()-stat.mtimeMs>105_000)throw Error();
        const data=JSON.parse(await fs.readFile(base+'.running','utf8'));
        const result=await solve(data).catch(()=>({error:true}));
        await fs.access(base+'.running');
        await fs.writeFile(base+'.tmp',JSON.stringify(result),{flag:'wx'});
        await fs.rename(base+'.tmp',base+'.reply');
      }catch{ /* cancelled or malformed request */ }
      finally{await fs.unlink(base+'.running').catch(()=>{});}
    }
    await sleep(600);
  }
}
module.exports={command};
if(require.main===module)run().catch(()=>{console.error('Codex unavailable. Check your Codex CLI login, the model and subscription allowance.');process.exitCode=1;});
