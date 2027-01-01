import {Answer} from './answer';
import {desktopCredits} from './desktop-credits';
import {Component,computed,input,output,signal,ElementRef,ViewChild} from '@angular/core';
import {namedModels,optimizeTarget} from '../api/intent';
import {DatePipe} from '@angular/common';
import type {Asset} from './findings';

type Turn={id:string;at:string;phase:string;review:boolean;provider?:string;run?:string;question:string;reply?:string;target?:string;links?:string[]};
type History={turns:Turn[];more:boolean;enabled:boolean;reviews:boolean;provider:string};
const drafts=new Map<string,{text:string;target:string}>();

@Component({selector:'gam-thread',imports:[Answer,DatePipe],templateUrl:'./thread.html',styleUrl:'./thread.css'})
export class Thread{
  readonly cost=desktopCredits();
  project=input.required<string>();name=input.required<string>();models=input.required<Asset[]>();last=input<Asset>();
  context=input('');
  release=input('');
  visit=output<{model:Asset;run?:string}>();
  @ViewChild('log',{static:true}) log!:ElementRef<HTMLElement>;
  @ViewChild('message',{static:true}) message!:ElementRef<HTMLTextAreaElement>;
  static hasDraft(active?:Thread){
    return !!active?.text().trim()||[...drafts].some(([project,d])=>project!==active?.project()&&!!d.text.trim());
  }
  focusComposer(){this.message.nativeElement.focus({preventScroll:true});}
  history=signal<History|null>(null);text=signal('');selected=signal('');
  error=signal('');sending=signal(false);loading=signal(false);
  modelsById=computed(()=>new Map(this.models().map(a=>[a.id,a])));
  focus=computed(()=>{
    if(this.selected())return this.modelsById().get(this.selected());
    const found=namedModels(this.text(),this.models());
    return found.length===1?found[0]:undefined;
  });
  command=computed(()=>optimizeTarget(this.text(),this.models(),this.selected()));
  busy=computed(()=>this.sending()||this.history()?.turns.some(t=>!t.review&&t.phase==='working'));
  base=computed(()=>'/api/copper/library/'+this.project()+'/thread');
  private stop=new AbortController();
  private timer?:ReturnType<typeof setTimeout>;
  private sequence=0;
  ngOnInit(){
    const d=drafts.get(this.project());
    if(d){this.text.set(d.text);this.selected.set(d.target);}
    void this.load();
  }
  ngOnDestroy(){
    if(!this.sending())drafts.set(this.project(),{text:this.text(),target:this.selected()});
    this.stop.abort();clearTimeout(this.timer);
  }
  async load(older=false,force=false){
    if(this.stop.signal.aborted)return;
    const token=++this.sequence,old=this.history(),el=this.log.nativeElement;
    clearTimeout(this.timer);this.loading.set(true);
    const height=el.scrollHeight;
    try{
      const r=await fetch(this.base()+(older?'?before='+old?.turns[0]?.id:''),{signal:this.stop.signal,cache:'no-store'});
      if(!r.ok)throw Error();
      const data:History=await r.json();
      if(this.stop.signal.aborted||token!==this.sequence)return;
      const nearEnd=el.scrollHeight-el.scrollTop-el.clientHeight<100;
      if(old){
        const ids=new Set(data.turns.map(t=>t.id));
        if(older)data.turns=[...data.turns.filter(t=>!old.turns.some(other=>other.id===t.id)),...old.turns];
        else if(old.turns.some(t=>ids.has(t.id))){
          data.turns=[...old.turns.filter(t=>!ids.has(t.id)),...data.turns];
          data.more=old.more;
        }
      }
      this.history.set(data);
      if(this.error()==='Reconnecting…')this.error.set('');
      requestAnimationFrame(()=>{
        if(older)el.scrollTop+=el.scrollHeight-height;
        else if(!old||nearEnd||force)el.scrollTop=el.scrollHeight;
      });
    }catch{this.error.set('Reconnecting…');}
    finally{
      if(token===this.sequence&&!this.stop.signal.aborted){
        this.loading.set(false);
        this.timer=setTimeout(()=>void this.load(),this.history()?.turns.some(t=>t.phase==='working')?2500:15000);
      }
    }
  }
  // Angular cancels the default key action when a template listener returns false.
  composerKey(event:KeyboardEvent):void {
    if(event.key!=='Enter'||event.shiftKey||event.isComposing||event.keyCode===229)return;
    event.preventDefault();
    if(!event.repeat)void this.send();
  }
  async send(action:'chat'|'edit'|'optimize'|'ask'='chat'){
    const a=this.focus(),question=this.text().trim(),task=action==='edit'||action==='optimize',auto=action==='chat'&&!!this.command();
    if(auto&&(!a||!this.history()?.reviews))return;
    if(this.busy()||!question||(task?(!a||!this.history()?.reviews):!this.history()?.enabled))return;
    this.error.set('');this.sending.set(true);
    const project=this.project();
    drafts.delete(project);
    try{
      const res=await fetch(task?'/api/copper/'+project+'/'+a!.id:this.base(),{method:'POST',
        headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},
        body:JSON.stringify(task?{prompt:question,release:this.release()||undefined,fromThread:true,slots:1,optimization:action==='optimize',version:String(a!.version??a!.mtime)}:{question,release:auto?this.release()||undefined:undefined,context:this.context()||undefined,target:a?.id,intent:auto?'optimize':'ask',version:auto?String(a!.version??a!.mtime):undefined}),
        signal:AbortSignal.timeout(240000)});
      if(!res.ok)throw Error((await res.json()).message||'Could not send request.');
      this.text.set('');
    }catch(e){
      this.error.set(e instanceof Error?e.message:'Connection interrupted. Check activity.');
      if(this.stop.signal.aborted&&!drafts.has(project))drafts.set(project,{text:question,target:a?.id??''});
    }finally{await this.load(false,true);this.sending.set(false);}
  }
}
