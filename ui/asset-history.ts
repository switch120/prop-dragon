import {Component,computed,effect,ElementRef,inject,input,signal,viewChild,viewChildren} from '@angular/core';
import {DatePipe} from '@angular/common';
import {Desktop} from './desktop';
import {Icon} from './icon';
import {FeedbackModel} from './feedback-model';
import {fileSize} from './project-assets';
import type {HistoryItem,HistoryRequest,HistoryRevision,HistoryScope,HistoryState} from './history-types';

type Change<T=HistoryRequest>=T extends HistoryRequest?Omit<T,'project'>:never;
type Preview={revision:HistoryRevision;url:string};
const GiB=2**30;

@Component({selector:'pd-asset-history',imports:[DatePipe,Icon,FeedbackModel],templateUrl:'./asset-history.html',styleUrl:'./asset-history.css'})
export class AssetHistory{
  desktop=inject(Desktop);
  project=input.required<string>();
  title=input.required<string>();
  dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  models=viewChildren(FeedbackModel);
  fileSize=fileSize;
  private clock?:ReturnType<typeof setInterval>;
  private sequence=0;
  private polling=false;
  state=signal<HistoryState|null>(null);
  selected=signal('');
  query=signal('');
  filter=signal('');
  draftLimit=signal<number|null>(null);
  draftScope=signal<HistoryScope|null>(null);
  busy=signal(false);
  error=signal('');
  statusError=signal('');
  notice=signal('');
  editing=signal('');
  compare=signal('');
  previews=signal<Preview[]>([]);
  item=computed(()=>this.state()?.items.find(i=>i.id===this.selected()));
  scope=computed(()=>this.draftScope()??this.state()?.scope??'off');
  limit=computed(()=>this.draftLimit()??(this.state()?.limit??0)/GiB);
  validLimit=computed(()=>Number.isInteger(this.limit())&&this.limit()>=1&&this.limit()<=100);
  room=computed(()=>{
    const s=this.state();
    return s?Math.max(0,Math.min(s.limit-s.used,s.free-s.reserve)):0;
  });
  enabled=computed(()=>this.state()?.items.filter(i=>i.enabled&&i.state!=='missing')??[]);
  hasPins=computed(()=>this.state()?.revisions.some(v=>v.pin));
  protectedCount=computed(()=>this.enabled().filter(i=>i.state==='protected').length);
  firstSave=computed(()=>{
    const scope=this.scope();
    if(scope!=='all'&&scope!=='models')return 0;
    return this.state()?.items.reduce((sum,i)=>sum+(i.state!=='missing'&&(scope==='all'||i.kind==='model')?i.bytes:0),0)??0;
  });
  rows=computed(()=>{
    const term=this.query().trim().toLowerCase(),filter=this.filter();
    return this.state()?.items.filter(i=>
      (!filter||(filter==='enabled'?i.enabled:filter==='saved'?i.count>0:filter===i.state))&&
      i.path.toLowerCase().includes(term))??[];
  });
  constructor(){
    effect(onCleanup=>{
      const [a,b]=this.models().map(m=>m.viewer());
      if(!a||!b)return;
      const stopA=a.linkView(b),stopB=b.linkView(a);
      a.reset();b.reset();
      onCleanup(()=>{stopA();stopB();});
    });
  }
  name(i:HistoryItem){return i.path.split('/').pop();}
  show(asset=''){
    this.query.set('');this.filter.set('');
    this.state.set(null);this.draftLimit.set(null);this.draftScope.set(null);
    this.dialog().nativeElement.showModal();
    this.select(asset);
    this.clock=setInterval(async()=>{
      if(document.hidden||this.polling||this.busy()||this.previews().length)return;
      this.polling=true;
      try{await this.run({action:'status'},true);}finally{this.polling=false;}
    },3500);
  }
  close(){
    clearInterval(this.clock);
    this.sequence++;
    this.clearPreviews();this.state.set(null);this.statusError.set('');this.busy.set(false);
  }
  ngOnDestroy(){this.close();}
  select(asset=''){
    this.clearPreviews();this.selected.set(asset);this.editing.set('');this.compare.set('');
    void this.run({action:'status'});
  }
  toggle(item:HistoryItem){
    void this.run({action:'track',asset:item.id,enabled:!item.enabled});
  }
  async run(change:Change,quiet=false){
    const project=this.project(),asset=change.asset||this.selected();
    const token=++this.sequence;
    if(!quiet){this.busy.set(true);this.error.set('');this.notice.set('');}
    try{
      const reply=await this.desktop.api!.assetHistory!({project,...(asset?{asset}:{}),...change});
      if(token!==this.sequence)return;
      if(!reply.value||reply.value.project!==project)throw Error(reply.error||'Could not load asset history.');
      this.statusError.set('');
      // A switch in the project list can return that file’s timeline.
      // Never show it during the next asset’s initial status request.
      this.state.set(this.selected()?reply.value:{...reply.value,revisions:[]});
      if(this.compare()&&!reply.value.revisions.some(v=>v.id===this.compare()))this.compare.set('');
      if(!quiet)this.notice.set(reply.value.notice||'');
      if(change.action==='scope')this.draftScope.set(null);
      if(change.action==='limit')this.draftLimit.set(null);
      if(change.action==='label')this.editing.set('');
    }catch(err){
      if(token===this.sequence){
        const problem=change.action==='status'?this.statusError:this.error;
        problem.set(err instanceof Error?err.message:'Could not load asset history.');
      }
    }finally{if(token===this.sequence&&!quiet)this.busy.set(false);}
  }
  clearPreviews(){
    for(const p of this.previews())URL.revokeObjectURL(p.url);
    this.previews.set([]);
  }
  async preview(revision:HistoryRevision){
    const item=this.item(),project=this.project();
    if(!item||this.busy())return;
    const peer=this.state()?.revisions.find(r=>r.id===this.compare());
    const token=++this.sequence;
    this.clearPreviews();this.error.set('');this.notice.set('');this.busy.set(true);
    const files:Preview[]=[];
    try{
      for(const entry of peer&&peer.id!==revision.id?[peer,revision]:[revision]){
        const {value,error}=await this.desktop.api!.assetHistory!({project,asset:item.id,action:'preview',revision:entry.id});
        if(token!==this.sequence)return;
        if(!value?.preview||value.project!==project)throw Error(error||'This version could not be opened.');
        const type=item.kind==='model'?'model/gltf-binary':item.path.toLowerCase().endsWith('.mp3')?'audio/mpeg':
          item.path.toLowerCase().endsWith('.ogg')?'audio/ogg':'audio/wav';
        const file=new Blob([value.preview.slice()],{type});
        files.push({revision:entry,url:URL.createObjectURL(file)});
      }
      this.previews.set(files);
    }catch(err){
      if(token===this.sequence)this.error.set(err instanceof Error?err.message:'Could not preview this version.');
    }finally{
      if(this.previews()!==files)for(const f of files)URL.revokeObjectURL(f.url);
      if(token===this.sequence)this.busy.set(false);
    }
  }
}
