import {afterNextRender,Component,computed,effect,Injector,ElementRef,inject,input,signal,untracked,viewChild} from '@angular/core';
import {DatePipe,DecimalPipe,JsonPipe} from '@angular/common';
import {Desktop,type PlaytestPreset} from './desktop';
import {Icon} from './icon';
import type {GameReport} from '../api/game-runs';

type Analysis={reply:string;provider:string;baselineStart?:number};
type Report=Omit<GameReport,'outcome'>&{outcome?:string;metrics?:Record<string,unknown>;analysis?:Analysis;unsaved?:boolean};
@Component({selector:'pd-run-history',imports:[Icon,DatePipe,DecimalPipe,JsonPipe],templateUrl:'./run-history.html',styleUrl:'./run-history.css'})
export class RunHistory {
  desktop=inject(Desktop);
  private injector=inject(Injector);
  private reveal(selector:string){
    afterNextRender(()=>{
      const dialog=this.dialog().nativeElement;
      if(dialog.open)dialog.querySelector(selector)?.scrollIntoView({block:'nearest'});
    },{injector:this.injector});
  }
  review(){
    this.preview.set(true);
    this.reveal('.consent');
  }
  project=input.required<string>();
  name=input.required<string>();
  preset=signal<PlaytestPreset|null>(null);
  presetLocked=computed(()=>this.desktop.gameBusy()||this.desktop.playing()&&!this.desktop.game().progress?.background);
  async ngOnInit(){
    this.preset.set(await this.desktop.playtestPreset(this.project())??null);
  }
  async choosePreset(value:PlaytestPreset){
    if(this.presetLocked()||this.preset()===value)return;
    const saved=await this.desktop.playtestPreset(this.project(),value);
    if(saved)this.preset.set(saved);
  }
  dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  rows=signal<Report[]>([]);
  open=signal(false);
  selected=signal('');
  busy=signal(false);
  sending=signal(false);
  preview=signal(false);
  message=signal('');
  cursor=signal('');
  provider=signal('');
  available=signal(false);
  session=computed(()=>{
    const r=this.desktop.game().report;
    return r?.project===this.project()&&!this.desktop.game().progress?.background?r:undefined;
  });
  active=computed(()=>this.session()?.outcome?undefined:this.session());
  all=computed<Report[]>(()=>{
    const live=this.session()?.unsaved?this.session():this.active(),rows=this.rows();
    return live?[live,...rows.filter(r=>r.id!==live.id)]:rows;
  });
  current=computed(()=>this.all().find(r=>r.id===this.selected())??this.all()[0]);
  prior=computed(()=>this.rows().find(r=>!!r.quick===!!this.current()?.quick&&
    (r.preset??'standard')===(this.current()?.preset??'standard')&&r.start<this.current()?.start&&r.samples&&['Exited','Stopped'].includes(r.outcome||'')));
  maxFps=computed(()=>Math.max(1,...(this.current()?.series??[])));
  series=computed(()=>{
    const data=this.current()?.series??[];
    return data.map((n,i)=>((data.length===1?0:i/(data.length-1))*600)+','+(96-92*n/this.maxFps())).join(' ')+
      (data.length===1?' 600,4':'');
  });
  private version=0;
  constructor(){
    effect(()=>{
      if(!this.open())return;
      const id=this.session()?.id,ended=!!this.session()?.outcome;
      if(id&&ended)untracked(()=>{if(!this.rows().some(r=>r.id===id&&r.outcome!=='Interrupted'))void this.load();});
    });
  }
  show(){
    this.selected.set('');this.preview.set(false);this.message.set('');
    this.dialog().nativeElement.showModal();
    this.dialog().nativeElement.querySelector('.report')?.scrollTo(0,0);
    this.open.set(true);void this.load();
  }
  select(id:string){
    this.selected.set(id);this.preview.set(false);this.message.set('');
    this.dialog().nativeElement.querySelector('.report')?.scrollTo(0,0);
  }
  private path(){return '/api/copper/library/'+this.project()+'/plays';}
  async load(older=false){
    const v=++this.version;
    this.busy.set(true);
    try{
      const r=await fetch(this.path()+(older?'?before='+encodeURIComponent(this.cursor()):''));
      if(!r.ok)throw Error();
      const data=await r.json();
      if(v!==this.version)return;
      this.rows.set(older?[...this.rows(),...data.rows]:data.rows);
      this.cursor.set(data.next||'');this.provider.set(data.provider);this.available.set(data.available);
      if(data.missing)this.message.set('Some reports could not be read.');
    }catch{if(v===this.version)this.message.set('Could not read local reports. Reopen Run history to retry.');}
    finally{if(v===this.version)this.busy.set(false);}
  }
  async analyze(){
    const row=this.current(),prior=this.prior();
    if(!row?.metrics||!this.preview()||this.sending()||this.busy()||!this.available())return;
    this.sending.set(true);this.message.set('');
    try{
      const r=await fetch(this.path()+'/analyze',{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},
        body:JSON.stringify({id:row.id,baseline:prior?.id,provider:this.provider()})});
      const data=await r.json();
      if(!r.ok)throw Error(data.message||'Analysis failed. Check Usage before retrying.');
      this.rows.update(list=>list.map(item=>item.id===row.id?{...item,analysis:data}:item));
      this.preview.set(false);this.reveal('.answer');
    }catch(e){this.message.set((e as Error).message);}
    finally{this.sending.set(false);}
  }
  download(row:Report){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(row,null,2)],{type:'application/json'}));
    a.download='godot-run-'+row.start+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }
}
