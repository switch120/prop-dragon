import {ScenePreview} from './scene-preview';
import {Playtest} from './playtest';
import {MotionReview} from './motion-review';
import {indexCandidates,identity,verifyPair,type MatchedPair} from './hybrid-library';
import {Component,ElementRef,computed,effect,inject,input,output,signal,untracked} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {hybridPlan,modelChecks,motionAdvice} from '../api/motion-advice';
import {readReport,reportSummary,type LibraryReport} from '../api/hybrid-review';
import type {Asset} from './findings';
import type {Viewer} from './art-tools';
import {projectSound,type Sound} from './audio-tools';
import {StudioLibrary,type StudioItem} from './studio-library';
import {frameSeconds,linkContext,projectTakes,soundLink} from './model-sounds.data';
import {atCrossing,pointOf,schedule,sourceVersion,writeMarkers,type Scheduled,type CuePoint} from './hybrid-data';
import {CuePlayer} from './cue-player';

@Component({selector:'pd-hybrid',imports:[DecimalPipe,MotionReview,Playtest,ScenePreview],templateUrl:'./hybrid-panel.html',styleUrl:'./hybrid-panel.css'})
export class HybridPanel{
  advanced=input(false);
  model=input.required<Asset>();
  project=input.required<string>();
  viewer=input.required<Viewer|null>();
  assets=input.required<Asset[]>();
  local=input<Sound[]>();
  mode=input.required<string>();
  playing=input.required<boolean>();
  clip=input.required<number>();
  elapsed=input.required<number>();
  pauseEditor=output<void>();
  switchTab=output<string>();
  selectClip=output<number>();
  seek=output<number>();
  track=output<number>();
  discuss=output<string>();
  inspect=output<MatchedPair>();
  private library=inject(StudioLibrary);
  private player=new CuePlayer();
  private sources=computed(()=>[
    ...projectTakes(this.library.items()),...(this.local()??[]),
    ...this.assets().filter(a=>a.kind==='sound').map(a=>projectSound(this.project(),a))
  ]);
  private related=computed(()=>this.library.items().filter(i=>i.modelId===this.model().id&&i.project===this.project()));
  private identity=computed(()=>JSON.stringify([this.model().id,sourceVersion(this.model())]));
  stats=computed(()=>this.viewer()?.stats);
  studio=computed(()=>{
    const count=(kind:string)=>this.related().filter(i=>i.kind===kind).length;
    return {rig:count('rig'),animation:count('animation'),sound:count('sound')};
  });
  timeline=computed(()=>{
    const v=this.viewer();
    const entry=this.matched()?.models.find(m=>m.candidate===this.hash());
    return schedule(this.model(),this.sources(),this.related(),v?.stats.clips??[],v?.stats.clipDurations??[],v?.clipEvents??[],entry?.routes,entry?.events);
  });
  embedded=computed(()=>this.viewer()?.clipEvents.reduce((sum,list)=>sum+list.length,0)??0);
  count=computed(()=>this.timeline().rows.reduce((n,row)=>n+row.length,0));
  audible=computed(()=>this.timeline().rows.reduce((n,row)=>n+row.filter(e=>!!e.sound).length,0));
  stops=computed(()=>this.timeline().rows.reduce((n,row)=>n+row.filter(e=>e.stop).length,0));
  events=computed(()=>this.timeline().rows[this.clip()]??[]);
  reportedClips=computed(()=>this.matched()?.models.find(m=>m.source===this.hash()||m.candidate===this.hash())?.clips??0);
  plan=computed(()=>hybridPlan(this.model(),this.studio(),this.count(),this.reportedClips()));
  advice=computed(()=>motionAdvice(this.model(),this.reportedClips()));
  checks=computed(()=>modelChecks(this.model()));
  revision=input('');
  reference=signal<Asset|null>(null);
  private sourcesByPath=computed(()=>new Map(this.assets().filter(a=>a.kind==='scene'||a.kind==='procedural').map(a=>[a.path,a])));
  sceneFile=computed(()=>this.sourcesByPath().get(this.target()?.scene??''));
  scriptFile(path:string){return this.sourcesByPath().get(path);}
  showReference(file:Asset,dialog:HTMLDialogElement){
    this.reference.set(file);
    if(!dialog.open)dialog.showModal();
  }
  placement=signal(0);
  target=computed(()=>this.model().sceneUses?.[this.placement()]);
  summary=computed(()=>{
    const s=this.studio(),p=this.plan(),report=this.matched();
    return ['Local Studio counts. '+s.rig+' rig plans, '+s.animation+' takes, '+s.sound+' sound links, '+this.count()+' timed markers.',
      this.audible()+' markers with recordings, '+this.stops()+' stop commands.',
      report?reportSummary(report):'',this.checks().geometry,this.checks().placements+' scene placements.',p.portable,p.runtime,p.loading].filter(Boolean).join(' ');
  });
  armed=signal(false);
  warmed=signal(false);
  message=signal('');
  audioStatus=signal('');
  editing=signal(false);
  pending=signal(false);
  name=signal('');
  private host:ElementRef<HTMLElement>=inject(ElementRef);
  at=signal(0);
  declaredRate=computed(()=>this.viewer()?.clipFrameRates[this.clip()]??null);
  byFrame=signal(false);
  frame=signal<number|null>(null);
  fps=signal<number|null>(null);
  seconds=computed(()=>this.byFrame()?frameSeconds(this.frame()??NaN,this.fps()??NaN):this.at());
  withinClip=computed(()=>Number.isFinite(this.seconds())&&this.seconds()>=0&&this.seconds()<=this.duration());
  timeLink({sound,link}:{sound:Sound;link:StudioItem}){
    if(!this.duration()||this.pending()||this.editing()||!this.sources().some(s=>s.key===sound.key))return;
    const {joint,action}=linkContext(link);
    if(action&&action!==this.stats()?.clips[this.clip()]){
      this.message.set('Choose '+action+' in Clip cues first or update the link’s action.');return;
    }
    this.edit();
    this.key.set(sound.key);
    this.name.set((link.notes||sound.title).slice(0,96));
    this.joint.set(this.stats()?.boneNames.indexOf(joint)??-1);
    this.byFrame.set(true);
    requestAnimationFrame(()=>this.host.nativeElement.querySelector<HTMLInputElement>('.cues .frame')?.focus());
  }
  joint=signal(-1);
  key=signal('');
  query=signal('');
  private prior=signal('');
  private changedAt=0;
  options=computed(()=>{
    const term=this.query().toLowerCase().trim();
    return this.sources().filter(s=>!term||[s.title,s.cue?.path,...s.tags].some(t=>t?.toLowerCase().includes(term)));
  });
  selected=computed(()=>this.options().find(s=>s.key===this.key())??this.options()[0]);
  duration=computed(()=>this.stats()?.clipDurations[this.clip()]??0);
  valid=computed(()=>this.selected()&&/^[^\x00-\x1f]{1,96}$/.test(this.name().trim())&&
    this.withinClip());
  edited=computed(()=>this.timeline().rows.some(list=>list.some(e=>e.local&&e.sound)));
  private report=signal<{project:string;data:LibraryReport}|undefined>(undefined);
  matched=signal<LibraryReport|undefined>(undefined);
  reportStatus=signal('');
  private generation=0;
  private request=0;
  private libraryTask?:AbortController;
  private files=signal(new Map<string,File>());
  private hash=signal('');
  pairing=signal('');
  pair=computed<MatchedPair|undefined>(()=>{
    const report=this.matched(),model=report?.models.find(m=>m.source===this.hash());
    const file=model&&this.files().get(model.candidate);
    return file&&model&&report?{file,model,report}:undefined;
  });
  filesFrom(files:FileList){return Array.from(files);}
  async openCandidate(pair:MatchedPair){
    const viewer=this.viewer();
    if(!viewer||this.pending())return;
    this.pending.set(true);
    try{
      await verifyPair(pair,viewer.sourceBytes(),await pair.file.arrayBuffer());
      if(this.pair()===pair&&this.viewer()===viewer)this.inspect.emit(pair);
    }catch{if(this.pair()===pair)this.message.set('Choose the matching files again.');}
    finally{this.pending.set(false);}
  }
  async pairFiles(files:File[]){
    const report=this.report();
    if(!report||this.project()!==report.project)return;
    this.libraryTask?.abort();
    const controller=this.libraryTask=new AbortController();
    this.pairing.set('Checking selected GLBs…');
    try{
      const items=await indexCandidates(files,report.data,controller.signal);
      if(controller.signal.aborted)return;
      this.files.set(items);
      this.pairing.set(items.size+' of '+report.data.models.length+' candidates matched for this session.');
    }catch(e){if(!controller.signal.aborted)this.pairing.set((e as Error).message);}
  }
  constructor(){
    effect(clean=>{
      this.viewer();this.project();this.identity();
      this.placement.set(0);
      this.warmed.set(false);this.armed.set(false);this.message.set('');this.audioStatus.set('');
      clean(()=>{this.generation++;this.player.dispose();});
    });
    effect(()=>{
      this.clip();this.viewer();this.mode();
      this.editing.set(false);this.message.set('');this.audioStatus.set('');this.player.stop();
    });
    effect(clean=>{
      const report=this.report(),v=this.viewer(),project=this.project();
      this.hash.set('');this.matched.set(undefined);this.reportStatus.set('');
      if(report&&report.project!==project){untracked(()=>this.clear());return;}
      if(!v||!report||report.project!==project)return;
      let cancelled=false;clean(()=>cancelled=true);
      this.reportStatus.set('Checking model bytes…');
      void identity(v.sourceBytes()).then(id=>{
        if(cancelled)return;
        this.hash.set(id);
        const match=report.data.models.find(r=>r.source===id||r.candidate===id);
        if(!match){this.reportStatus.set('No exact model match. This report does not apply.');return;}
        if(match.candidate===id&&match.clips!==v.stats.clips.length){this.reportStatus.set('Library clip count disagrees with this report.');return;}
        this.matched.set(report.data);
        const count=match.events?.length??0;
        const trace=count?' · '+count+(count===1?' traced marker':' traced markers'):'';
        this.reportStatus.set((id===match.source?'Original':'Candidate')+' matched'+trace+' · Check game revision '+report.data.revision.slice(0,12));
      }).catch(()=>{if(!cancelled)this.reportStatus.set('Could not check model identity.');});
    });
    effect(clean=>{
      const v=this.viewer(),list=this.events();
      if(!v||!this.armed()||!this.playing()||!list.length)return;
      let prev=v.time()-1e-6;
      const update=()=>{
        const t=v.time();
        for(const e of atCrossing(list,prev,t))this.sound(e);
        prev=t;
      };
      untracked(update);
      const off=v.onAdvance(update);
      clean(()=>{off();this.player.stop();});
    });
  }
  ngOnDestroy(){this.libraryTask?.abort();this.player.dispose();}
  sound(e:Scheduled){if(e.stop||e.sound)this.player.playEvent(e,text=>this.audioStatus.set(text));}
  toggle(){this.armed.update(x=>!x);this.player.stop();this.audioStatus.set('');}
  jump(e:Scheduled){
    this.seek.emit(e.time);this.player.stop();
    if(e.local){
      const j=pointOf(e.local)?.joint;
      if(j!==undefined)this.track.emit(j);
    }
  }
  warm(){
    try{
      const n=this.viewer()?.warmClips();
      this.warmed.set(!!n);this.message.set(n+' clips prepared for this viewer. Game startup is unchanged.');
    }catch(e){this.message.set((e as Error).message);}
  }
  edit(e?:Scheduled){
    const at=e?.time??this.elapsed();
    this.seek.emit(at);this.player.stop();
    const point=e?.local?pointOf(e.local):undefined;
    this.byFrame.set(point?.frame!==undefined&&point.fps!==undefined);
    this.frame.set(point?.frame??null);this.fps.set(point?.fps??this.declaredRate());
    this.query.set('');this.key.set(e?.sound?.key??(e?'':this.library.soundChoice()));
    this.at.set(at);this.name.set(e?.name??'');this.joint.set(e?.local?pointOf(e.local)?.joint??-1:-1);
    this.prior.set(e?.local?.id??'');this.changedAt=e?.local?.updated??0;
    this.message.set('');this.editing.set(true);
  }
  async save(){
    const asset=this.model(),s=this.selected(),i=this.clip(),stats=this.stats();
    if(!this.valid()||!stats||!s||this.pending()||!this.editing())return;
    const name=this.name().trim(),time=this.seconds(),id=this.prior(),j=this.joint();
    const point:CuePoint={index:i,clip:stats.clips[i],time,name,version:sourceVersion(asset),
      ...(this.byFrame()?{frame:this.frame()!,fps:this.fps()!}:{}),
      ...(j>=0?{joint:j,jointName:stats.boneNames[j]}:{})};
    const other=this.events().find(e=>e.name===name&&Math.abs(e.time-time)<1e-6);
    if(other?.stop||other?.local&&other.local.id!==id){
      this.message.set('Choose another marker or edit the existing link.');return;
    }
    if(id&&!this.related().some(x=>x.id===id&&x.updated===this.changedAt)){
      this.message.set('This link changed. Reopen the marker.');return;
    }
    this.pending.set(true);
    const gen=this.generation;
    try{
      const entry=soundLink(asset.id,s,(point.clip+' · '+name+' · '+time.toFixed(3)+' s').slice(0,200));
      await this.library.save({...entry,id:id||undefined,meta:{...entry.meta,point}},false);
      if(gen===this.generation){this.message.set('Saved on this device. Preview cue only. Game files unchanged.');this.editing.set(false);}
    }catch(e){if(gen===this.generation)this.message.set((e as Error).message);}
    finally{this.pending.set(false);}
  }
  details(e:Scheduled){return e.local?pointOf(e.local)?.jointName:'';}
  async importReport(file:File){
    this.clear();
    // The report belongs to the project. A large model can finish loading
    // during file.text(). The viewer effect checks its own bytes separately.
    const project=this.project(),request=this.request;
    const current=()=>this.project()===project&&this.request===request;
    try{
      if(file.size>512*1024)throw Error();
      const data=readReport(JSON.parse(await file.text()));
      if(current())this.report.set({project,data});
    }catch{if(current())this.reportStatus.set('Choose a valid Copper hybrid report under 512 KiB.');}
  }
  clear(){
    this.request++;this.libraryTask?.abort();this.pairing.set('');this.files.set(new Map());
    this.report.set(undefined);this.matched.set(undefined);this.reportStatus.set('');
  }
  get loaded(){return this.report()?.project===this.project();}
  describe=reportSummary;
  async download(glb:boolean){
    const a=this.model(),v=this.viewer(),rows=this.timeline().rows;
    if(!v)return;
    const gen=this.generation;
    try{
      const bytes=v.sourceBytes();
      let blob:Blob;
      if(glb){
        const {readEmbedded}=await import('./perform-export');
        const {doc,pack}=readEmbedded(bytes);
        const added=writeMarkers(doc,rows,v.stats.clipDurations);
        blob=new Blob([pack([])],{type:'model/gltf-binary'});
        if(gen!==this.generation)return;
        this.message.set(added+' new markers. Sound routing stays in the plan.');
      }else{
        const source=await identity(bytes);
        if(gen!==this.generation)return;
        const {boneNames,bones,clips,clipDurations}=v.stats;
        const plan={format:'copper-model-plan-1',source,advice:this.plan(),checks:this.checks(),sceneTest:this.target(),rig:boneNames.slice(0,bones),sockets:boneNames.slice(bones),
          clips:clips.map((name,i)=>({name,duration:clipDurations[i],events:rows[i].map(({sound,local,ambiguous,layers,...e})=>({...e,
            layers:layers?.map(s=>({recording:s.sound.cue?.path,rate:s.rate,offset:s.offset})),
            joint:local?pointOf(local)?.jointName:undefined,recording:sound?.cue?.path??sound?.title,ambiguous}))})),
          game:{rig:a.gameLinks?.rig,animation:a.gameLinks?.animation,sounds:a.gameLinks?.sounds},
          studio:this.related().map(item=>({kind:item.kind,title:item.title,notes:item.notes,
            recording:item.meta?.['path'],context:item.meta?.['context'],unresolved:this.timeline().issues.includes(item)})),
          test:this.matched()?reportSummary(this.matched()!):undefined};
        blob=new Blob([JSON.stringify(plan,null,2)],{type:'application/json'});
      }
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);link.download=a.name.replace(/\.glb$/i,'')+(glb?'-markers.glb':'-motion.json');
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }catch(e){if(gen===this.generation)this.message.set((e as Error).message);}
  }
}
