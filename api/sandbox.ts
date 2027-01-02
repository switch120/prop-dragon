import {BadRequestException,Body,Controller,OnApplicationShutdown,Post,ConflictException,NotFoundException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import {spawn,execFile} from 'node:child_process';
import {mkdir,mkdtemp,rm,writeFile,readFile,rename,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {z} from 'zod';
import {Catalog} from './catalog';
import {gameRoot} from './paths';
import {ReviewError,sha,stage} from './sandbox-stage';
import {commands,viewKeys,type Frame,type Progress} from './sandbox-data';
import {image,propose,matches} from './sandbox-copper';

const docker='/usr/local/bin/docker';
const context=['--context','desktop-linux'];
const env={HOME:process.env.HOME,PATH:'/usr/local/bin:/usr/bin:/bin'};
const launch=`set -eu
export XDG_RUNTIME_DIR=/tmp/xdg VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json LP_NUM_THREADS=4
mkdir -m700 /tmp/xdg
timeout 1500 godot --headless --import
echo PD_READY
timeout 1200 xvfb-run -a godot --rendering-method forward_plus --rendering-driver vulkan --disable-vsync --audio-driver Dummy --fixed-fps 60 --resolution 640x360 --disable-render-loop --script res://__copper/runner.gd -- interactive`;
export function containerArgs(id:string,dir:string){
  return [...context,'run','--rm','--name','pd-view-'+id,'--pull','never','--network','none',
    '--cap-drop','ALL','--security-opt','no-new-privileges','--cpus','4','--memory','6g','--pids-limit','512',
    '--read-only','--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=256m',
    '--mount','type=bind,source='+dir+'/game,target=/work/game',
    '--mount','type=bind,source='+dir+'/control,target=/work/control,readonly',
    '-e','HOME=/tmp','-w','/work/game','--entrypoint','/bin/sh',image,'-ec',launch];
}
const target=z.object({project:z.string().regex(/^[a-f0-9]{16}$/),asset:z.string().min(1).max(512),
  mode:z.enum(['scene','gameplay']),index:z.number().int().min(0).max(127)}).strict();
const start=target.extend({source:z.string().regex(/^[a-f0-9]{64}$/),revision:z.string().max(80),
  suite:z.string().max(48).optional(),scenario:z.boolean(),confirm:z.literal(true)});
const session=z.object({id:z.string().uuid()}).strict();
const control=session.extend({key:z.enum(commands),index:z.number().int().min(0).max(63).optional(),ticks:z.union([z.literal(1),z.literal(12)]).optional()});
const base64=z.string().regex(/^[a-zA-Z0-9+/]+=*$/);
const frame=z.object({seq:z.number().int().positive(),ack:z.number().int().nonnegative(),running:z.boolean(),
  visible:z.boolean(),detail:z.string().max(200),clips:z.number().int().nonnegative(),camera:z.boolean(),isolated:z.boolean(),
  image:base64.max(1200000).startsWith('/9j/'),audio:base64.max(350000).optional(),rate:z.number().int().min(8000).max(192000).optional()}).strict();
function parse<T>(schema:z.ZodType<T>,data:unknown){
  const result=schema.safeParse(data);
  if(!result.success)throw new BadRequestException('Invalid review request.');
  return result.data;
}
type Setup=Awaited<ReturnType<typeof propose>>;
export class SandboxRun{
  readonly id=randomUUID();
  readonly cancel=new AbortController();
  readonly state:Progress={phase:'Preparing copy',warnings:0};
  private folder='';
  private serial=0;
  private last=Date.now();
  private child?:ReturnType<typeof spawn>;
  private lifetime?:NodeJS.Timeout;
  private lines='';
  private ready=false;
  private began=Date.now();
  private lastProgress=0;
  private closed=false;
  done?:Promise<void>;
  constructor(private root:string,readonly setup:Setup){}
  start(){
    this.lifetime=setInterval(()=>{
      if(Date.now()-this.last>60000||Date.now()-this.began>2700000)this.stop();
    },5000);
    this.done=this.run().catch((e:unknown)=>{
      this.state.failed=e instanceof ReviewError?e.message:'Sandbox unavailable. Check Docker Desktop, the local runner image and the project imports.';
    }).finally(async()=>{
      clearInterval(this.lifetime);
      this.closed=true;
      this.state.phase='Closed';
      if(this.folder)await rm(this.folder,{recursive:true,force:true,maxRetries:3}).catch(()=>{this.state.failed='Temporary files could not be removed.';});
    });
    return {id:this.id};
  }
  get finished(){return this.closed;}
  poll(after:number){
    this.last=Date.now();
    return {...this.state,frame:this.state.frame&&this.state.frame.seq>after?this.state.frame:undefined};
  }
  async command({key,index,ticks}:z.infer<typeof control>){
    const current=this.state.frame;
    if(this.closed||!current||current.ack!==this.serial)throw new ConflictException('Wait for the next frame.');
    if(key==='action'&&(index===undefined||!this.setup.plan.actions[index]))throw new BadRequestException();
    if(viewKeys.some(v=>v===key)&&!current.camera)throw new BadRequestException();
    const id=++this.serial;
    const file=join(this.folder,'control/input.json');
    try{
      await writeFile(file+'.new',JSON.stringify({id,key,index,ticks}),{flag:'wx'});
      await rename(file+'.new',file);
    }catch{this.stop();throw new ConflictException('Session ended.');}
    return {ack:id};
  }
  stop(){
    if(this.cancel.signal.aborted)return;
    this.cancel.abort();
    if(this.child){
      const child=this.child;
      execFile(docker,[...context,'rm','-f','pd-view-'+this.id],{timeout:15000,env},()=>child.kill());
    }
  }
  private line(s:string){
    if(s==='PD_READY'){this.ready=true;this.state.phase='Starting Godot';return;}
    if(!this.ready){
      const m=s.match(/\[\s*(\d+)%\].{0,40}reimport/);
      if(m){
        this.lastProgress=Math.max(this.lastProgress,Math.min(100,Number(m[1])));
        this.state.phase='Importing · '+this.lastProgress+'%';
      }
    }
    if(!this.ready||!s.startsWith('PD_FRAME '))return;
    try{
      const value:Frame=frame.parse(JSON.parse(s.slice(9)));
      if(value.seq<=(this.state.frame?.seq??0)||value.ack>this.serial)return;
      this.state.frame=value;
      this.state.phase=value.running?'Playing':'Paused';
    }catch{/* Ignore untrusted log output. */}
  }
  private async run(){
    const signal=this.cancel.signal;
    await new Promise<void>((ok,fail)=>execFile(docker,[...context,'image','inspect',image,'--format','{{.Id}}'],{env,timeout:12000},(err,stdout)=>{
      if(err||stdout.trim()!==image)fail(new ReviewError('Start Docker Desktop and install the tested offline Godot image.'));else ok();
    }));
    signal.throwIfAborted();
    this.folder=await mkdtemp('/private/tmp/prop-dragon-review-');
    const dir=join(this.folder,'game'),control=join(this.folder,'control');
    await mkdir(dir);await mkdir(control);
    const {plan,driver,proof}=this.setup;
    await stage(this.root,dir,signal,new Set(this.setup.omit));
    if(await sha(join(dir,plan.model.slice(6)))!==plan.source||proof&&!await matches(dir,proof))
      throw new ReviewError('The model or controller changed. Rescan before running.');
    const config=join(dir,'project.godot');
    const settings=(await readFile(config,'utf8')).replace(/^textures\/vram_compression\/import_(etc2_astc|s3tc_bptc)=.*$/gm,'');
    await writeFile(config,settings+'\n[rendering]\ntextures/vram_compression/import_etc2_astc=false\ntextures/vram_compression/import_s3tc_bptc=true\n');
    await mkdir(join(dir,'__copper'));
    await copyFile(join(process.cwd(),'tools/model-sandbox/inspect.gd'),join(dir,'__copper/runner.gd'));
    if(await sha(join(dir,'__copper/runner.gd'))!==this.setup.proposal.runnerHash)
      throw new ReviewError('The local runner changed. Review the new plan.');
    if(driver)await writeFile(join(dir,'__copper/adapter.gd'),driver);
    await writeFile(join(control,'plan.json'),JSON.stringify(plan));
    signal.throwIfAborted();
    this.state.phase='Importing project';
    await new Promise<void>((ok,fail)=>{
      const child=this.child=spawn(docker,containerArgs(this.id,this.folder),{env,stdio:['ignore','pipe','pipe']});
      child.stdout.setEncoding('utf8').on('data',(data:string)=>{
        this.lines+=data;
        if(this.lines.length>2000000){this.stop();return;}
        const rows=this.lines.split(/[\r\n]/);
        this.lines=rows.pop()!;
        for(const row of rows)this.line(row);
      });
      child.stderr.setEncoding('utf8').on('data',(s:string)=>{
        if(!this.ready)for(const line of s.split(/[\r\n]/))if(line.includes('reimport'))this.line(line);
        this.state.warnings+=(s.match(/(?:^|\n)(?:ERROR|SCRIPT ERROR|WARNING):/g)??[]).length;
      });
      child.once('error',fail);
      child.once('close',code=>{
        this.child=undefined;
        if(signal.aborted||code===0&&this.state.frame)ok();
        else fail(new ReviewError(code===137?'Godot was stopped. Check Docker memory and project size.':'Godot could not load the selected scene or model. Check the imports and try another placement.'));
      });
    });
  }
}
@Controller('api/copper/sandbox')
export class SandboxController implements OnApplicationShutdown{
  private active?:SandboxRun;
  constructor(private readonly catalog:Catalog){}
  private lookup(id:string){
    if(!this.active||this.active.id!==id)throw new NotFoundException();
    return this.active;
  }
  private async setup(t:z.infer<typeof target>){
    const doc=this.catalog.get(t.project);
    const asset=doc?.assets.find(a=>a.id===t.asset&&a.kind==='model'&&a.path.toLowerCase().endsWith('.glb'));
    if(!doc||!asset||this.catalog.failures.has(t.project))throw new NotFoundException('Rescan the selected game.');
    const root=gameRoot(t.project);
    const setup=await propose(root,asset,t.mode,t.index,doc.revision,doc.game?.bindings).catch(e=>{
      throw new BadRequestException(e instanceof ReviewError?e.message:'Cannot read the selected model or game folder. Refresh the asset library and try again.');
    });
    return {root,setup};
  }
  @Post('plan')async plan(@Body() body:unknown){return (await this.setup(parse(target,body))).setup.proposal;}
  @Post('start')async begin(@Body() body:unknown){
    const input=parse(start,body);
    const {root,setup}=await this.setup(input);
    const p=setup.proposal;
    if(p.revision!==input.revision||p.source!==input.source||p.suite!==input.suite||p.scenario!==input.scenario)
      throw new ConflictException('The project or suite changed. Review the new plan.');
    if(this.active&&!this.active.finished)throw new ConflictException('Close the running sandbox first.');
    this.active=new SandboxRun(root,setup);
    return this.active.start();
  }
  @Post('status')report(@Body() body:unknown){
    const q=parse(session.extend({after:z.number().int().nonnegative()}),body);
    return this.lookup(q.id).poll(q.after);
  }
  @Post('command')action(@Body() body:unknown){const q=parse(control,body);return this.lookup(q.id).command(q);}
  @Post('stop')async end(@Body() body:unknown){
    const run=this.lookup(parse(session,body).id);
    run.stop();await run.done;
    if(this.active===run)this.active=undefined;
    return {stopped:true};
  }
  async onApplicationShutdown(){this.active?.stop();await this.active?.done;}
}
