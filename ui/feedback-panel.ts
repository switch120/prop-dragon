import {OptimizationQueue} from './optimization-queue';
import {WorkspaceFrame} from './frame';
import {FeedbackCompare,digest,type Decision,type Preview} from './feedback-compare';
import {FeedbackMedia} from './feedback-media';
import {FeedbackModel} from './feedback-model';
import {ListPlayer} from './list-player';
import {afterNextRender,Injector,HostListener,effect,untracked,inject,Component,ElementRef,computed,input,linkedSignal,output,signal,viewChild} from '@angular/core';
import {Icon} from './icon';
import type {Asset} from './findings';
import {blankReview,conflict,feedback,packet,readReview,restorePass,reason,type Capture,type Feedback,type Review} from './feedback';
import {formatName} from '../api/wav';

function load(key:string){
  try{
    const raw=localStorage.getItem(key);
    return {raw,review:readReview(raw),error:''};
  }catch{return {raw:null,review:blankReview(),error:'Could not open local feedback. Check device storage before continuing.'};}
}

@Component({selector:'pd-feedback',imports:[Icon,OptimizationQueue,FeedbackCompare,FeedbackMedia,FeedbackModel],templateUrl:'./feedback-panel.html',styleUrl:'./feedback-panel.css'})
export class FeedbackPanel {
  optimizations=viewChild(OptimizationQueue);
  frame=inject(WorkspaceFrame);
  scope=input('');
  project=input.required<string>();
  title=input.required<string>();
  assets=input.required<Asset[]>();
  unavailable=input(false);
  visit=output<Asset>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private store=linkedSignal(()=>load(this.scope()));
  review=computed(()=>this.store().review);
  rows=computed(()=>this.review().passes[this.review().pass]);
  queued=computed(()=>this.rows().filter(r=>r.state==='queued'));
  ids=computed(()=>new Set(this.queued().map(r=>r.asset)));
  current=linkedSignal<Feedback|null>(()=>{this.scope();return null;});
  error=computed(()=>this.store().error);
  notice=signal('');
  formatName=formatName;
  reason=reason;
  index=computed(()=>new Map(this.assets().map(a=>[a.id,a])));
  ready=computed(()=>this.unavailable()?[]:packet(this.project(),this.title(),this.review(),this.assets()).items);
  asset(row:Feedback){return this.index().get(row.asset);}
  status(row:Feedback){return this.unavailable()?'Refresh project first':conflict(row,this.asset(row));}

  opening=output<void>();
  resolve=input.required<(id:string,version:string)=>string>();
  source=linkedSignal<{row:Feedback;url:string}|null>(()=>{this.store();return null;});
  private player=inject(ListPlayer);
  private injector=inject(Injector);
  private thumbnails=new Map<string,string>();
  private origin?:{scroll:number;focus:HTMLElement|null};
  detail=computed(()=>this.frame.page()==='Feedback'&&!!(this.viewing()||this.source()||this.preparing()||this.current()));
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
    try{
      const url=this.original(row)||this.resolve()(row.asset,row.version);
      this.enter();this.source.set({row,url});
    }catch{this.notice.set('This model is unavailable. Reopen the project to refresh it.');}
  }
  compare(row:Feedback){this.enter();this.viewing.set(row);}
  editNote(row:Feedback){this.enter();this.current.set(row);}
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
    if(this.detail())this.back();
    else this.sheet().nativeElement.close();
  }
  @HostListener('document:keydown.escape',['$event'])
  escape(e:Event){
    if(!(e instanceof KeyboardEvent)||e.defaultPrevented||e.repeat||this.frame.page()!=='Feedback'||document.querySelector('dialog:modal,:popover-open'))return;
    e.preventDefault();
    if(this.optimizations()?.viewing()){this.optimizations()?.back();return;}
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
  viewing=linkedSignal<Feedback|null>(()=>{this.store();return null;});
  previews=linkedSignal<Record<string,Preview>>(()=>{this.store();return {};});
  plans=signal<{row:Feedback;air:number;selected:boolean}[]>([]);
  hasProps=computed(()=>this.plans().some(p=>p.row.kind==='model'));
  held=1;
  offset=0;
  count=computed(()=>this.plans().filter(v=>v.selected).length);
  missing=computed(()=>this.ready().filter(r=>!this.previews()[r.id]&&
    (r.kind==='model'&&/\.glb$/i.test(r.path)||r.kind==='sound'&&/\.wav$/i.test(r.path))));
  private serial=0;
  constructor(){
    effect(()=>{
      if(this.frame.page()==='Feedback'&&!this.unavailable()){
        this.scope();this.revision();
        untracked(()=>void this.refresh());
      }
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
  prepare(){
    this.enter();
    this.plans.set(this.missing().map((row,i)=>({row,air:1,selected:i<8})));
    this.notice.set('');this.preparing.set(true);this.top();
  }
  top(){this.sheet().nativeElement.scrollTop=0;}
  changePlan(i:number,value:Partial<{air:number;selected:boolean}>){
    this.plans.update(list=>list.map((p,j)=>j===i?{...p,...value}:p));
  }
  unchanged(){
    if(localStorage.getItem(this.scope())!==this.store().raw)throw Error('Feedback changed. Reopen the queue.');
  }
  async sync(){
    if(this.busy()||this.unavailable()||!this.preparing())return;
    this.busy.set(true);this.notice.set('Planning and rendering local copies…');
    const scope=this.scope();
    try{
      this.unchanged();
      const items=await Promise.all(this.plans().filter(v=>v.selected).map(async({row,air})=>{
        if(this.status(row))throw Error('Refresh the project before syncing.');
        return {key:await this.key(row),asset:row.asset,version:row.version,use:row.use,note:row.note,
          references:await this.hash(Object.entries(row.dependencies).sort()),source:row.capture.sourceHash,
          profile:row.kind==='model'?{held:this.held,air,y:this.offset}:undefined};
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
        this.previews.update(all=>({...all,[row.id]:updated}));this.notice.set('');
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
    this.notice.set('');
    const draft=this.rows().find(r=>r.state==='draft'&&r.asset===asset?.id&&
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
    this.viewing.set(null);this.source.set(null);this.preparing.set(false);
    this.current.set(null);this.origin=undefined;
  }
  showQueue(){
    if(this.detail()){this.back();return;}
    this.current.set(null);
    if(this.sheet().nativeElement.matches(':modal')){
      this.sheet().nativeElement.close();this.frame.open('Feedback',this.sheet().nativeElement);
    }
    void this.refresh();
  }
  select(pass:number){
    this.player.transport.stop();
    if(pass===this.review().passes.length)this.save({pass,passes:[...this.review().passes,[]]});
    else this.save({...this.review(),pass});
  }
  private put(row:Feedback){
    const passes=this.review().passes.slice(),pass=this.review().pass;
    const next={...row,updated:new Date().toISOString()};
    passes[pass]=[next,...passes[pass].filter(r=>r.id!==row.id)];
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
        this.back();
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
    const i=this.rows().findIndex(r=>r.id===this.lastAsset);
    afterNextRender(()=>{
      const button=this.sheet().nativeElement.querySelectorAll('.cards article')[i]?.querySelector<HTMLButtonElement>('.open-asset');
      button?.focus({preventScroll:true});
      button?.scrollIntoView({block:'center'});
    },{injector:this.injector});
  }
  go(asset:Asset,row:Feedback){
    this.lastAsset=row.id;
    this.sheet().nativeElement.close();this.visit.emit(asset);
  }
  async restore(input:HTMLInputElement){
    const file=input.files?.[0],scope=this.scope();
    input.value='';
    if(!file||this.unavailable())return;
    try{
      if(file.size>5*1024*1024)throw Error();
      const raw=await file.text();
      if(scope!==this.scope()||this.unavailable()||!this.sheet().nativeElement.open)return;
      const rows=restorePass(raw,this.project(),this.assets());
      const passes=this.review().passes;
      if(this.save({pass:passes.length,passes:[...passes,rows]})){
        this.notice.set('Restored '+rows.length+' notes in a new pass.');
      }
    }catch{this.notice.set('Could not restore this export. Check the project and source versions. Earlier passes are unchanged.');}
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
