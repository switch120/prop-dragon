import {liveConnected} from './pilot';
import {computed,DestroyRef,effect,inject,Injectable,signal,untracked} from '@angular/core';
import {memberRequest} from './pilot';
import {StudioLibrary} from './studio-library';
import type {CreationRef,Part,Revision} from './revisions';

type Delivery=CreationRef & {name:string;bytes:string;path?:string};
type Draft={base:Revision;parts:Part[]};
type Task={checkpoint?:string;restore?:number;resolve?:Revision;discard?:boolean};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const sameFiles=(a:Revision,b:Revision)=>same(a.work?.hashes,b.work?.hashes);
const delay=1600;
// Project-scoped creations stay in the current editor, including revisions
// received after a remote change. Desktop does not need a global game mount.
const delivery=(request:Record<string,unknown>)=>memberRequest({...request,...(window.dragon?.creationImport?{portable:true}:{})});

// A change is safe to replay only when both devices agree on each changed
// field. The linked studio archive is a unit, including media and references.
export function reconcile(base:Revision,local:Part[],remote:Revision,files:boolean){
  const overlaps:string[]=[];
  const parts=local.map((part,i)=>part.map((value,j)=>{
    const old=base.parts[i][j],incoming=remote.parts[i][j];
    if(value===old)return incoming;
    if(incoming!==old&&value!==incoming)overlaps.push('Part '+(i+1)+' '+['shape','finish','X','Y','Z','width','height','depth'][j]);
    return value;
  }) as Part);
  if(files&&!sameFiles(base,remote))overlaps.push('Studio files or conversation');
  return {parts,overlaps};
}

export class ModelSync {
  base;
  parts;
  busy=signal(false);
  applying=signal(false);
  problem=signal('');
  // The server's retry state cannot establish whether this browser has a copy.
  draft=signal<'none'|'saved'|'failed'|'unreadable'>('none');
  unsafe=computed(()=>this.draft()==='failed'||this.draft()==='unreadable');
  filesPending=computed(()=>this.library.dirty(this.id));
  conflict=signal<Revision|undefined>(undefined);
  dirty=computed(()=>this.library.dirty(this.id)||!same(this.parts(),this.base().parts));
  overlaps=computed(()=>{
    const remote=this.conflict();
    return remote?reconcile(this.base(),this.parts(),remote,this.library.dirty(this.id)).overlaps:[];
  });
  private timer?:ReturnType<typeof setTimeout>;
  private watching=false;
  private probeAgain=false;
  private stopped=false;
  private failures=0;
  private lastProbe=0;
  private deferred=false;
  private storage:string;
  private scope;
  private valid=()=>!this.stopped&&this.scope===this.library.currentScope()&&this.library.ready();
  constructor(readonly id:string,readonly key:string,initial:Revision,private library:StudioLibrary,
    private publish:(result:Delivery)=>Promise<void>){
    this.base=signal(initial);this.parts=signal(initial.parts);
    this.scope=this.library.currentScope();
    this.storage='pd.model.'+JSON.stringify([this.scope?.owner,this.scope?.project,key]);
    try{
      const draft=JSON.parse(localStorage.getItem(this.storage)||'null') as Draft|null;
      if(draft&&draft.parts.length===initial.parts.length&&draft.base.parts.length===initial.parts.length){
        this.base.set(draft.base);this.parts.set(draft.parts);this.draft.set('saved');
      }
    }catch{this.draft.set('unreadable');}
  }
  stop(){this.stopped=true;clearTimeout(this.timer);}
  // Defer remote file replacement during a local import or history preview.
  pause(value:boolean){this.deferred=value;}
  private persist(){
    try{
      if(same(this.parts(),this.base().parts)&&!this.busy()){
        localStorage.removeItem(this.storage);
        this.draft.set('none');
      }else{
        localStorage.setItem(this.storage,JSON.stringify({base:this.base(),parts:this.parts()}));
        this.draft.set('saved');
      }
    }catch{this.draft.set('failed');}
  }
  edit(parts:Part[]){
    if(this.applying())return;
    this.parts.set(parts);this.persist();this.schedule();
  }
  schedule(ms=delay){
    clearTimeout(this.timer);
    if(!this.valid()||this.busy()||this.conflict()||!this.dirty()||this.library.loading().has(this.id))return;
    this.timer=setTimeout(()=>void this.run(),ms);
  }
  invalidate(){this.lastProbe=0;}
  private drainProbe(){
    if(this.probeAgain&&!this.watching&&!this.busy()){
      this.probeAgain=false;
      // Preserve the autosave retry delay if a write just failed.
      if(this.valid()&&!this.dirty())void this.probe(true);
    }
  }
  async probe(force=false){
    if(!this.valid())return;
    if(this.busy()||this.watching){
      if(force)this.probeAgain=true;
      return;
    }
    if(this.deferred||this.conflict()||this.library.loading().has(this.id)||this.library.errors().has(this.id))return;
    if(this.dirty()){if(force)this.schedule(0);return;}
    if(!navigator.onLine)return;
    const interval=liveConnected()&&!this.problem()?600000:9500;
    if(!force&&Date.now()-this.lastProbe<interval)return;
    this.watching=true;this.lastProbe=Date.now();
    try{
      const after=this.base().version;
      const result=await memberRequest({op:'history',key:this.key,after});
      if(!this.valid()||this.busy()||this.deferred||this.base().version!==after)return;
      this.problem.set('');
      if(result.rows[0]?.version>after)await this.notice(result.rows[0]);
    }catch(e){
      if(this.valid()&&!this.busy())this.problem.set('Cannot check for updates. Retrying automatically.');
    }finally{this.watching=false;this.drainProbe();}
  }
  async notice(remote:Revision){
    if(!this.valid()||this.busy()||remote.version<=this.base().version)return;
    if(this.dirty()){
      this.conflict.set(remote);
      return;
    }
    await this.run({discard:true});
  }
  private async receive(result:Delivery,force:boolean){
    if(!this.valid())return;
    this.applying.set(true);
    await this.library.hydrate(this.id,result,force);
    if(!this.valid())return;
    const error=this.library.errors().get(this.id);
    if(error)throw Error(error);
    this.base.set(result.revision);this.parts.set(result.revision.parts);
    this.conflict.set(undefined);this.persist();
    await this.publish(result);
  }
  async run(task:Task={}){
    if(!this.valid()||this.busy()||this.library.loading().has(this.id))return;
    clearTimeout(this.timer);
    const {checkpoint,restore,resolve,discard}=task;
    if(this.conflict()&&!resolve&&!discard)return;
    if(!navigator.onLine)return;
    this.busy.set(true);this.problem.set('');
    let retry=delay;
    try{
      if(discard||restore){
        const wasDirty=this.dirty();
        if(restore&&this.dirty())return;
        this.applying.set(true);
        const request=restore?{op:'rollback',target:restore,base:this.base().version}:{op:'creation'};
        const result=await delivery({...request,key:this.key});
        if(!wasDirty&&this.dirty()){this.conflict.set(result.revision);return;}
        await this.receive(result,!!discard&&wasDirty);
        return;
      }
      const base=this.base(),snapshot=this.parts();
      if(!checkpoint&&!this.dirty()&&!resolve)return;
      const prepared=await this.library.prepare(this.id,{key:this.key,revision:base});
      if(!this.valid())return;
      const files=prepared.work&&!same(prepared.work.hashes,base.work?.hashes)?prepared.work:undefined;
      let head=resolve??base;
      for(let attempt=0;attempt<2;attempt++){
        const {parts,overlaps}=reconcile(base,snapshot,head,!!files);
        if(head!==base){
          if((overlaps.length&&!resolve)||snapshot!==this.parts()){
            this.conflict.set(head);return;
          }
          this.applying.set(true);
        }
        const changed=!same(parts,head.parts)||!!files&&!same(files.hashes,head.work?.hashes);
        if(!checkpoint&&!changed){
          if(head!==base){
            const latest=await delivery({op:'creation',key:this.key});
            if(latest.revision.version!==head.version||!prepared.unchanged()){this.conflict.set(latest.revision);return;}
            await this.receive(latest,true);
          }else await prepared.commit(base);
          return;
        }
        const note=checkpoint||(resolve?'Resolved edits':head!==base?'Combined edits':'Autosave');
        let result:Delivery;
        try{
          result=await delivery({op:'revise',key:this.key,base:head.version,parts,note,
            ...(checkpoint?{checkpoint:true}:{}),...(files?{work:files}:{})});
        }catch(e){
          if(!this.valid()||!(e instanceof Error)||!/newer version/i.test(e.message))throw e;
          const latest=(await memberRequest({op:'history',key:this.key,after:head.version})).rows[0];
          if(!latest)throw e;
          if(attempt||resolve||checkpoint){this.conflict.set(latest);return;}
          head=latest;
          continue;
        }
        if(!this.valid())return;
        if(!files&&!sameFiles(base,result.revision)){
          if(this.library.dirty(this.id)){this.conflict.set(result.revision);return;}
          await this.receive(result,true);
        }else{
          await prepared.commit(result.revision);
          if(!this.valid())return;
          this.base.set(result.revision);
          if(this.parts()===snapshot)this.parts.set(result.revision.parts);
          this.persist();this.conflict.set(undefined);
          await this.publish(result);
        }
        this.failures=0;
        return;
      }
    }catch(e){
      if(!this.valid())return;
      this.problem.set(e instanceof Error?e.message:'Sync interrupted.');
      retry=Math.min(60000,3000*2**Math.min(5,this.failures++));
    }finally{
      this.busy.set(false);this.applying.set(false);
      if(this.valid())this.persist();
      if(this.valid()&&this.dirty()&&!this.library.errors().has(this.id))this.schedule(retry);
      this.drainProbe();
    }
  }
}

@Injectable({providedIn:'root'})
export class CreationSync {
  readonly online=signal(navigator.onLine);
  status(job:ModelSync){
    const version='v'+job.base().version;
    const offline=!this.online();
    const label=offline?'Offline · ':'';
    const retry=offline?'Reconnect to sync.':'Keep Studio open until synced.';
    if(job.unsafe())return {
      title:label+(job.draft()==='unreadable'?'Cannot read local draft':'Local storage unavailable'),
      detail:job.dirty()?'Unsaved changes. Keep Studio open until synced.':'Check browser storage before closing.'
    };
    if(job.conflict())return {title:label+'Edits on two devices',detail:'Resolve edits before closing.'};
    if(this.library.errors().has(job.id)||this.library.problem())
      return {title:label+'Check model files',detail:'Keep Studio open until the files are saved.'};
    if(job.busy())return {title:'Syncing…',detail:'Wait for confirmation before closing.'};
    if(job.filesPending())return {title:label+'Files waiting to sync',detail:'Keep Studio open until synced.'};
    if(job.dirty()){
      if(job.draft()!=='saved')return {title:label+'Unsaved changes',detail:'Keep Studio open until synced.'};
      return {title:offline?'Offline · '+version+' last synced':'Changes waiting to sync',
        detail:'Draft saved in this browser. Safe to close. Reopen here to sync.'};
    }
    if(!this.library.ready()||this.library.loading().has(job.id))
      return {title:label+'Opening '+version,detail:'Checking model files…'};
    if(job.problem())return {title:label+'Last synced · '+version,detail:retry};
    return {title:offline?'Offline · '+version+' last synced':'Synced · '+version,
      detail:offline?'No pending edits. Safe to close.':'Saved in My Creations. Safe to close.'};
  }
  exitRisk(){
    const jobs=[...this.jobs().values(),...this.queued];
    if(jobs.some(j=>j.unsafe()&&j.dirty()||j.filesPending()||j.dirty()&&j.draft()!=='saved'))return 'model';
    if(jobs.some(j=>j.conflict()))return 'conflict';
    if(jobs.some(j=>j.unsafe()||j.busy()||j.applying()))return 'unknown';
    return jobs.some(j=>j.dirty())?'waiting':undefined;
  }
  changed(){
    // The notice is account-wide. Recheck other creations when next opened.
    this.jobs().forEach(job=>job.invalidate());
    void this.get(this.selected)?.probe(true);
  }
  private library=inject(StudioLibrary);
  private jobs=signal(new Map<string,ModelSync>());
  private scope?:object;
  selected='';
  deliver: (id:string,data:Delivery)=>Promise<void>=async()=>{};
  get(id:string){return this.jobs().get(id);}
  private connect(id:string,key:string,revision:Revision){
    const existing=this.get(id);
    if(existing?.key===key)return existing;
    existing?.stop();
    const job=new ModelSync(id,key,revision,this.library,result=>this.deliver(id,result));
    this.jobs.update(map=>new Map(map).set(id,job));
    return job;
  }
  async open(id:string,ref:CreationRef){
    const session=this.library.session(id);
    const start=session?.key===ref.key&&session.revision||ref.revision;
    const job=this.connect(id,ref.key,start);
    if(job.busy()||this.library.loading().has(id))return;
    if(!session||session.key!==ref.key||!session.revision&&session.base===ref.revision.version){
      await this.library.hydrate(id,ref);
    }
    if(job!==this.get(id)||this.library.errors().has(id))return;
    if(ref.revision.version<job.base().version&&!job.dirty())await job.run({discard:true});
    else if(ref.revision.version>job.base().version)await job.notice(ref.revision);
    else if(!job.dirty())void job.probe();
    else job.schedule();
  }
  // If the user changes project or restarts into a different one, drain
  // the previous creation drafts from their own store, never the active
  // project's library. No fallback account is allowed to send these jobs.
  private background=new StudioLibrary();
  private queued:ModelSync[]=[];
  private generation=0;
  async resumeFor(owner:string,project:string,active:string){
    const generation=++this.generation;
    this.queued.forEach(job=>job.stop());this.queued=[];
    if(!owner||project===active){
      await this.background.open('','');return;
    }
    await this.background.open(owner,project);
    if(generation!==this.generation||!this.background.ready())return;
    for(const [id,s] of this.background.savedSessions()){
      if(!s.revision)continue;
      const job=new ModelSync(id,s.key,s.revision,this.background,async()=>{});
      if(job.dirty()){this.queued.push(job);job.schedule(250);}
    }
  }
  constructor(){
    effect(()=>{
      const ready=this.library.ready(),sessions=this.library.savedSessions(),scope=this.library.currentScope();
      untracked(()=>{
        if(scope!==this.scope){
          this.jobs().forEach(job=>job.stop());this.jobs.set(new Map());this.scope=scope;
        }
        if(ready)for(const [id,s] of sessions)if(s.revision)this.connect(id,s.key,s.revision);
      });
    });
    effect(()=>{
      const jobs=this.jobs();
      for(const [id,job] of jobs){
        const items=this.library.linked(id),session=this.library.session(id);
        if(session&&job.dirty())untracked(()=>this.track(job,items.map(i=>i.id+i.updated).join(','),session.extras));
      }
    });
    const offline=()=>this.online.set(false);
    const warn=(event:BeforeUnloadEvent)=>{
      if([...this.jobs().values(),...this.queued].some(job=>job.unsafe()&&job.dirty())){
        event.preventDefault();event.returnValue=true;
      }
    };
    const resume=()=>{
      this.online.set(navigator.onLine);
      this.queued.forEach(job=>job.schedule(0));
      if(document.hidden)this.jobs().forEach(job=>job.schedule(0));
      else{
        this.jobs().forEach(job=>{if(job.dirty())job.schedule(0);});
        void this.get(this.selected)?.probe(true);
      }
    };
    const timer=setInterval(()=>{if(!document.hidden)void this.get(this.selected)?.probe();},5000);
    window.addEventListener('focus',resume);
    window.addEventListener('online',resume);
    window.addEventListener('offline',offline);
    window.addEventListener('beforeunload',warn);
    document.addEventListener('visibilitychange',resume);
    inject(DestroyRef).onDestroy(()=>{
      this.generation++;this.queued.forEach(job=>job.stop());
      clearInterval(timer);this.jobs().forEach(job=>job.stop());
      window.removeEventListener('focus',resume);
      window.removeEventListener('online',resume);
      window.removeEventListener('offline',offline);
      window.removeEventListener('beforeunload',warn);
      document.removeEventListener('visibilitychange',resume);
    });
  }
  private tracked=new WeakMap<ModelSync,{items:string;extras:object}>();
  private track(job:ModelSync,items:string,extras:object){
    const old=this.tracked.get(job);
    if(old?.items===items&&old.extras===extras)return;
    this.tracked.set(job,{items,extras});job.schedule();
  }
}
