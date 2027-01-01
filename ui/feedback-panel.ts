import {NgTemplateOutlet} from '@angular/common';
import {OptimizationQueue} from './optimization-queue';
import {Desktop,type GameCompatibility,type GameChangeStatus} from './desktop';
import {WorkspaceFrame} from './frame';
import {FeedbackCompare,digest,type Decision,type Preview} from './feedback-compare';
import {FeedbackMedia} from './feedback-media';
import {FeedbackModel} from './feedback-model';
import {ListPlayer} from './list-player';
import {afterNextRender,Injector,HostListener,effect,untracked,inject,Component,ElementRef,computed,input,linkedSignal,output,signal,viewChild} from '@angular/core';
import {Icon} from './icon';
import type {Asset} from './findings';
import {blankReview,conflict,originalState,feedback,packet,readReview,restorePass,reason,type Capture,type Feedback,type Review} from './feedback';
import {throwProfile,matchesThrow,type ThrowProfile} from '../api/feedback-profiles';
import {formatName} from '../api/wav';

function load(key:string){
  try{
    const raw=localStorage.getItem(key);
    return {raw,review:readReview(raw),error:''};
  }catch{return {raw:null,review:blankReview(),error:'Could not open local feedback. Check device storage before continuing.'};}
}

@Component({selector:'pd-feedback',imports:[NgTemplateOutlet,Icon,OptimizationQueue,FeedbackCompare,FeedbackMedia,FeedbackModel],templateUrl:'./feedback-panel.html',styleUrl:'./feedback-panel.css'})
export class FeedbackPanel {
  optimizations=viewChild(OptimizationQueue);
  frame=inject(WorkspaceFrame);
  desktop=inject(Desktop);
  optimizationMode=linkedSignal(()=>{this.scope();return false;});
  activeId=linkedSignal(()=>{this.scope();return '';});
  active=computed(()=>this.rows().find(row=>row.id===this.activeId())??this.rows()[0]);
  position=computed(()=>this.rows().indexOf(this.active()));
  pending=computed(()=>this.queued().filter(row=>this.previews()[row.id]?.decision==='pending'&&!this.status(row)));
  focusRow(row:Feedback,focus=false){
    if(!row||this.busy())return;
    this.player.transport.stop();
    this.current.set(null);this.source.set(null);
    this.activeId.set(row.id);
    afterNextRender(()=>{
      const sheet=this.sheet().nativeElement;
      const el=sheet.querySelector<HTMLButtonElement>('.ticket[aria-current=true]');
      if(focus)el?.focus({preventScroll:true});
      el?.scrollIntoView({block:'nearest'});
      sheet.querySelector('.inspector-body')?.scrollTo(0,0);
    },{injector:this.injector});
  }
  move(n:number){this.focusRow(this.rows()[this.position()+n],true);}
  label(row:Feedback){
    if(row.state==='removed')return 'Removed';
    if(this.installed(row))return 'Applied';
    if(this.restored(row))return 'Original restored';
    if(this.needsReview(row))return 'Needs review';
    const status=this.status(row);
    if(status==='Folder disconnected'||status==='Source unavailable')return status;
    if(status==='Source unverified')return 'Unverified';
    if(status)return status==='Refresh project first'?'Check project':'Out of date';
    if(row.state==='draft')return 'Draft';
    const p=this.previews()[row.id];
    return !p?(this.native()?'Queued':'Private reminder'):p.decision==='pending'?'To review':p.decision==='approved'?'Approved':'Rejected';
  }
  installed(row:Feedback){return this.disk()?.installed?.includes(this.previews()[row.id]?.token)??false;}
  restored(row:Feedback){return this.disk()?.restoredTokens?.includes(this.previews()[row.id]?.token)??false;}
  private needsReview(row:Feedback){
    return this.disk()?.reviewAgain?.includes(this.previews()[row.id]?.token)??false;
  }
  fileLabel(path:string){
    return this.disk()?.files?.find(f=>f.path===path)?.state??'Feedback saved';
  }
  eligible(row:Feedback){return this.installable()&&this.approved().includes(row)&&this.supported(row);}
  openBatch(){
    this.open();
    this.optimizationMode.set(true);
    afterNextRender(()=>{
      if(!this.optimizationMode())return;
      this.optimizations()?.open.set(true);
      this.sheet().nativeElement.querySelector<HTMLElement>('#feedback-title')?.focus();
    },{injector:this.injector});
  }
  toggleOptimizations(){
    if(this.optimizationMode()&&this.optimizations()?.back()===false)return;
    this.player.transport.stop();
    this.optimizationMode.update(v=>!v);
    this.current.set(null);this.source.set(null);
    this.optimizations()?.open.set(true);
  }
  scope=input('');
  project=input.required<string>();
  title=input.required<string>();
  assets=input.required<Asset[]>();
  unavailable=input(false);
  folderMissing=input(false);
  connecting=input(false);
  linkFailed=input(false);
  baselines=input<ReadonlyMap<string,string>>();
  originalCheck(row:Feedback){
    if(this.connecting())return 'checking';
    if(this.linkFailed()||this.unavailable())return 'unverified';
    if(this.disconnected(row))return 'disconnected';
    return originalState(row,this.asset(row),this.baselines()?.get(row.id));
  }
  reconnect=output<void>();
  disconnected(row:Feedback){
    return this.folderMissing()&&row.asset.startsWith('file:')&&!this.asset(row);
  }
  visit=output<Asset>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private store=linkedSignal(()=>load(this.scope()));
  review=computed(()=>this.store().review);
  rows=computed(()=>this.review().passes[this.review().pass]);
  queued=computed(()=>this.rows().filter(r=>r.state==='queued'));
  ids=computed(()=>new Set(this.queued().filter(r=>!r.asset.startsWith('file:')||!this.status(r)).map(r=>r.asset)));
  refreshLinks(){this.store.set(load(this.scope()));}
  current=linkedSignal<Feedback|null>(()=>{this.scope();return null;});
  error=computed(()=>this.store().error);
  notice=linkedSignal(()=>{this.scope();return '';});
  formatName=formatName;
  reason=reason;
  index=computed(()=>new Map(this.assets().map(a=>[a.id,a])));
  ready=computed(()=>{
    if(this.unavailable())return [];
    const items=packet(this.project(),this.title(),this.review(),this.assets()).items;
    return this.linkFailed()||this.connecting()?items.filter(row=>!row.asset.startsWith('file:')):items;
  });
  asset(row:Feedback){return this.index().get(row.asset);}
  status(row:Feedback){
    if(row.asset.startsWith('file:')&&(this.linkFailed()||this.connecting()))return 'Source unverified';
    return this.disconnected(row)?'Folder disconnected':this.unavailable()?'Refresh project first':conflict(row,this.asset(row));
  }

  inspectChanges=output<void>();
  opening=output<void>();
  resolve=input.required<(id:string,version:string)=>string>();
  source=linkedSignal<{row:Feedback;url:string}|null>(()=>{this.store();return null;});
  private player=inject(ListPlayer);
  private injector=inject(Injector);
  private thumbnails=new Map<string,string>();
  private origin?:{scroll:number;focus:HTMLElement|null};
  detail=computed(()=>this.frame.page()==='Feedback'&&this.preparing());
  private thumbKey(r:Feedback){return JSON.stringify([this.scope(),r.id,r.version]);}
  summary(row:Feedback,preview:Preview){
    const text=preview.info.summary,format=row.format&&' · '+formatName(row.format);
    return format&&text.endsWith(format)?text.slice(0,-format.length):text;
  }
  thumbnail(row:Feedback){
    if(row.kind!=='model')return '';
    const local=this.thumbnails.get(this.thumbKey(row));
    if(local)return local;
    if(!this.native()||this.status(row))return '';
    return '/api/projects/'+this.project()+'/assets/'+row.asset+'/thumbnail?v='+encodeURIComponent(row.version);
  }
  original(row:Feedback){
    const staged=this.previews()[row.id];
    return staged?this.base()+'/'+staged.token+'/original':'';
  }
  private enter(){
    const el=this.sheet().nativeElement;
    this.origin={scroll:el.scrollTop,focus:el.querySelector<HTMLElement>(':focus')};
    this.player.transport.stop();this.notice.set('');
    afterNextRender(()=>{
      if(!this.detail())return;
      this.top();el.querySelector<HTMLElement>('#feedback-title')?.focus({preventScroll:true});
    },{injector:this.injector});
  }
  inspect(row:Feedback){
    if(row.asset.startsWith('file:')&&this.status(row))return;
    try{
      const url=this.original(row)||this.resolve()(row.asset,row.version);
      this.player.transport.stop();this.source.set({row,url});
    }catch{this.notice.set('This model is unavailable. Reopen the project to refresh it.');}
  }
  editNote(row:Feedback){this.player.transport.stop();this.current.set(row);}
  back(){
    if(this.busy()&&this.preparing())return;
    const origin=this.origin;
    this.resetView();
    this.notice.set('');
    afterNextRender(()=>{
      const sheet=this.sheet().nativeElement;
      if(!sheet.open||this.detail())return;
      sheet.scrollTop=origin?.scroll??0;
      (origin?.focus?.isConnected?origin.focus:sheet.querySelector<HTMLElement>('#feedback-title'))?.focus({preventScroll:true});
    },{injector:this.injector});
  }
  close(){
    if(this.optimizations()?.back()===false)return;
    if(this.detail())this.back();
    else this.sheet().nativeElement.close();
  }
  @HostListener('document:keydown.escape',['$event'])
  escape(e:Event){
    if(!(e instanceof KeyboardEvent)||e.defaultPrevented||e.repeat||this.frame.page()!=='Feedback'||document.querySelector('dialog:modal,:popover-open'))return;
    e.preventDefault();
    if(this.optimizations()?.viewing()){this.optimizations()?.back();return;}
    if(this.current()||this.source()){this.current.set(null);this.source.set(null);return;}
    if(this.optimizationMode()){this.toggleOptimizations();return;}
    if(this.player.state())this.player.transport.stop();
    else this.close();
  }
  native=input(false);
  revision=input('');
  enabled=computed(()=>this.native()&&/^[0-9a-f]{16}$/.test(this.project()));
  base=computed(()=>'/api/copper/library/'+this.project()+'/feedback');
  busy=signal(false);
  provider=signal('');
  preparing=linkedSignal(()=>{this.store();return false;});

  previews=linkedSignal<Record<string,Preview>>(()=>{this.store();return {};});
  plans=signal<({row:Feedback;selected:boolean}&ThrowProfile)[]>([]);
  private compatibility=linkedSignal<GameCompatibility>(()=>{this.scope();this.revision();return {};});
  matchesThrow=matchesThrow;
  gameProfile(row:Feedback){
    return this.compatibility().canPatchThrows&&this.installable()&&row.kind==='model'?throwProfile(row.path):undefined;
  }
  soundWarning(row:Feedback,compatibility=this.compatibility()){
    if(!compatibility.redirectedSounds)return 'Could not check the game’s sound routes.';
    return compatibility.redirectedSounds.includes(row.asset)?'This cue is redirected. Review the active sound file first.':'';
  }
  invalidProfile=computed(()=>this.plans().some(({selected,row,air,y,held})=>selected&&row.kind==='model'&&
    (![air,held].every(n=>Number.isFinite(n)&&n>=.01&&n<=10)||!Number.isFinite(y)||Math.abs(y)>10)));
  count=computed(()=>this.plans().filter(v=>v.selected).length);
  missing=computed(()=>this.ready().filter(r=>!this.previews()[r.id]&&
    (r.kind==='model'&&/\.glb$/i.test(r.path)||r.kind==='sound'&&/\.wav$/i.test(r.path))));
  installable=computed(()=>this.enabled()&&!!window.dragon?.gameChanges);
  // Never carry verified file states across a project switch or a new scan.
  private disk=linkedSignal<GameChangeStatus|undefined>(()=>{
    this.scope();this.project();this.revision();this.unavailable();return undefined;
  });
  undoFiles=computed(()=>this.disk()?.undo??[]);
  private passKey=computed(()=>JSON.stringify([this.scope(),this.review().pass]));
  excluded=linkedSignal<string[]>(()=>{this.passKey();return [];});
  approved=computed(()=>this.ready().filter(row=>this.previews()[row.id]?.decision==='approved'&&!this.installed(row)&&!this.restored(row)&&!this.needsReview(row)));
  supported(row:Feedback,preview=this.previews()[row.id],compatibility=this.compatibility()){
    if(row.kind==='sound')return /\.wav$/i.test(row.path)&&!this.soundWarning(row,compatibility);
    return !!compatibility.canPatchThrows&&matchesThrow(row.path,preview?.info.profile);
  }
  selections=computed(()=>this.approved().filter(row=>this.supported(row)&&!this.excluded().includes(row.id)));
  choose(row:Feedback,checked:boolean){
    this.excluded.update(ids=>checked?ids.filter(id=>id!==row.id):[...ids,row.id]);
  }
  batchProblem=computed(()=>{
    const rows=this.selections();
    if(this.desktop.playing())return 'Stop the game to apply or undo changes.';
    if(rows.length>8)return 'Select up to eight changes.';
    if(new Set(rows.map(r=>r.asset)).size!==rows.length)return 'Select only one change per asset.';
    return '';
  });
  private historyRequest=0;
  private async history(){
    const request=++this.historyRequest;
    const scope=this.scope(),project=this.project();
    if(!this.installable())return;
    try{
      const result=await window.dragon?.gameChanges?.({project,action:'status'});
      if(request!==this.historyRequest||this.scope()!==scope||this.project()!==project)return;
      this.compatibility.set(result?.value??{});
      this.disk.set(result?.value);
    }catch{
      if(request===this.historyRequest&&this.scope()===scope){
        this.compatibility.set({});this.disk.set(undefined);
      }
    }
  }
  async changeGame(action:'apply'|'undo'){
    const send=window.dragon?.gameChanges;
    if(!send||this.busy()||!this.installable()||this.unavailable()||this.desktop.playing()||action==='apply'&&this.batchProblem())return;
    const project=this.project(),scope=this.scope();
    this.busy.set(true);
    this.notice.set('Checking files and approvals…');
    try{
      const request={project,action};
      const items=[];
      if(action==='apply'){
        this.unchanged();
        for(const row of this.selections()){
          const p=this.previews()[row.id];
          if(p.key!==await this.key(row)||this.status(row))throw Error('Review the latest version first.');
          items.push({key:p.key,token:p.token,digest:p.info.digest});
        }
        if(this.current()||!items.length||items.length>8)throw Error('Select up to eight approved copies.');
        this.unchanged();
      }
      if(scope!==this.scope()||project!==this.project())return;
      const {value,error}=await send(action==='apply'?{...request,items}:request);
      if(this.scope()!==scope)return;
      if(!value)throw Error(error||'Could not confirm the game changes.');
      this.disk.set(value);
      if(value.cancelled){this.notice.set('Cancelled. No game files changed.');return;}
      if(action==='undo')this.excluded.set(this.approved().map(row=>row.id));
      this.notice.set((action==='undo'?'Restored '+value.restored+(value.restored===1?' file.':' files.'):
        'Applied '+value.applied+(value.applied===1?' approved copy.':' approved copies.'))+
        ' Choose Play game to try it.');
    }catch(e){if(scope===this.scope())this.notice.set((e as Error).message);}
    finally{this.busy.set(false);void this.history();}
  }
  private serial=0;
  constructor(){
    effect(()=>{
      const reviewing=this.frame.page()==='Feedback';
      this.scope();this.project();this.revision();this.unavailable();
      this.historyRequest++;
      if(this.unavailable())return;
      if(reviewing||this.ids().size)untracked(()=>{if(!this.busy())void this.history();});
      if(reviewing)untracked(()=>void this.refresh());
    });
  }
  private hash(value:unknown){return digest(new TextEncoder().encode(JSON.stringify(value)));}
  private key(row:Feedback){
    return this.hash([this.scope(),row.id,row.updated,row.version,row.asset,row.note,row.use,row.capture,Object.entries(row.dependencies).sort()]);
  }
  private async request(path:string,data:unknown){
    const body=JSON.stringify(data);
    if(new TextEncoder().encode(body).length>8192)throw Error('Select fewer items or shorten the notes.');
    const response=await fetch(this.base()+path,{method:'POST',body,
      headers:{'Content-Type':'application/json','X-Copper-Action':'studio'}});
    const result=await response.json().catch(()=>null);
    if(!response.ok||!result)throw Error(result?.message||'Could not reach Studio.');
    return result;
  }
  // Inspect the current pass without entering Feedback or changing its selection.
  async inspectProject(){
    const scope=this.scope(),project=this.project(),pass=this.review().pass;
    const items=this.queued(),revision=this.revision(),request=++this.historyRequest;
    const current=()=>request===this.historyRequest&&this.revision()===revision&&this.scope()===scope&&
      this.project()===project&&this.review().pass===pass&&this.queued()===items;
    const history=await window.dragon?.gameChanges?.({project,action:'status'});
    if(!history?.value||!current())throw Error('Unavailable');
    const {files=[],installed=[],reviewAgain=[],restoredTokens=[],activity=[]}=history.value;
    this.disk.set(history.value);
    this.compatibility.set(history.value);
    const proposals:{path:string;state:string;summary:string}[]=[];
    for(let i=0;i<items.length;i+=100){
      const rows=items.slice(i,i+100),keys=await Promise.all(rows.map(r=>this.key(r)));
      if(!current())throw Error('Changed');
      const result=await this.request('/list',keys);
      if(!current())throw Error('Changed');
      for(const p of result.rows as Preview[]){
        const row=rows[keys.indexOf(p.key)];
        if(!row||p.decision!=='approved'||installed.includes(p.token)||restoredTokens.includes(p.token))continue;
        const script=p.info.profile&&/^assets\/supplies\/(shockwave|snare|vortex)\.glb$/.test(row.path);
        const supported=this.supported(row,p,history.value);
        proposals.push({path:script?'game/field_supplies.gd':row.path,
          state:reviewAgain.includes(p.token)||this.status(row)?'Needs review':supported?'Approved, waiting to apply':'Preview only',
          summary:(script?row.path+' · ':'')+p.info.summary});
      }
    }
    return {files,proposals,activity};
  }
  private async refresh(){
    const id=++this.serial,scope=this.scope();
    this.provider.set('');
    if(!this.enabled()||this.unavailable()||!this.queued().length)return;
    const rows=this.queued();
    try{
      const keys=await Promise.all(rows.map(r=>this.key(r)));
      const previews:Record<string,Preview>={};
      for(let i=0;i<keys.length;i+=100){
        if(id!==this.serial||scope!==this.scope())return;
        const result=await this.request('/list',keys.slice(i,i+100));
        if(id!==this.serial||scope!==this.scope())return;
        for(const p of result.rows as Preview[])previews[rows[keys.indexOf(p.key)].id]=p;
        this.provider.set(result.available?result.provider:'offline');
      }
      this.previews.set(previews);
    }catch(e){if(id===this.serial)this.notice.set('Cannot load previews. '+(e as Error).message);}
  }
  async prepare(){
    if(this.busy())return;
    const scope=this.scope(),review=this.review();
    if(this.installable()){
      this.busy.set(true);
      try{await this.history();}finally{this.busy.set(false);}
      if(this.scope()!==scope||this.review()!==review||this.unavailable()||!this.sheet().nativeElement.open)return;
    }
    this.enter();
    let remaining=8;
    this.plans.set(this.missing().map(row=>{
      const blocked=this.installable()&&row.kind==='sound'&&this.soundWarning(row);
      const selected=!blocked&&remaining>0;
      if(selected)remaining--;
      return {row,...(this.gameProfile(row)??{held:1,y:0,air:1}),selected};
    }));
    this.notice.set('');this.preparing.set(true);this.top();
  }
  top(){this.sheet().nativeElement.scrollTop=0;}
  changePlan(i:number,value:Partial<ThrowProfile&{selected:boolean}>){
    this.plans.update(list=>list.map((p,j)=>j===i?{...p,...value}:p));
  }
  unchanged(){
    if(localStorage.getItem(this.scope())!==this.store().raw)throw Error('Feedback changed. Reopen the queue.');
  }
  async sync(){
    if(this.busy()||this.unavailable()||!this.preparing()||this.invalidProfile()||!this.count()||this.count()>8)return;
    this.busy.set(true);this.notice.set('Planning and rendering local copies…');
    const scope=this.scope();
    try{
      this.unchanged();
      const items=await Promise.all(this.plans().filter(v=>v.selected).map(async({row,air,held,y})=>{
        if(this.status(row))throw Error('Refresh the project before syncing.');
        return {key:await this.key(row),asset:row.asset,version:row.version,use:row.use,note:row.note,
          references:await this.hash(Object.entries(row.dependencies).sort()),source:row.capture.sourceHash,
          profile:row.kind==='model'?{held,air,y}:undefined};
      }));
      if(scope!==this.scope())return;
      const r=await this.request('/sync',{revision:this.revision(),items});
      if(scope!==this.scope())return;
      this.preparing.set(false);this.top();
      this.notice.set(r.staged+' copies ready for review.'+(r.skipped.length?' '+r.skipped.length+' unsupported edits stayed queued.':''));
    }catch(e){if(scope===this.scope())this.notice.set((e as Error).message);}
    finally{await this.refresh();this.busy.set(false);}
  }
  async decide(row:Feedback,value:Decision){
    if(this.busy()||this.status(row))return;
    const p=this.previews()[row.id],scope=this.scope();
    this.busy.set(true);
    try{
      this.unchanged();
      const updated=await this.request('/'+p.token+'/decision',{key:p.key,digest:p.info.digest,expected:p.decision,value});
      if(scope===this.scope()&&this.previews()[row.id]?.token===p.token){
        this.choose(row,true);
        this.previews.update(all=>({...all,[row.id]:updated}));
        this.notice.set(value==='approved'?row.name+' approved. '+(this.eligible(row)?'Included in Apply to game.':'Preview only.'):'');
        if(value!=='pending'&&this.active()?.id===row.id){
          const next=this.pending().find(r=>this.rows().indexOf(r)>this.position())??this.pending()[0];
          if(next){this.busy.set(false);this.focusRow(next);}
        }
      }
    }catch(e){this.notice.set((e as Error).message);}
    finally{this.busy.set(false);}
  }

  private save(review:Review){
    const state=this.store();
    try{
      if(localStorage.getItem(this.scope())!==state.raw){
        this.notice.set('Feedback changed in another window. Copy your edits and reopen the queue.');
        return false;
      }
      const raw=JSON.stringify(review);
      localStorage.setItem(this.scope(),raw);
      this.store.set({review,raw,error:''});
      if(!this.current())void this.refresh();
      this.notice.set('');
      return true;
    }catch{this.notice.set('Could not save. Copy your note and free some local storage.');return false;}
  }
  open(asset?:Asset,capture:Capture={},thumbnail=''){
    this.opening.emit();
    this.origin=undefined;
    this.provider.set('');
    this.store.set(load(this.scope()));
    this.optimizationMode.set(false);
    this.notice.set('');
    const draft=this.rows().find(r=>r.state==='draft'&&r.asset===asset?.id&&
      r.capture.finding===capture.finding&&
      r.capture.candidate?.sha256===capture.candidate?.sha256&&r.capture.trigger===capture.trigger&&
      r.capture.modelPath===capture.modelPath&&r.capture.clip===capture.clip&&!this.status(r));
    this.current.set(asset?(draft??feedback(asset,capture)):null);
    const row=this.current();
    if(thumbnail&&row){
      if(this.thumbnails.size>=48)this.thumbnails.delete(this.thumbnails.keys().next().value!);
      this.thumbnails.set(this.thumbKey(row),thumbnail);
    }
    if(asset)this.sheet().nativeElement.showModal();
    else this.frame.open('Feedback',this.sheet().nativeElement);
    this.top();if(asset||!this.provider())void this.refresh();
  }
  resetView(){
    this.player.transport.stop();
    this.source.set(null);this.preparing.set(false);
    this.current.set(null);this.origin=undefined;
  }
  showQueue(){
    if(this.frame.page()==='Feedback'){this.current.set(null);return;}
    this.current.set(null);
    if(this.sheet().nativeElement.matches(':modal')){
      this.sheet().nativeElement.close();this.frame.open('Feedback',this.sheet().nativeElement);
    }
    void this.refresh();
  }
  select(pass:number){
    this.player.transport.stop();this.source.set(null);this.activeId.set('');this.current.set(null);
    if(pass===this.review().passes.length)this.save({pass,passes:[...this.review().passes,[]]});
    else this.save({...this.review(),pass});
  }
  private put(row:Feedback){
    const passes=this.review().passes.slice(),pass=this.review().pass;
    const next={...row,updated:new Date().toISOString()};
    passes[pass]=passes[pass].some(r=>r.id===row.id)?passes[pass].map(r=>r.id===row.id?next:r):[next,...passes[pass]];
    return this.save({pass,passes});
  }
  edit(row:Feedback,changes:Partial<Pick<Feedback,'use'|'note'>>){
    const next={...row,...changes};
    this.current.set(next);
    if(row.state==='draft')this.put(next);
  }
  submit(row:Feedback){
    if(!row.note.trim()||this.status(row))return;
    const saved=this.queued().find(r=>r.id===row.id);
    const use=row.use.trim(),note=row.note.trim();
    const unchanged=saved&&saved.use===use&&saved.note===note;
    if(unchanged||this.put({...row,note,use,state:'queued'})){
      if(this.frame.page()==='Feedback'){
        this.current.set(null);this.activeId.set(row.id);
        if(!unchanged)void this.refresh();
        return;
      }
      this.current.set(null);this.sheet().nativeElement.close();
    }
  }
  remove(row:Feedback){
    this.player.transport.stop();
    this.put({...row,removedDraft:row.state==='draft',state:row.state==='removed'?(row.removedDraft?'draft':'queued'):'removed'});
  }
  private lastAsset?:string;
  resume(){
    this.open();
    const row=this.rows().find(r=>r.id===this.lastAsset);
    if(row)this.focusRow(row,true);
  }
  go(asset:Asset,row:Feedback){
    if(row.asset.startsWith('file:')&&this.status(row))return;
    this.lastAsset=row.id;
    this.sheet().nativeElement.close();this.visit.emit(asset);
  }
  verifyAsset=input.required<(a:Asset)=>Promise<Asset|undefined>>();
  async restore(input:HTMLInputElement){
    const file=input.files?.[0],scope=this.scope();
    input.value='';
    if(!file||this.unavailable()||this.busy())return;
    this.busy.set(true);
    try{
      if(file.size>5*1024*1024)throw Error();
      const raw=await file.text();
      if(scope!==this.scope()||this.unavailable()||!this.sheet().nativeElement.open)return;
      // A fresh browser hasn't seen these reminders. Read only referenced
      // local models, and recheck the project after each asynchronous read.
      const data=JSON.parse(raw);
      if(data?.project!==this.project()||data.schema!=='prop-dragon.feedback.v1'||!Array.isArray(data.items))throw Error();
      const verified=new Map<string,Asset>();
      for(const entry of data.items){
        const asset=this.index().get(entry?.asset);
        if(!asset?.id.startsWith('file:')||asset.kind!=='model'||verified.has(asset.id))continue;
        if(!entry.fileHash){
          this.notice.set('This older backup cannot verify the linked model. Keep the JSON and copy the reminder after checking the original file.');
          return;
        }
        if(asset.path!==entry.path||!(/^[a-f0-9]{64}$/).test(entry.fileHash))throw Error();
        const checked=await this.verifyAsset()(asset);
        if(scope!==this.scope()||this.unavailable()||!this.sheet().nativeElement.open)return;
        if(!checked||checked.fileHash!==entry.fileHash)throw Error();
        verified.set(asset.id,checked);
      }
      const rows=restorePass(raw,this.project(),this.assets().map(a=>verified.get(a.id)??a));
      const passes=this.review().passes;
      if(this.save({pass:passes.length,passes:[...passes,rows]})){
        this.notice.set('Restored '+rows.length+' notes in a new pass.');
      }
    }catch{if(scope===this.scope())this.notice.set('Could not restore this export. Check the project and source versions. Earlier passes are unchanged.');}
    finally{this.busy.set(false);}
  }
  download(){
    if(!this.ready().length)return;
    const result=packet(this.project(),this.title(),this.review(),this.assets());
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
    link.download='feedback-'+this.title().replace(/[^\p{L}\p{N}.-]+/gu,'-').slice(0,60)+'-pass-'+result.pass+'.json';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
}
