import {gameRoot,jobs} from './paths';
import {BadRequestException, Body, Injectable, ConflictException, Controller, Get, NotFoundException, OnApplicationShutdown, OnModuleInit, Param, Post, Query, Req, Res} from '@nestjs/common';
import type {Request,Response} from 'express';
import {Pool} from 'pg';
import {randomUUID,createHash} from 'node:crypto';
import {Meter,type MeterScope} from './usage';
import {OfflineBlender,RevisionNeeded,type BlenderExecutor} from './blender';
import {splitEdits,modelingChecks,type Evidence} from './modeling';
import {join} from 'node:path';
import {Catalog, sampleRoot} from './catalog';
import {assetFile,serveMedia} from './media';
import {route} from './providers';
import {Artist,discuss,CopperError,plan,verdict,configured} from './artist';
import {describeGLB, editGLB} from './glb';
import {runLoop,compareMetrics,type Attempt,type Metrics} from './review-loop';
import {z} from 'zod';
import {offer,measure,selection,type Lod} from './lod';
import {levels,profileMesh,type Profile} from './reduction';
import {difference,type Differences} from './render-diff';
import {optimizationDecision,type OptimizationCheck} from './optimization-check';

export const releaseSummary=z.string().max(210).refine(s=>!/[\p{Cc}\p{Cs}]|sk-(?:proj-)?[\w-]{18,}|-----BEGIN .*PRIVATE KEY-----/iu.test(s)).optional();
const request=z.object({release:releaseSummary,fromThread:z.boolean().optional(),optimization:z.boolean().optional(),prompt:z.string().trim().min(1).max(1600),slots:z.number().int().min(1).max(2),version:z.string().max(100)}).strict();
const decision=z.object({index:z.number().int().min(1).max(3),decision:z.enum(['approved','rejected'])}).strict();
type Scope={project:string;asset:string};
type Draft=Attempt&{profile?:Profile;regression?:OptimizationCheck;diff?:Differences;mode?:'blender';proof?:Evidence;trianglesAdded?:number;digest?:string;nativeDigest?:string;decision?:'approved'|'rejected'};
type Job=Scope&z.infer<typeof request>&{
  id:string;assetName:string;created:string;phase:'working'|'done'|'failed'|'cancelled';step:string;message:string;
  installation?:{digest:string;status:string;expires:number;plan:{source:string;benchmark:string;original:string;take:number;candidate:string}};
  lod?:Lod;baseline?:Profile;digest:string;uses:string[];attempts:Draft[];hasOriginal:boolean;
};
const ready=(take?:Draft):take is Draft=>!!(take?.accepted&&take.safe&&take.review.decision==='ready');
const root=jobs;
const hash=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
const readInput=<T>(schema:z.ZodType<T>,body:unknown)=>{
  const parsed=schema.safeParse(body);
  if(!parsed.success)throw new BadRequestException('Invalid studio request.');
  return parsed.data;
};
const safeText=(text:string)=>text.slice(0,1200).replace(/[\x00-\x08]/g,'');
const metricSummary=(m:Metrics)=>({meshes:m.meshes,triangles:m.triangles,bones:m.bones,clips:m.clips.length,
  vertices:m.vertices,packedImages:m.packedImages,coverage:m.coverage,clipped:m.clipped,visible:m.visible});

export function stopReview(job:Pick<Job,'attempts'|'step'|'phase'>,cancelled:boolean,error:unknown){
  const good=job.attempts.filter(ready).length;
  const message=error instanceof CopperError||error instanceof ConflictException?error.message:'Could not complete this model review. The game is unchanged.';
  job.phase=cancelled?'cancelled':good?'done':'failed';
  job.step=cancelled?'Cancelled':good?good+' ready. Review stopped early. '+message:message;
}

@Injectable()
export class Copper implements OnModuleInit,OnApplicationShutdown {
  private db=new Pool({max:4,connectionTimeoutMillis:5000});
  private meter=new Meter(this.db);
  private artist=new Artist(this.meter);
  private blender:BlenderExecutor=new OfflineBlender(this.meter);
  private active?:{job:Job;abort:AbortController;work?:Promise<void>};
  constructor(private catalog:Catalog){
    this.db.on('error',()=>console.error('Copper database disconnected.'));
  }
  async onModuleInit(){
    await this.db.query(`CREATE TABLE IF NOT EXISTS copper_runs(
      id text PRIMARY KEY, project text NOT NULL, asset text NOT NULL, created timestamptz DEFAULT now(), job jsonb NOT NULL);
      CREATE INDEX IF NOT EXISTS copper_history ON copper_runs(project,asset,created DESC);
      CREATE TABLE IF NOT EXISTS copper_budget(month text PRIMARY KEY,amount bigint NOT NULL);
      UPDATE copper_runs SET job=job||'{"phase":"failed","step":"Interrupted during restart. Submit again to resume with a fresh review."}'::jsonb
        WHERE job->>'phase'='working'`);
    await this.db.query(`UPDATE copper_runs SET job=jsonb_set(job,'{lod,status}','"failed"')
      WHERE job->'lod'->>'status'='running'`);
    await this.meter.init();
  }
  async onApplicationShutdown(){
    this.active?.abort.abort();
    this.localReview?.abort();
    await this.active?.work;
    await this.db.end();
  }
  private asset(scope:Scope){
    const a=this.catalog.get(scope.project)?.assets.find(a=>a.id===scope.asset);
    if(!a||a.kind!=='model'||this.catalog.failures.has(scope.project))throw new NotFoundException('Model unavailable.');
    return a;
  }
  private async source(scope:Scope,version:string){
    const asset=this.asset(scope);
    if(String(asset.version??asset.mtime)!==version)throw new ConflictException('The model changed. Reopen the latest version.');
    const {fd,size}=await assetFile(scope.project==='workshop'?sampleRoot:gameRoot(scope.project),asset.path)
      .catch(()=>{throw new ConflictException('Cannot reopen the source safely.');});
    try{
      if(size>64*1024*1024)throw new CopperError('Use a GLB under 64 MiB for a Copper draft.');
      const bytes=await fd.readFile();
      if(bytes.length!==size)throw new CopperError('The source changed while reading.');
      return bytes;
    }finally{await fd.close();}
  }
  private localReview?:AbortController;
  async localCopy(scope:Scope,body:unknown,res:Response){
    const {version,digest}=readInput(z.object({version:z.string().max(200),digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),body);
    if(this.localReview)throw new ConflictException('Finish the other local comparison first.');
    const stop=this.localReview=new AbortController();
    const closed=()=>stop.abort();
    res.once('close',closed);
    try{
      const original=await this.source(scope,version);
      if(hash(original)!==digest)throw new ConflictException('The source changed. Reopen the model.');
      const result=await profileMesh(original,levels[0].ratio,stop.signal)
        .catch(()=>{throw new BadRequestException('Choose a static single-mesh GLB or bring your own copy.');});
      if(!result.bytes||result.bytes.length>=original.length)throw new ConflictException('No smaller copy available.');
      res.type('model/gltf-binary').send(Buffer.from(result.bytes));
    }finally{
      res.off('close',closed);
      this.localReview=undefined;
    }
  }
  private async persist(job:Job){
    await this.db.query(`INSERT INTO copper_runs(id,project,asset,job) VALUES($1,$2,$3,$4::jsonb)
      ON CONFLICT(id) DO UPDATE SET job=EXCLUDED.job`,[job.id,job.project,job.asset,JSON.stringify(job)]);
  }
  private async history(s:Scope,limit=12){
    return (await this.db.query<{job:Job}>('SELECT job FROM copper_runs WHERE project=$1 AND asset=$2 AND NOT (job ? \'type\') ORDER BY created DESC LIMIT $3',[s.project,s.asset,limit])).rows.map(r=>r.job);
  }
  private async find(s:Scope,id:string){
    this.asset(s);
    const job=(await this.db.query<{job:Job}>('SELECT job FROM copper_runs WHERE project=$1 AND asset=$2 AND id=$3',[s.project,s.asset,id])).rows[0]?.job;
    if(!job)throw new NotFoundException();
    return job;
  }

  async state(s:Scope,include?:string){
    const asset=this.asset(s),runs=await this.history(s);
    if(include&&z.string().uuid().safeParse(include).success&&!runs.some(r=>r.id===include)){
      const old=await this.db.query<{job:Job}>("SELECT job FROM copper_runs WHERE project=$1 AND asset=$2 AND id=$3 AND NOT(job ? 'type')",[s.project,s.asset,include]);
      if(old.rows[0])runs.push(old.rows[0].job);
    }
    return {runs:runs.map(job=>({...job,proposal:offer(job,asset)})),uses:asset.uses,version:String(asset.version??asset.mtime),busy:!!this.active,usage:await this.artist.usage(s.project)};
  }

  async start(s:Scope,body:unknown){
    const spec=readInput(request,body);
    const a=this.asset(s);
    if(!configured)throw new BadRequestException('No OpenAI key configured.');
    if(String(a.version??a.mtime)!==spec.version)throw new ConflictException('Asset changed. Refresh the model.');
    if(this.active)throw new ConflictException('Copper is already reviewing a model. Wait for that job to finish.');
    if(/sk-(?:proj-)?[a-zA-Z0-9_-]{22,}|-----BEGIN .*PRIVATE KEY-----/.test(spec.prompt))throw new BadRequestException('Remove credentials from the request.');
    const job:Job={project:s.project,asset:s.asset,assetName:a.name,...spec,id:randomUUID(),created:new Date().toISOString(),
      phase:'working',message:'',step:'Checking the original',attempts:[],uses:[...a.uses],digest:'',hasOriginal:false};
    const current:{job:Job;abort:AbortController;work?:Promise<void>}={job,abort:new AbortController()};
    this.active=current;
    try{await this.persist(job);}catch(e){this.active=undefined;throw e;}
    current.work=this.process(job,current.abort.signal).catch(()=>console.error('Copper could not save a job.'))
      .finally(()=>{this.active=undefined;});
    return {id:job.id};
  }

  async benchmark(p:Scope&{id:string},body:unknown){
    const {bias}=readInput(z.object({bias:z.number().min(.01).max(128)}).strict(),body);
    const job=await this.find(p,p.id);
    if(['pending','approved'].includes(job.installation?.status??''))throw new ConflictException('Finish or decline the staged installation before measuring again.');
    if(!offer(job,this.asset(p))||hash(await this.source(job,job.version))!==job.digest)
      throw new ConflictException('Use a current set of three passing, unrejected reductions.');
    if(this.active)throw new ConflictException('Copper is busy.');
    const current:{job:Job;abort:AbortController;work?:Promise<void>}={job,abort:new AbortController()};
    this.active=current;
    const lod:Lod={at:new Date().toISOString(),status:'running',bias};
    try{
      const saved=await this.db.query("UPDATE copper_runs SET job=jsonb_set(job,'{lod}',$1::jsonb) WHERE id=$2 AND job=$3::jsonb",
        [JSON.stringify(lod),job.id,JSON.stringify(job)]);
      if(!saved.rowCount)throw new ConflictException('Review changed. Refresh before benchmarking.');
    }catch(e){this.active=undefined;throw e;}
    const run=async()=>{
      await this.measureLod(job,lod,current.abort.signal);
      // Never replace decisions made while the renderer was working.
      await this.db.query("UPDATE copper_runs SET job=jsonb_set(job,'{lod}',$1::jsonb) WHERE id=$2 AND job->'lod'->>'at'=$3",
        [JSON.stringify(lod),job.id,lod.at]);
    };
    current.work=run().catch(()=>console.error('Could not save benchmark.')).finally(()=>{this.active=undefined;});
    return {id:job.id};
  }

  private async measureLod(job:Job,lod:Lod,signal:AbortSignal){
    try{
      signal.throwIfAborted();
      const finish=await this.meter.begin({id:job.id,project:job.project,asset:job.asset,pass:0,retry:false},'benchmark');
      try{
        lod.result=await measure(job,lod.bias,signal);
        lod.status='done';
        lod.recommendation=selection(lod.result).recommendation;
      }finally{await finish(lod.result?'success':signal.aborted?'cancelled':'failed');}
    }catch(e){
      lod.status='failed';
      lod.message=signal.aborted?'Benchmark cancelled.':e instanceof CopperError?e.message:'Could not validate Godot results.';
    }
  }

  private async optimizeLod(job:Job,signal:AbortSignal){
    const proposal=offer({...job,phase:'done'},this.asset(job));
    if(!proposal){
      job.step+='. Benchmark skipped. Three passing, current levels are required.';
      return;
    }
    if(hash(await this.source(job,job.version))!==job.digest)throw new ConflictException('The original changed before benchmarking.');
    const lod:Lod={status:'running',bias:proposal.bias,at:new Date().toISOString()};
    job.lod=lod;
    job.step='Benchmarking the original, Godot automatic LOD and three custom levels';
    await this.persist(job);
    await this.measureLod(job,lod,signal);
    signal.throwIfAborted();
    if(!lod.result||lod.status==='failed'){job.step=lod.message||'Godot benchmark failed.';return;}
    if(hash(await this.source(job,job.version))!==job.digest)throw new ConflictException('The source changed during the test. Results refer to the previous version.');
    const {rows}=selection(lod.result);
    job.step='Comparing the measured frame times with visual review notes';
    await this.persist(job);
    try{
      const context={topic:'Optimize',asset:job.assetName,release:job.release,
        question:'Recommend the best practical Godot LOD setup for this model in 120 words or fewer. Use the measured fastest per band as a starting point. Consider p95, small differences, extra memory, visual compromises and implementation complexity. Give a concrete choice at each distance. Distinguish auto bias 1 on the original from the custom-only selector. The sampled widths are not measured switch points. Flag limits and the next validation. No table. No approvals or game changes.',
        scope:'One imported mesh, synchronized native Mac GPU frames, milliseconds. No gameplay or target-device FPS measurements.',
        godot:{adapter:lod.result.adapter,frames:lod.result.frames,baselineBias:lod.bias,rows},
        linkedCopies:proposal.hints.some(h=>h.shared),
        reviews:job.attempts.map(t=>({level:t.idea.title,visual:t.review.critique.slice(0,480),
          outlineChangePercent:[t.diff?.front.outline,t.diff?.side.outline]}))};
      const advice=await this.artist.ask(discuss,context,[],signal,{id:job.id,project:job.project,asset:job.asset,pass:4,retry:false});
      if(!advice.reply.trim())throw new CopperError('Empty recommendation.');
      lod.analysis=advice.reply.trim();lod.provider=route('performance').name;
      job.step='Godot benchmark and LOD recommendation ready. Review all three candidates.';
    }catch(e){
      signal.throwIfAborted();
      lod.message=e instanceof CopperError?e.message:'Could not prepare a written recommendation.';
      job.step='Benchmark ready. '+lod.message;
    }
  }

  async script(p:Scope&{id:string},res:Response){
    const job=await this.find(p,p.id);
    if(!offer(job,this.asset(p))||job.lod?.status!=='done')throw new NotFoundException();
    return res.download(join(process.cwd(),'workers/godot/lod.gd'),'copper_lod.gd');
  }

  cancel(p:Scope&{id:string}){
    const active=this.active;
    if(!active||active.job.id!==p.id||active.job.project!==p.project||active.job.asset!==p.asset)throw new ConflictException('This job is no longer running.');
    active.abort.abort();
    return {stopping:true};
  }

  async install(p:Scope&{id:string},body:unknown){
    const {digest,decision}=readInput(z.object({digest:z.string().regex(/^[a-f0-9]{64}$/),decision:z.enum(['approved','declined'])}).strict(),body);
    const job=await this.find(p,p.id), ticket=job.installation;
    if((process.env.COPPER_DEPLOYMENT||'self-hosted')!=='self-hosted'||!ticket||ticket.status!=='pending'||ticket.digest!==digest)
      throw new ConflictException('This installation is no longer available.');
    const before=JSON.stringify(job);
    if(decision==='approved'){
      const plan=ticket.plan,asset=this.asset(p),take=job.attempts.find(t=>t.index===plan.take);
      // A moved project can change file identifiers. Rebind only inside
      // this compare-and-swap, after checking the path, bytes and uses.
      const version=String(asset.version??asset.mtime);
      if(ticket.expires<=Date.now()||!offer({...job,version},asset)||job.lod?.status!=='done'||!job.lod.result||
        job.lod.at!==plan.benchmark||asset.path!==plan.source||job.digest!==plan.original||
        !ready(take)||!take.digest||take.digest!==plan.candidate||take.decision==='rejected'||
        JSON.stringify(asset.uses)!==JSON.stringify(job.uses)||
        hash(await this.source(job,version))!==job.digest||
        await this.digest(join(root,job.id,'take-'+take.index),'model.glb')!==take.digest)
        throw new ConflictException('Installation expired or inputs changed. Stage a fresh comparison.');
      job.version=version;
    }
    ticket.status=decision;
    const result=await this.db.query('UPDATE copper_runs SET job=$1::jsonb WHERE id=$2 AND job=$3::jsonb',[JSON.stringify(job),job.id,before]);
    if(!result.rowCount)throw new ConflictException('Review changed. Refresh before installing.');
    return {status:decision};
  }

  async decide(p:Scope&{id:string},body:unknown){
    const choice=readInput(decision,body);
    const job=await this.find(p,p.id);
    const take=job.attempts.find(t=>t.index===choice.index);
    if(job.phase!=='done'||!ready(take)||take.decision)throw new ConflictException('Only reviewed, undecided candidates are eligible.');
    if(choice.decision==='rejected'&&job.installation&&['pending','approved','installed'].includes(job.installation.status))
      throw new ConflictException('Decline or undo the game installation before rejecting a candidate.');
    const before=JSON.stringify(job);
    if(choice.decision==='approved'){
      if(hash(await this.source(job,job.version))!==job.digest||JSON.stringify(this.asset(job).uses)!==JSON.stringify(job.uses))
        throw new ConflictException('The source or its uses have changed. Request a fresh review.');
      const dir=join(root,job.id,'take-'+take.index);
      if(await this.digest(dir,take.mode==='blender'?'output.glb':'model.glb')!==take.digest)throw new ConflictException('The draft changed.');
      // Early GLB-only reviews cannot grant a Blender download retroactively.
      if(take.nativeDigest && await this.digest(dir,'model.blend')!==take.nativeDigest)
        throw new ConflictException('The Blender draft changed.');
    }
    take.decision=choice.decision;
    const result=await this.db.query('UPDATE copper_runs SET job=$1::jsonb WHERE id=$2 AND job=$3::jsonb',[JSON.stringify(job),job.id,before]);
    if(!result.rowCount)throw new ConflictException('Review changed. Refresh before deciding.');
    return {decision:take.decision};
  }

  private async digest(dir:string,file:string){
    const {fd}=await assetFile(dir,file).catch(()=>{throw new ConflictException('The draft file is unavailable.');});
    try{return hash(await fd.readFile());}finally{await fd.close();}
  }

  async file(p:Scope&{id:string;folder:string;file:string},req:Request,res:Response){
    const job=await this.find(p,p.id);
    const take=job.attempts.find(t=>'take-'+t.index===p.folder);
    const original=p.folder==='original'&&job.hasOriginal;
    const compared=job.optimization&&take?.diff&&job.phase==='done';
    if(!original && !compared && !(job.phase==='done'&&ready(take)))throw new NotFoundException();
    let expected:string|undefined;
    if(!['front.png','side.png'].includes(p.file)&&!(compared&&['front-diff.png','side-diff.png'].includes(p.file))){
      if(!['model.blend','model.glb'].includes(p.file)||!ready(take)||take.decision!=='approved')throw new NotFoundException();
      expected=p.file==='model.glb'?take.digest:take.nativeDigest;
      if(!expected)throw new NotFoundException();
      res.attachment('Copper-'+job.id.slice(0,8)+'-'+take.index+p.file.slice(5));
    }
    const file=p.file==='model.glb'&&take?.mode==='blender'?'output.glb':p.file;
    return serveMedia(join(root,job.id,p.folder),file,req,res,expected);
  }

  private async process(job:Job,signal:AbortSignal){
    const step=async(label:string)=>{signal.throwIfAborted();job.step=label;await this.persist(job);};
    try{
      const source=await this.source(job,job.version);
      job.digest=hash(source);
      let meta;
      try{meta=describeGLB(source);}catch{throw new CopperError('Use a self-contained GLB without sparse data, compression or unsupported extensions.');}
      const original=join(root,job.id,'original');
      if(job.optimization){
        await step('Measuring source geometry and timing the local preview');
        job.baseline=(await profileMesh(source,1,signal).catch(()=>{
          throw new CopperError('Optimize needs one static indexed triangle primitive with packed float attributes, no rig, morphs or animation and at most 900k vertices and 1.5M triangles.');
        })).profile;
      }
      await step('Rendering the original from two angles');
      const initial:MeterScope={id:job.id,project:job.project,asset:job.asset,pass:0,retry:false};
      const baseline=await this.blender.run({folder:original,comparison:job.optimization,bytes:source,edits:[],scope:initial},signal);
      // Bound large inventories and leave room for a complete revision in the prompt.
      const inv=baseline.inventory;
      const inventory=inv?{center:inv.center,size:inv.size,armatures:inv.armatures,
        meshes:inv.meshes.slice(0,24),bones:inv.bones.slice(0,24),regions:inv.regions?.slice(0,18),
        blenderMaterials:baseline.materials.slice(0,50)}:undefined;
      if(!baseline.visible||baseline.clipped)throw new CopperError('The original render is blank or clipped. Check the asset framing.');
      job.hasOriginal=true;
      if(job.optimization&&job.baseline){
        const base=job.baseline;
        if(base.uniqueFaces!==baseline.triangles||base.vertices!==baseline.vertices||baseline.bones||baseline.clips.length)
          throw new CopperError('Blender source counts differ. Cannot compare this model safely.');
        job.message='I’ll reduce the original independently for close, medium and distant views. Each version keeps the original textures and material.';
        for(const [i,level] of levels.entries()){
          const index=i+1,folder=join(root,job.id,'take-'+index),scope={...initial,pass:index};
          await step(level.title+' · Reducing geometry and benchmarking the preview');
          const {profile,bytes,regression}=await profileMesh(source,level.ratio,signal).catch(()=>{
            throw new CopperError('No further reduction within the mesh constraints.');
          });
          if(!bytes||job.attempts.some(t=>t.profile?.triangles===profile.triangles))continue;
          const edited=Buffer.from(bytes);
          await step(level.title+' · Rendering matched Blender views');
          const result=await this.blender.run({folder,bytes:edited,comparison:true,edits:[],scope},signal);
          const checks=compareMetrics({...baseline,triangles:profile.uniqueFaces,vertices:profile.vertices},result);
          if(!checks.safe||profile.triangles>=base.triangles||profile.geometry>=base.geometry)
            throw new CopperError('Reduced mesh failed comparison checks. '+(checks.safe?'No geometry savings.':checks.reason));
          await step(level.title+' · Comparing outlines and reviewing details');
          const diff={front:await difference(original,folder,'front'),side:await difference(original,folder,'side')};
          const {safe,reason}=optimizationDecision(Math.max(diff.front.outline,diff.side.outline),regression);
          const review=safe?await this.artist.ask(verdict,{request:'Evaluate this intentional geometry reduction for '+['close','medium','distant'][i]+' views. No further edits. The second angle is a three-quarter view.',
            brief:job.prompt,release:job.release,original:base,candidate:profile,checks:{safe,reason},outlineChangePercent:[diff.front.outline,diff.side.outline]},
            [original,folder],signal,scope):{decision:'stop' as const,critique:'Automatic checks stopped this reduction before artist review.',revision:{title:level.title,edits:[]}};
          signal.throwIfAborted();
          job.attempts.push({index,profile,diff,regression,idea:{title:level.title,edits:[]},review,safe,reason,accepted:safe&&review.decision==='ready',
            digest:hash(edited),nativeDigest:await this.digest(folder,'model.blend')});
          await this.persist(job);
        }
        signal.throwIfAborted();
        job.step=job.attempts.filter(ready).length+' of '+job.attempts.length+' reductions ready for review';
        if(job.fromThread)await this.optimizeLod(job,signal);
        signal.throwIfAborted();
        job.phase='done';
        await this.persist(job);
        return;
      }
      await step('Planning edits from the original and your brief');
      const history=(await this.history(job,5)).filter(h=>h.id!==job.id&&h.digest===job.digest&&h.phase==='done').slice(0,3)
        .map(h=>({request:h.prompt.slice(0,400),reply:h.message.slice(0,300),candidates:h.attempts.filter(t=>t.accepted).map(t=>({idea:t.idea,decision:t.decision??'pending'}))}));
      const context={request:job.prompt,release:job.release,numberOfIdeas:job.slots,asset:this.asset(job).name.slice(0,160),metadata:meta,inventory,
        useCount:job.uses.length,uses:job.uses.slice(0,5).map(u=>u.slice(0,200)),previousNewestFirst:history};
      const proposal=await this.artist.ask(plan,context,[original],signal,initial);
      job.message=safeText(proposal.message);
      const staged=new Map<number,Partial<Draft>>();
      await runLoop(proposal.ideas.slice(0,job.slots),job.slots,async(idea,index,retry)=>{
        const folder=join(root,job.id,'take-'+index),scope={...initial,pass:index,retry};
        const previous=job.attempts.map(t=>t.review.critique.slice(0,360));
        const brief={request:job.prompt,release:job.release,asset:context.asset,metadata:meta,inventory,idea,
          original:metricSummary(baseline),previous};
        const revise=async(reason:string)=>{
          await step('Pass '+index+' · Checking how to correct the draft');
          const checks={safe:false,reason};
          const review=await this.artist.ask(verdict,{...brief,checks,candidate:null},[original],signal,scope);
          return {...checks,review};
        };
        await step('Pass '+index+' · Modeling and rendering '+idea.title.slice(0,80));
        let edited,ops;
        try{
          const {glb,blender}=splitEdits(idea.edits,baseline);
          ops=blender;
          edited=glb.length?editGLB(source,glb):source;
        }catch(e){
          return revise(e instanceof Error&&!(e instanceof z.ZodError)?e.message.slice(0,200):'Unsupported edit format.');
        }
        let result;
        try{result=await this.blender.run({folder,bytes:edited,edits:ops,scope},signal);}
        catch(error){
          if(error instanceof RevisionNeeded)return revise(error.message);
          throw error;
        }
        const checks=ops.length?modelingChecks(baseline,result,ops):compareMetrics(baseline,result);
        staged.set(index,{digest:ops.length?result.outputSha256:hash(edited),nativeDigest:await this.digest(folder,'model.blend'),
          ...(ops.length?{mode:'blender' as const,proof:result.verification,trianglesAdded:result.triangles-baseline.triangles}:{})});
        await step('Pass '+index+' · Reviewing both views and checking the rig');
        const review=await this.artist.ask(verdict,{...brief,checks,candidate:metricSummary(result),
          verification:result.verification},[original,folder],signal,scope);
        return {...checks,review};
      },async a=>{job.attempts.push({...a,...staged.get(a.index)});await this.persist(job);},signal);
      signal.throwIfAborted();
      const n=job.attempts.filter(t=>t.accepted).length;
      job.phase='done';
      job.step=n?n+' ready for review':proposal.ideas.length?'No candidate passed review':'Reply';
    }catch(e){
      if(job.lod?.status==='running'){job.lod.status='failed';job.lod.message=signal.aborted?'Cancelled':'Benchmark interrupted.';}
      stopReview(job,signal.aborted,e);
    }
    await this.persist(job);
  }
}

@Controller('api/copper/:project/:asset')
export class CopperController {
  constructor(private jobs:Copper){}
  @Get()
  state(@Param() s:Scope,@Query("include") include?:string){return this.jobs.state(s,include);}
  @Post()
  start(@Param() s:Scope,@Body() body:unknown){return this.jobs.start(s,body);}
  @Post('local-copy')
  copy(@Param() s:Scope,@Body() body:unknown,@Res() res:Response){return this.jobs.localCopy(s,body,res);}
  @Post(':id/benchmark')
  benchmark(@Param() p:Scope&{id:string},@Body() body:unknown){return this.jobs.benchmark(p,body);}
  @Get(':id/lod-script')
  script(@Param() p:Scope&{id:string},@Res() res:Response){return this.jobs.script(p,res);}
  @Post(':id/cancel')
  cancel(@Param() p:Scope&{id:string}){return this.jobs.cancel(p);}
  @Post(':id/install')
  install(@Param() p:Scope&{id:string},@Body() body:unknown){return this.jobs.install(p,body);}
  @Post(':id/decision')
  decide(@Param() p:Scope&{id:string},@Body() body:unknown){return this.jobs.decide(p,body);}
  @Get(':id/:folder/:file')
  file(@Param() p:Scope&{id:string;folder:string;file:string},@Req() req:Request,@Res() res:Response){return this.jobs.file(p,req,res);}
}
