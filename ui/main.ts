import { bootstrapApplication } from '@angular/platform-browser';
import { Component, signal, effect, inject, computed, ViewChild, ElementRef, OnDestroy, HostListener } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import {Thread} from './thread';
import {DatePipe} from '@angular/common';
type Notice={id:string;at:string;asset:string;project:string;name:string;message:string;key:string;review:boolean;topic?:Topic;working:boolean;thread:boolean;approval:boolean;version?:string};
import {CopperStudio} from './copper';
import {MetricsPanel} from './metrics';
import {Perform} from './perform';
import {ArtTools,type Viewer} from './art-tools';

import {Desktop,Preferences} from './desktop';
import {Settings} from './settings';
import {Icon} from './icon';
import {ListPlayer} from './list-player';
import {MiniWave} from './wave';
import {ModelThumb} from './model-thumb';
import {Studio} from './studio';

import {type Asset} from './findings';
import {PerformancePanel} from './performance';
import {Guide,type Topic} from './guide';
type Tags={byId:Record<string,string[]>;count:number;running:boolean;enabled:boolean;error?:string;revision:string};
interface Project {
  id:string;name:string;revision:string;total:number;updated:string;
  version:string;renderer:string;failed:boolean;
}
type Snapshot = Project & {assets:Asset[]};
type Report = {blender?:{verified:boolean;version:string;vertices:number;bones:string[];action:string;socket:string;elapsed_seconds:number;native_verified?:boolean},
  godot?:{renderer:string;version:string;driver:string;adapter:string;render_ms:number;width:number;height:number},
  audio?:{verified:boolean;rate:number;channels:number;duration:number;version:string}};
type Space='Assets'|'Project checks'|'Sound Studio'|'Copper'|'Metrics';

@Component({selector:'gam-root',imports:[Settings,Thread,DatePipe,Guide,PerformancePanel,Icon,DecimalPipe,Studio,MiniWave,ModelThumb,ArtTools,Perform,CopperStudio,MetricsPanel],templateUrl:'./app.html'})
class Workspace implements OnDestroy {
  preview=inject(ListPlayer);
  @ViewChild('player') player?:ElementRef<HTMLAudioElement>;
  desktop=inject(Desktop);
  preferences=inject(Preferences);
  spaces:{name:Space;icon:string;label:string}[]=[
    {name:'Assets',icon:'boxes',label:'Assets'},
    {name:'Copper',icon:'sparkles',label:'Copper'},
    {name:'Sound Studio',icon:'audio-lines',label:'Sound'},
    {name:'Project checks',icon:'scan-search',label:'Checks'},
    {name:'Metrics',icon:'chart-column',label:'Metrics'}
  ];
  async connect(action:'recover'|'add'){
    if(await this.desktop.run(action))void this.sync();
  }
  space=signal<Space>('Assets');
  copper=computed(()=>this.space()==='Copper');
  studio=computed(()=>this.space()==='Sound Studio');
  metrics=computed(()=>this.space()==='Metrics');
  metricScope=signal('');
  metricProject=computed(()=>this.projects().find(p=>p.id===this.metricScope()));
  performancePage=computed(()=>this.space()==='Project checks');
  separate=computed(()=>this.studio()||this.metrics()||this.performancePage());
  art=computed(()=>this.space()==='Assets'&&this.selected()?.kind==='model');
  mode=signal('Modeling');
  modes=['Modeling','Textures','Rigging','Animation','Copper'];
  subjects=['Discuss','Optimize','Add animation','Add rigging','Add sound','Review'] as const;
  subject=signal<Topic|'Review'>('Discuss');
  guideTopic=computed<Topic>(()=>{const s=this.subject();return s==='Review'?'Discuss':s;});
  wide=signal(false);
  chatting=computed(()=>this.art()&&this.mode()==='Copper'&&!this.full()&&this.panel());
  runId=signal('');
  inbox=signal<Notice[]>([]);
  alerts=signal(false);
  private pendingNotice?:Notice;
  private reading=false;
  seen=signal(new Set<string>((localStorage.getItem('copper-seen')||'').split(',')));
  unread=computed(()=>this.inbox().filter(n=>!this.seen().has(n.key)&&!n.working));
  projectNames=computed(()=>new Map(this.projects().map(p=>[p.id,p.name])));
  async poll(){
    if(this.reading)return;
    this.reading=true;
    try{this.inbox.set(await this.read<Notice[]>('copper/library/activity/inbox'));}
    catch{/* Keep the previous activity list when the host is offline. */}
    finally{this.reading=false;}
  }
  mark(items:Notice[]){
    const keys=new Set([...this.seen(),...items.map(i=>i.key)].slice(-400));
    this.seen.set(keys);localStorage.setItem('copper-seen',[...keys].join(','));
  }
  follow(n:Notice){
    this.alerts.set(false);
    if(n.project!==this.project()){
      this.switchProject(n.project);this.pendingNotice=n;return;
    }
    this.mark([n]);
    if(n.thread){this.openSpace('Copper');return;}
    const a=this.assets().find(a=>a.id===n.asset);
    if(!a){this.alerts.set(true);return;}
    this.inspect(a);
    if(n.review)this.edit('',n.id);
    else if(n.topic)this.ask(n.topic);
  }
  visit(event:{model:Asset;run?:string}){
    this.inspect(event.model);
    if(event.run)this.edit('',event.run);
  }
  changeTopic(choice:Topic|'Review'){
    if(choice==='Review')this.edit();
    else this.ask(choice);
  }
  evidence=signal('');
  topic=signal<Topic|null>(null);
  menu=signal(false);
  @HostListener('document:click',['$event'])
  closeMenu(e:MouseEvent){
    if(!(e.target as Element)?.closest?.('.notifications'))this.alerts.set(false);
    if(this.menu()&&!(e.target as Element)?.closest?.('.split-ask'))this.menu.set(false);}
  brief=signal('');
  flight=signal(false);
  collapsed=signal(localStorage.getItem('library-hidden')==='yes');
  tagSet=signal<string[]>([]);
  tags=signal<Tags|null>(null);
  mapped=signal<Record<string,boolean>>({});
  perf=signal('');
  textures=computed(()=>this.mode()==='Textures'?this.viewer()?.textures()??[]:[]);
  private tagGeneration=0;
  private tagTimer?:ReturnType<typeof setTimeout>;
  private mapKey(){return 'map-list:'+this.project();}
  private loadMap(){try{this.mapped.set(JSON.parse(localStorage.getItem(this.mapKey())||'{}'));}catch{this.mapped.set({});}}
  markMap(a:Asset){
    this.mapped.update(m=>({...m,[a.id]:!a.tags?.includes('Map')}));
    localStorage.setItem(this.mapKey(),JSON.stringify(this.mapped()));
  }
  collapse(){this.collapsed.update(v=>!v);localStorage.setItem('library-hidden',this.collapsed()?'yes':'no');}
  fly(enable:boolean){this.viewer()?.flight(enable);this.flight.set(enable);this.camera.set('perspective');}
  async measure(){
    const v=this.viewer();if(!v)return;
    this.perf.set('Measuring…');
    const fps=await v.benchmark();
    if(this.viewer()===v)this.perf.set(fps+' fps · browser preview');
  }
  async refreshTags(start=true,force=false){
    const gen=++this.tagGeneration;
    clearTimeout(this.tagTimer);
    const path='copper/library/'+this.project();
    try{
      const t=await this.read<Tags>(path+'/tags');
      if(gen!==this.tagGeneration||t.revision!==this.doc()?.revision)return;
      this.tags.set(t);
      if(start&&t.enabled&&!t.running&&(!t.error||force)&&t.count<this.assets().length){
        const r=await fetch('/api/'+path+'/sync',{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},body:'{}'});
        if(!r.ok)throw Error();
      }else if(!t.running)return;
      if(gen===this.tagGeneration)this.tagTimer=setTimeout(()=>void this.refreshTags(false),2500);
    }catch{if(gen===this.tagGeneration)this.tags.set({byId:this.tags()?.byId??{},count:0,running:false,enabled:false,revision:'',error:'Tags unavailable'});}
  }
  tag(t:string){this.tagSet.update(set=>set.includes(t)?set.filter(v=>v!==t):[...set,t]);this.list.nativeElement.scrollTop=0;}
  ask(topic:Topic,evidence=''){
    this.evidence.set(evidence);this.menu.set(false);if(this.flight())this.fly(false);
    if(!this.art()){this.topic.set(topic);return;}
    this.full.set(false);this.panel.set(true);this.mode.set('Copper');
    this.subject.set(topic);this.runId.set('');this.inspector.nativeElement.scrollTop=0;
  }
  edit(brief='',run=''){
    this.topic.set(null);this.menu.set(false);this.full.set(false);this.panel.set(true);
    this.mode.set('Copper');this.wide.set(true);this.subject.set('Review');
    this.runId.set(run);this.brief.set(brief);this.inspector.nativeElement.scrollTop=0;
  }
  inspect(a:Asset,chat=''){
    this.openSpace('Assets',a);
    if(chat)this.ask(a.kind==='model'?'Optimize':'Discuss',chat);
  }
  openSpace(name:Space,chosen?:Asset){
    if(this.space()===name&&!chosen)return;
    this.preview.transport.clear();this.menu.set(false);this.topic.set(null);this.brief.set('');
    this.space.set(name);this.full.set(false);this.panel.set(true);
    this.inspector.nativeElement.scrollTop=0;
    if(this.separate()){this.unload();return;}
    if(chosen){this.query.set('');this.chooseFilter('');}
    const asset=chosen??this.preferred();
    if(!asset){this.unload();this.key.set('');return;}
    this.select(asset);
  }
  preferred(){
    const options=this.copper()?this.models():this.assets();
    const last=localStorage.getItem((this.copper()?'model:':'selection:')+this.project());
    return options.find(a=>a.id===this.key())??options.find(a=>a.id===last)??options[0];
  }
  projects=signal<Project[]>([]);
  project=signal(this.preferences.restore() ? localStorage.getItem('project') ?? 'workshop' : 'workshop');
  doc=signal<Snapshot|null>(null);
  report=signal<Report>({});
  key=signal('');
  filter=signal('');
  query=signal('');
  full=signal(false);
  panel=signal(true);
  stale=signal(false);
  offline=signal(false);
  copied=signal(false);
  loading=signal(false);
  modelError=signal(false);
  wire=signal(false);
  grid=signal(true);
  still=signal(false);
  viewer=signal<Viewer|null>(null);
  info=computed(()=>this.viewer()?.stats);
  renderView=signal('preview');
  camera=signal('perspective');
  elapsed=signal(0);
  speed=signal(1);
  posed=signal(false);
  duration=computed(()=>this.info()?.clipDurations[this.clip()]??0);
  playing=signal(false);
  clip=signal(0);
  waveform=signal<number[]>([]);
  icons={model:'box',sound:'audio-lines',scene:'clapperboard',procedural:'file-code'};
  labels={model:'Model',sound:'Sound',scene:'Scene',procedural:'Script'};
  filters=[{key:'',name:'All'},{key:'model',name:'Models'},{key:'map',name:'Maps'},{key:'sound',name:'Sounds'},{key:'scene',name:'Scenes'},{key:'procedural',name:'Scripts'}];
  assets=computed(()=> (this.doc()?.assets??[]).map((a):Asset=>{
    const raw=this.tags()?.byId[a.id]??[];
    const tags=this.demo()?raw.filter(t=>t!=='Unlinked'):raw;
    return {...a,tags:this.mapped()[a.id]===undefined?tags:[...(this.mapped()[a.id]?['Map']:[]),...tags.filter(t=>t!=='Map')]};
  }));
  tagOptions=computed(()=>[...new Set((this.copper()?this.models():this.assets()).flatMap(a=>a.tags??[]))].sort());
  dependencies=computed(()=>this.assets().filter(a=>a.uses.includes(this.selected()?.path??'')));
  typeMatch(a:Asset,kind:string){return !kind||a.kind===kind||(kind==='map'&&a.tags?.includes('Map'));}
  models=computed(()=>this.assets().filter(a=>a.kind==='model'));
  visible=computed(()=> {
    if(this.separate())return [];
    const q=this.query().trim().toLowerCase(),kind=this.copper()?'model':this.filter();
    return this.assets().filter(a=>this.typeMatch(a,kind)&&this.tagSet().every(t=>a.tags?.includes(t))&&(!q||[a.name,a.path,...a.aliases,...a.uses,...a.tags??[],...a.facts?.clips??[]].some(v=>v.toLowerCase().includes(q))));
  });
  selected=computed(()=> this.assets().find(a=>a.id===this.key()));
  demo=computed(()=>this.project()==='workshop');
  source=computed(()=>'/api/projects/'+this.project()+'/assets/'+this.key()+'/file?v='+(this.selected()?.version ?? this.selected()?.mtime));
  @ViewChild('surface',{static:true}) surface!:ElementRef<HTMLElement>;
  @ViewChild('search',{static:true}) search!:ElementRef<HTMLInputElement>;
  @ViewChild('list',{static:true}) list!:ElementRef<HTMLElement>;
  private media?: AbortController;
  @ViewChild('inspector',{static:true}) inspector!:ElementRef<HTMLElement>;
  private epoch=0;
  private running=false;
  private timer = setInterval(()=>{void this.sync();void this.poll();},4000);

  constructor(){
    this.loadMap();void this.sync();void this.poll();
    effect(cleanup=>{
      const viewer=this.viewer();
      if(!viewer||!this.playing()||!this.art())return;
      const clock=setInterval(()=>this.elapsed.set(viewer.time()),40);
      cleanup(()=>clearInterval(clock));
    });
  }
  unload(){
    this.flight.set(false);this.perf.set('');
    this.media?.abort();this.viewer.set(null);this.playing.set(false);this.loading.set(false);
  }
  ngOnDestroy(){this.tagGeneration++;clearTimeout(this.tagTimer);clearInterval(this.timer);this.unload();}
  @HostListener('window:keydown',['$event'])
  shortcuts(e:KeyboardEvent) {
    if(document.querySelector('dialog[open],:popover-open'))return;
    if(e.key==='Escape'&&this.alerts()){this.alerts.set(false);return;}
    if(e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement)return;
    if(e.key==='Escape'&&this.preview.state()){this.preview.transport.stop();return;}
    if(this.separate()||this.topic())return;
    if(e.key==='Escape'&&this.flight()){this.fly(false);return;}
    if(e.key==='Escape'&&this.menu()){this.menu.set(false);return;}
    if (e.key==='Escape') {this.full.set(false);return;}
    if (e.key==='/' && !(e.target instanceof HTMLInputElement)) {e.preventDefault();if(this.collapsed())this.collapse();requestAnimationFrame(()=>this.search.nativeElement.focus());}
  }
  async read<T>(url:string):Promise<T>{
    const r=await fetch('/api/'+url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
    if (!r.ok) throw Error(String(r.status));
    return r.json();
  }
  async sync() {
    if(this.running) return;
    this.running=true;
    const epoch=this.epoch;
    try {
      const [projects,report]=await Promise.all([this.read<Project[]>('projects'),this.read<Report>('projects/workshop/report')]);
      if (this.epoch!==epoch) return;
      this.projects.set(projects);this.report.set(report);
      const id=projects.some(p=>p.id===this.project()) ? this.project() : 'workshop';
      this.project.set(id);
      const doc=await this.read<Snapshot>('projects/'+id+'?since='+(this.doc()?.revision || ''));
      if (this.epoch!==epoch) return;
      this.offline.set(false);this.stale.set(doc.failed);
      if (!doc.assets) return;
      const old=this.selected();
      if(this.doc()?.id!==doc.id){this.tags.set(null);this.loadMap();}
      this.doc.set(doc);
      if(doc.revision&&!doc.failed)void this.refreshTags();
      const notice=this.pendingNotice;
      if(notice&&notice.project===id){this.pendingNotice=undefined;this.follow(notice);return;}
      const next=this.preferred();
      if (!next){this.unload();this.key.set('');return;}
      if (!old || old.id!==next.id || old.version!==next.version || old.mtime!==next.mtime || old.path!==next.path) this.select(next);
    } catch {if(this.epoch===epoch)this.offline.set(true);}
    finally {this.running=false;if(this.epoch!==epoch)void this.sync();}
  }
  switchProject(id:string){
    if(id===this.project())return;
    this.pendingNotice=undefined;this.wide.set(false);this.mode.set('Modeling');
    this.preview.transport.clear();this.epoch++;
    localStorage.setItem('project',id);
    this.unload();this.doc.set(null);this.project.set(id);
    this.tagGeneration++;clearTimeout(this.tagTimer);this.tags.set(null);this.topic.set(null);this.menu.set(false);this.brief.set('');
    this.query.set('');this.filter.set('');this.tagSet.set([]);this.key.set('');this.stale.set(false);
    this.list.nativeElement.scrollTop=0;
    void this.sync();
  }
  chooseFilter(f:string){this.tagSet.set([]);this.filter.set(f);this.list.nativeElement.scrollTop=0;}
  size(n:number){return n>=1048576?(n/1048576).toFixed(2)+' MB':Math.max(1,Math.round(n/1024))+' KB';}
  fileName(p:string){return p.split('/').pop()!;}
  select(a:Asset){
    this.subject.set('Discuss');this.runId.set('');this.wide.set(false);this.evidence.set('');
    this.topic.set(null);this.menu.set(false);this.mode.set('Modeling');this.brief.set('');
    this.preview.transport.stop();
    this.unload();
    const signal=(this.media=new AbortController()).signal;
    this.wire.set(false);this.grid.set(true);this.clip.set(0);
    this.elapsed.set(0);this.speed.set(1);this.posed.set(false);
    this.camera.set('perspective');this.renderView.set('preview');
    this.inspector.nativeElement.scrollTop=0;
    this.modelError.set(false);this.copied.set(false);this.still.set(false);
    this.key.set(a.id);
    localStorage.setItem('selection:'+this.project(),a.id);
    if(a.kind==='model')localStorage.setItem('model:'+this.project(),a.id);
    this.waveform.set([]);
    this.loading.set(a.kind==='model');
    if(this.separate()||this.copper()){this.loading.set(false);return;}
    if(a.kind==='model') void this.loadModel(this.source(),signal);
    if(a.kind==='sound' && a.bytes<16000000) void this.loadWave(this.source(),signal);
  }
  async loadModel(url:string,signal:AbortSignal){
    try {
      const {renderAsset}=await import('./viewport');
      if(signal.aborted)return;
      const model=await renderAsset(this.surface.nativeElement,url,signal);
      if(signal.aborted){model.dispose();return;}
      this.viewer.set(model);
    }catch{ if(!signal.aborted)this.modelError.set(true); }
    finally{if(!signal.aborted)this.loading.set(false);}
  }
  async loadWave(url:string,signal:AbortSignal){
    try{
      const bytes=await (await fetch(url,{signal})).arrayBuffer();
      const audio=await new OfflineAudioContext(1,1,24000).decodeAudioData(bytes);
      if(signal.aborted)return;
      const data=audio.getChannelData(0), peaks:number[]=[];
      for(let i=0;i<156;i++){
        let value=0;
        for(let j=Math.floor(i*data.length/156);j<(i+1)*data.length/156;j++)value=Math.max(value,Math.abs(data[j]));
        peaks.push(value);
      }
      const max=Math.max(...peaks,.001);
      this.waveform.set(peaks.map(v=>5+91*v/max));
    }catch{/* Native playback remains available when decoding a waveform fails. */}
  }
  angle(name:string){this.camera.set(name);this.viewer()?.angle(name);}
  showRender(){if(this.playing())this.playback(this.clip(),false);this.still.set(true);}
  toggleWire(){this.wire.update(v=>!v);this.viewer()?.wire(this.wire());}
  toggleGrid(){this.grid.update(v=>!v);this.viewer()?.grid(this.grid());}
  playback(i=this.clip(),play=!this.playing()){
    this.clip.set(i);this.posed.set(true);this.playing.set(play&&this.duration()>0);
    this.viewer()?.play(i,this.playing());this.elapsed.set(this.viewer()?.time()??0);
  }
  seek(t:number){
    this.playing.set(false);this.posed.set(true);
    this.viewer()?.seek(this.clip(),t);this.elapsed.set(this.viewer()?.time()??0);
  }
  rate(scale:number){this.speed.set(scale);this.viewer()?.speed(scale);}
  rest(){this.playing.set(false);this.posed.set(false);this.viewer()?.rest();this.elapsed.set(0);}
  async copy(file:string){
    try{await navigator.clipboard.writeText('res://'+file);this.copied.set(true);setTimeout(()=>this.copied.set(false),1400);}
    catch{this.copied.set(false);}
  }
}
bootstrapApplication(Workspace).catch(error=>console.error(error));
