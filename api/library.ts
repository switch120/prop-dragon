import {specialistNotes} from './sandbox-copper';
import {motionContext} from './motion-advice';
import {samePlaySettings} from './play-settings';
import {comparison,readRun,runPage,metrics} from './game-runs';
import {optimizationList,optimizationMedia} from './optimization';
import {preparedPair} from './review-set';
import {desktop,gameRoot,nativeProjects} from './paths';
import {findings} from './finding-queue';
import {checkLedger,desktopChange,projectID,record} from './check-ledger';
import type {Request,Response} from 'express';
import {FeedbackSync} from './feedback-sync';
import {Copper,releaseSummary} from './copper';
import {optimizeTarget} from './intent';
import {mentions,notice,threadTurn,type Entry} from './threads';
import {Controller,Req,Res,Header,StreamableFile,Query,Body,Param,Get,Post,NotFoundException,ConflictException,BadRequestException,OnModuleInit,OnApplicationShutdown} from '@nestjs/common';
import {randomUUID,createHash} from 'node:crypto';
import {Pool} from 'pg';
import {z} from 'zod';
import {route} from './providers';
import {Artist,labels,slots,discuss,configured,CopperError} from './artist';
import {Meter} from './usage';
import {Catalog} from './catalog';
import type {Asset} from './scan';
import {localTags} from './discovery';

const version=(a:Asset)=>String(a.version??a.mtime);
const fingerprint=(a:Asset)=>createHash('sha256').update('v2/'+a.path+'/'+version(a)).digest('hex');
const sensitive=/sk-(?:proj-)?[\w-]{18,}|-----BEGIN .*PRIVATE KEY-----/i;
const topics=['Optimize','Add rigging','Add animation','Add sound','Discuss'] as const;
const projectContext=z.string().max(950).refine(s=>!sensitive.test(s)).optional();
const chat=z.object({context:projectContext,topic:z.enum(topics),version:z.string(),
  previous:z.array(z.object({question:z.string().max(350),reply:z.string().max(600)}).strict()).max(4).optional(),
  question:z.string().trim().min(1).max(1200)}).strict();

export function cleanTags(text:string,kind:string){
  return [...new Set(text.split('|').map(t=>t.trim().toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()))
    .filter(t=>/^[A-Z][a-zA-Z -]{1,23}$/.test(t) && (kind==='model'||t!=='Map') &&
      !/^(Rigged|Static|No Rig|Animated|Textured|Linked|Unlinked|Approved|Verified|Licensed|Other|Copyright|Free)$/i.test(t)))].slice(0,2);
}
export function labelInput(a:Asset){
  return a.kind+' '+(sensitive.test(a.path)?'Unnamed':a.path.split('/').slice(-3).join('/').slice(-96));
}

@Controller('api/copper/library')
export class LibraryController implements OnModuleInit,OnApplicationShutdown{
  private db=new Pool({max:3,connectionTimeoutMillis:5000});
  private artist=new Artist(new Meter(this.db));
  private stop=new AbortController();
  private running=new Map<string,Promise<void>>();
  private errors=new Map<string,string>();
  private answering=new Set<string>();
  constructor(private catalog:Catalog,private copper:Copper){this.db.on('error',()=>console.error('Tag store unavailable.'));}
  private feedback=new FeedbackSync(this.db);
  @Get(':project/plays')
  async playReports(@Param('project') project:string,@Query('before') before?:string){
    this.project(project);
    const page=await runPage(project,before);
    const saved=await this.db.query("SELECT DISTINCT ON (job->>'play') job->>'play' AS id,job->'data' AS data FROM copper_runs WHERE project=$1 AND job->>'type'='play' AND job->>'phase'='done' AND job->>'play'=ANY($2::text[]) ORDER BY job->>'play',created DESC",[project,page.rows.map(r=>r.id)]);
    const {provider,name}=route('discuss');
    return {...page,rows:page.rows.map(row=>({...row,metrics:metrics(row),analysis:saved.rows.find(v=>v.id===row.id)?.data})),
      provider:name,available:await provider.available()};
  }
  @Post(':project/plays/analyze')
  async analyzePlay(@Param('project') project:string,@Body() body:unknown){
    this.project(project);
    const parsed=comparison.safeParse(body);
    if(!parsed.success)throw new BadRequestException();
    const {id,baseline,provider}=parsed.data;
    if(provider!==route('discuss').name)throw new ConflictException('Provider changed. Reopen Run history.');
    const current=await readRun(project,id),prior=baseline?await readRun(project,baseline):undefined;
    if(current.outcome==='Interrupted'||prior&&(prior.start>=current.start||prior.outcome==='Interrupted'))
      throw new BadRequestException('Choose completed runs from this project.');
    if(prior&&!samePlaySettings(current,prior))
      throw new BadRequestException('Compare runs with matching play mode, preset, GPU profiling and engine settings.');
    const context={topic:'Game run',question:'Review these Godot play sessions. Summarize observed differences, likely risks and the next concrete test. FPS values are periodic engine samples, not frame times or a profiler. Flag short runs and uncertainty. Do not assume matching scenes, hardware, caps, or a CPU or GPU cause. Distinguish import from gameplay.',
      run:metrics(current),previous:prior?metrics(prior):undefined};
    return this.answer([project,'play',id],()=>this.metered(project,'project','Game run analysis','play',async run=>{
      try{
        const {reply}=await this.artist.ask(discuss,context,[],this.stop.signal,{project,asset:'project',id:run,pass:1,retry:false});
        return {reply,provider,baseline,baselineStart:prior?.start};
      }catch(e){throw new BadRequestException(e instanceof CopperError?e.message:'Copper could not analyze the run. Check usage before retrying.');}
    },{play:id}));
  }
  @Post(':project/feedback/list')
  async previews(@Param('project') project:string,@Body() keys:unknown){
    this.project(project);
    const rows=await this.feedback.list(project,keys);
    const {provider,name}=route('discuss');
    return {rows,provider:name,available:await provider.available()};
  }
  @Get(':project/feedback/approved/:key')
  @Header('Cache-Control','private, no-store')
  async approvedCopy(@Param() p:{project:string;key:string}){
    this.project(p.project);
    const [row]=await this.feedback.list(p.project,[p.key]);
    if(row?.decision!=='approved')throw new NotFoundException();
    return row;
  }
  @Post(':project/feedback/sync')
  async generate(@Param('project') project:string,@Body() input:unknown){
    return this.answer([project,'feedback'],()=>this.feedback.generate(project,()=>this.project(project),input,
      context=>this.metered(project,'project','Feedback sync','feedback',async id=>{
        try{
          const {reply}=await this.artist.ask(discuss,context,[],this.stop.signal,{project,asset:'project',id,pass:1,retry:false});
          return reply;
        }catch(e){throw new BadRequestException(e instanceof CopperError?e.message:'AI request failed. Check usage before retrying.');}
      })));
  }
  private async checks(id:string){
    if(!desktop||!nativeProjects().includes(id)||projectID(gameRoot(id))!==id)throw new NotFoundException();
    return checkLedger(desktop,gameRoot(id));
  }
  @Get(':project/checks')
  async checkState(@Param('project') id:string){
    const state=await (await this.checks(id)).read();
    return state??{ready:false,revision:'',choices:{}};
  }
  @Post(':project/checks')
  async changeCheck(@Param('project') id:string,@Body() input:unknown){
    const result=desktopChange.safeParse(input);
    if(!result.success)throw new BadRequestException();
    const action=result.data,store=await this.checks(id);
    const assets=this.project(id).assets;
    try{
      const pairs=action.op==='decision'&&action.disposition==='rejected'?(await optimizationList(id)).items:undefined;
      return await store.commit(action.revision,choices=>{
        const rows=findings(assets,choices);
        if(action.op==='initialize'){
          const keys=new Set(rows.map(f=>f.key));
          for(const {key,...value} of action.legacy)if(keys.has(key))choices[key]=value;
          return;
        }
        const f=rows.find(f=>f.key===action.key&&f.stamp===action.stamp);
        if(!f)throw Error();
        if(action.op==='priority')choices[f.key]={...choices[f.key],priority:action.priority??undefined};
        else{
          const pair=pairs&&preparedPair(f.a,pairs);
          if(pairs&&!pair)throw Error();
          record(choices,f,{disposition:action.disposition,source:pair?.source,candidate:pair?.digest});
        }
      },action.op==='initialize'?action.complete:undefined);
    }catch{throw new ConflictException('Refresh Checks and try again.');}
  }
  @Get(':project/feedback/optimizations')
  @Header('Cache-Control','private, no-store')
  optimizations(@Param('project') id:string){
    this.project(id);
    return optimizationList(id);
  }
  @Get(':project/feedback/optimizations/:digest/:side')
  optimization(@Param() p:{project:string;digest:string;side:string},@Req() req:Request,@Res() res:Response){
    this.project(p.project);
    res.setHeader('Cache-Control','private, no-store');
    return optimizationMedia(p.project,p.digest,p.side,req,res);
  }
  @Get(':project/feedback/:token/:side')
  @Header('Cache-Control','private, no-store')
  async media(@Param() p:{project:string;token:string;side:string}){
    this.project(p.project);
    const {bytes,type}=await this.feedback.media(p.project,p.token,p.side);
    return new StreamableFile(bytes,{type,length:bytes.length});
  }
  @Post(':project/feedback/:token/decision')
  async decide(@Param() p:{project:string;token:string},@Body() input:unknown){
    return this.feedback.decide(p.project,this.project(p.project),p.token,input);
  }
  async onModuleInit(){
    await this.feedback.init();
    await this.db.query(`CREATE TABLE IF NOT EXISTS asset_labels (
      project text NOT NULL, asset text NOT NULL, stamp text NOT NULL, tags text[] NOT NULL,
      PRIMARY KEY(project,asset))`);
  }
  async onApplicationShutdown(){
    this.stop.abort();await Promise.allSettled(this.running.values());await this.db.end();
  }
  private project(id:string){
    const doc=this.catalog.get(id);
    if(!doc||!doc.revision||this.catalog.failures.has(id))throw new NotFoundException();
    return doc;
  }
  // One controller owns all conversations in this installation. Claim the
  // scope before the first history read, through persistence of the reply.
  private async answer<T>(scope:string[],work:()=>Promise<T>){
    const key=JSON.stringify(scope);
    if(this.answering.has(key))throw new ConflictException('Copper is still answering.');
    this.answering.add(key);
    try{return await work();}
    finally{this.answering.delete(key);}
  }
  private async cached(project:string){
    const rows=await this.db.query<{asset:string;stamp:string;tags:string[]}>('SELECT asset,stamp,tags FROM asset_labels WHERE project=$1',[project]);
    return new Map(rows.rows.map(row=>[row.asset,row]));
  }
  private async metered<T>(project:string,asset:string,assetName:string,type:string,work:(id:string)=>Promise<T>,extra={}){
    const id=randomUUID(),base={type,phase:'working',assetName,attempts:[],...extra};
    await this.db.query('INSERT INTO copper_runs(id,project,asset,job) VALUES($1,$2,$3,$4)',[id,project,asset,base]);
    try{
      const data=await work(id);
      await this.db.query('UPDATE copper_runs SET job=$2 WHERE id=$1',[id,{...base,phase:'done',data}]);
      return data;
    }catch(e){
      await this.db.query('UPDATE copper_runs SET job=$2 WHERE id=$1',[id,{...base,phase:'failed'}]);
      throw e;
    }
  }
  private enabled(){return configured&&process.env.COPPER_AUTO_LABELS!=='off';}
  private async benchmark(project:string,a:Asset){
    const row=(await this.db.query(
      "SELECT id,job->'lod'->'result' AS result FROM copper_runs WHERE project=$1 AND asset=$2 AND job->>'version'=$3 AND job->'lod'->>'status'='done' ORDER BY job->'lod'->>'at' DESC LIMIT 1",
      [project,a.id,version(a)])).rows[0];
    const evidence=row?.result;
    if(!evidence)return;
    const godot={adapter:evidence.adapter,renderer:evidence.renderer,baselineBias:evidence.bias,
      scope:'Isolated preview with imported material. Frame medians in milliseconds.',
      rows:evidence.rows.map((r:{level:string;current:{ms:number};automatic:{ms:number};copper:{ms:number}})=>({
        level:r.level,baseline:r.current.ms,automatic:r.automatic.ms,copper:r.copper.ms}))};
    return {run:row.id as string,godot};
  }
  @Get('activity/inbox')
  async inbox(){
    const projects=[...this.catalog.entries.keys()];
    const rows=await this.db.query<Entry>(`SELECT id,asset,project,created,job FROM copper_runs
      WHERE project=ANY($1::text[]) AND (job->>'type' IS DISTINCT FROM 'labels')
      ORDER BY greatest(created,(job->'lod'->>'at')::timestamptz) DESC LIMIT 80`,[projects]);
    // Preserve the Copper review window even during imports across many games.
    const runs=rows.rows.map(notice).filter(n=>n!==null);
    return [...runs,...this.catalog.notices.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  }

  @Get(':project/thread')
  async thread(@Param('project') project:string,@Query('before') before?:string){
    this.project(project);
    if(before&&!z.string().uuid().safeParse(before).success)throw new BadRequestException();
    const turns=await this.db.query<Entry>(`SELECT id,asset,project,created,job FROM copper_runs
      WHERE project=$1 AND (job->>'type'='thread' OR job->>'fromThread'='true')
      AND ($2::text IS NULL OR (created,id)<(SELECT created,id FROM copper_runs WHERE project=$1 AND id=$2))
      ORDER BY created DESC,id DESC LIMIT 41`,[project,before??null]);
    const chat=route('discuss');
    return {turns:turns.rows.slice(0,40).map(threadTurn).reverse(),more:turns.rowCount!>40,
      provider:chat.name,enabled:await chat.provider.available(),reviews:configured};
  }

  @Post(':project/thread')
  async talk(@Param('project') project:string,@Body() body:unknown){
    const input=z.object({context:projectContext,release:releaseSummary,question:z.string().trim().min(1).max(1200),intent:z.enum(['ask','optimize']).optional(),version:z.string().max(100).optional(),target:z.string().max(100).optional()}).strict().safeParse(body);
    if(!input.success||sensitive.test(input.data.question))throw new BadRequestException('Use a short question without secrets.');
    const doc=this.project(project),{question,target}=input.data;
    const models=doc.assets.filter(a=>a.kind==='model'&&!sensitive.test(a.path));
    const selected=target?models.find(a=>a.id===target):undefined;
    if(target&&!selected)throw new NotFoundException('Reopen the current model.');
    const model=optimizeTarget(question,models,target);
    if(input.data.intent!=='ask'&&model){
      if(input.data.version!==undefined&&input.data.version!==version(model))throw new ConflictException('Model changed. Refresh and check the source.');
      if(!await route('performance').provider.available())throw new ConflictException('The recommendation provider is offline. No job started.');
      return this.copper.start({project,asset:model.id},{prompt:question,...(input.data.release?{release:input.data.release}:{}),fromThread:true,optimization:true,slots:1,version:version(model)});
    }
    if(input.data.intent==='optimize')throw new ConflictException('Select a single model and check the request.');
    return this.answer([project],async()=>{
      const history=await this.thread(project);
      if(history.turns.some(t=>!t.review&&t.phase==='working'))throw new ConflictException('Copper is still answering.');
      const matches=mentions(question,models);
      const focus=selected??(matches.length===1?matches[0]:undefined);
      // A file being brought into Godot can live outside the catalog. In
      // particular, Workshop's largest sample is not the user's new GLB.
      const incoming=!focus&&!matches.length&&/\b(import(?:ing)?|bring(?:ing)?|load(?:ing)?|add(?:ing)?|open(?:ing)?|drag(?:ging)?)\b/i.test(question)
        &&/\b(glb|gltf|fbx|obj|blend)\b/i.test(question);
      const previous=history.turns.slice(-6).map(t=>({question:t.question?.slice(0,300),reply:t.reply?.slice(0,480),
        subject:models.find(a=>a.id===t.target)?.name.slice(0,100)}));
      const candidates=incoming?[]:[...new Set([...(focus?[focus]:[]),...matches,
        ...models.slice().sort((a,b)=>(b.facts?.triangles??0)-(a.facts?.triangles??0))])].slice(0,14);
      const list=candidates.map(a=>({name:a.name.slice(0,100),asset:labelInput(a),triangles:a.facts?.triangles,bones:a.facts?.bones,
        clips:a.facts?.clips.length,uses:a.uses.length,possibleUses:a.runtime?.length}));
      const benchmark=focus?await this.benchmark(project,focus):undefined;
      const context={topic:'Project',catalogNotes:input.data.context,question,godot:benchmark?.godot,project:doc.name.slice(0,100),renderer:doc.renderer,version:doc.version,
        counts:{assets:doc.assets.length,models:models.length,sounds:doc.assets.filter(a=>a.kind==='sound').length},
        selected:focus&&labelInput(focus),matched:matches.length,selectedAndLargestModels:list,
        ...(incoming?{source:'External file, no matching project model. Give import instructions for the file in the question.'}:{previous})};
      const links=focus?[focus.id]:matches.map(a=>a.id);
      try{
        return await this.metered(project,'project','Project conversation','thread',async id=>{
          const {reply}=await this.artist.ask(discuss,context,[],this.stop.signal,{project,asset:'project',id,pass:1,retry:false});
          return {reply,provider:route('discuss').name,run:benchmark?.run,links:[...new Set([...links,...mentions(reply,candidates).map(a=>a.id)])].slice(0,8)};
        },{question,target:focus?.id});
      }catch(e){throw new ConflictException(e instanceof CopperError?e.message:'Could not send message.');}
    });
  }

  @Get(':project/tags')
  async status(@Param('project') project:string){
    const doc=this.project(project),cache=await this.cached(project);
    const byId:Record<string,string[]>={};
    let count=0;
    for(const a of doc.assets){
      const hit=cache.get(a.id),fresh=hit?.stamp===fingerprint(a);
      if(fresh)count++;
      byId[a.id]=[...new Set([...(fresh?hit.tags:[]),...localTags(a)])];
    }
    return {revision:doc.revision,byId,count,enabled:this.enabled(),running:this.running.has(project),error:this.errors.get(project)};
  }
  @Post(':project/sync')
  sync(@Param('project') project:string){
    this.project(project);
    if(this.enabled()&&!this.running.has(project)){
      this.errors.delete(project);
      this.running.set(project,this.classify(project).catch(e=>{
        this.errors.set(project,e instanceof CopperError?e.message:'Tag sync paused. Retry when ready.');
      }).finally(()=>this.running.delete(project)));
    }
    return {running:this.running.has(project)};
  }
  private async classify(project:string):Promise<void>{
    const cache=await this.cached(project);
    const doc=this.project(project);
    const missing=doc.assets.filter(a=>cache.get(a.id)?.stamp!==fingerprint(a));
    for(let i=0;i<missing.length;i+=slots.length){
      if(this.stop.signal.aborted)return;
      const latest=this.project(project);
      if(latest.revision!==doc.revision)return this.classify(project);
      const batch=missing.slice(i,i+slots.length);
      await this.metered(project,'catalog','Catalog tags','labels',async id=>{
        const rows=batch.map((a,i)=>{
          const matches=a.kind==='model'&&a.name.length>=4?doc.assets.filter(b=>b.kind==='sound'&&b.name.toLowerCase().includes(a.name.toLowerCase())).slice(0,2):[];
          const context=[...matches.map(m=>labelInput(m).slice(-40)),...a.uses.concat(a.runtime??[]).slice(0,3).filter(v=>!sensitive.test(v)).map(v=>v.split('/').pop()!.slice(0,25))];
          return [slots[i],[labelInput(a),...context].join(' / ').slice(0,195)];
        });
        const result=await this.artist.ask(labels,Object.fromEntries(rows),[],this.stop.signal,
          {id,project,asset:'catalog',pass:1,retry:false});
        const entries=batch.map((a,j)=>({asset:a.id,stamp:fingerprint(a),tags:cleanTags(result[slots[j]],a.kind)}));
        await this.db.query(`INSERT INTO asset_labels(project,asset,stamp,tags)
          SELECT $1,asset,stamp,tags FROM jsonb_to_recordset($2::jsonb) AS t(asset text,stamp text,tags text[])
          ON CONFLICT(project,asset) DO UPDATE SET stamp=excluded.stamp,tags=excluded.tags`,[project,JSON.stringify(entries)]);
        return batch.length;
      });
    }
    if(!this.stop.signal.aborted&&this.project(project).revision!==doc.revision)return this.classify(project);
  }

  @Get(':project/:asset/conversation/:topic')
  async history(@Param() p:{project:string;asset:string;topic:string}){
    const a=this.project(p.project).assets.find(a=>a.id===p.asset);
    if(!a||!topics.some(t=>t===p.topic))throw new NotFoundException();
    const rows=await this.db.query(`SELECT job->>'phase' AS phase,job->>'question' AS question, job->'data'->>'reply' AS reply
      FROM copper_runs WHERE project=$1 AND asset=$2 AND job->>'type'='discuss' AND job->>'phase' IN ('done','working')
      AND job->>'topic'=$3 AND job->>'version'=$4 ORDER BY created DESC LIMIT 20`,[p.project,p.asset,p.topic,version(a)]);
    const chat=route('discuss');
    return {configured:await chat.provider.available(),provider:chat.name,pending:rows.rows.some(r=>r.phase==='working'),
      turns:rows.rows.filter(r=>r.phase==='done').map(({question,reply})=>({question,reply})).reverse()};
  }
  @Post(':project/:asset/conversation')
  async message(@Param() p:{project:string;asset:string},@Body() raw:unknown){
    const input=chat.safeParse(raw);
    if(!input.success||sensitive.test(input.data.question))throw new BadRequestException('Use a short question without secrets.');
    const a=this.project(p.project).assets.find(a=>a.id===p.asset);
    if(input.data.previous&&(p.project!=='creations'||input.data.previous.some(t=>sensitive.test(t.question)||sensitive.test(t.reply))))
      throw new BadRequestException('Check the model conversation for sensitive information.');
    if(!a||version(a)!==input.data.version)throw new ConflictException('Refresh this asset.');
    return this.answer([p.project,p.asset,input.data.topic,input.data.version],async()=>{
      const previous=await this.history({...p,topic:input.data.topic});
      if(previous.pending)throw new ConflictException('Copper is still answering.');
      const label=(await this.cached(p.project)).get(a.id);
      const tags=[...new Set([...(label?.stamp===fingerprint(a)?label.tags:[]),...localTags(a)])];
      const {question,topic}=input.data;
      const specialists=topic==='Optimize'&&a.kind==='model'?await specialistNotes(a):undefined;
      const godot=topic==='Optimize'?(await this.benchmark(p.project,a))?.godot:undefined;
      try{
        return await this.metered(p.project,p.asset,a.name,'discuss',id=>this.artist.ask(discuss,{
          topic,question,catalogNotes:input.data.context,godot,specialists,motion:a.kind==='model'&&a.facts?motionContext(a):undefined,asset:labelInput(a),bytes:a.bytes,tags:p.project==='workshop'?tags.filter(t=>t!=='Unlinked'):tags,
          uses:a.uses.length,aliases:a.aliases.length,possibleRuntimeMatches:a.runtime?.length??0,
          callers:a.uses.filter(name=>!sensitive.test(name)).slice(0,5).map(path=>path.split('/').pop()!.slice(0,80)),
          facts:a.facts&&{...a.facts,clips:a.facts.clips.slice(0,10)},previous:input.data.previous??previous.turns.slice(-4)
            .map(t=>({question:t.question.slice(0,350),reply:t.reply.slice(0,600)}))
        },[],this.stop.signal,{...p,id,pass:1,retry:false}),{topic,question,version:input.data.version});
      }catch(e){throw new ConflictException(e instanceof CopperError?e.message:'Copper could not reply.');}
    });
  }
}
