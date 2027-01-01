import {afterNextRender,Component,computed,effect,Injector,ElementRef,inject,input,signal,untracked,viewChild} from '@angular/core';
import {DatePipe,DecimalPipe,JsonPipe} from '@angular/common';
import {Desktop,type PlaytestPreset,type PlaytestSettings,type PlaytestChange} from './desktop';
import {Icon} from './icon';
import {samePlaySettings} from '../api/play-settings';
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
  settings=signal<PlaytestSettings|null>(null);
  preset=computed(()=>this.settings()?.presets.find(p=>p.id===this.settings()?.selected));
  saved=computed(()=>this.settings()?.presets.filter(p=>p.id.startsWith('p-'))??[]);
  choices=computed(()=>this.settings()?.presets.filter(p=>p.id===this.settings()?.selected||
    !p.id.startsWith('o-')||!this.saved().some(s=>s.options.length===1&&s.options[0]===p.id))??[]);
  manager=viewChild.required<ElementRef<HTMLDialogElement>>('manager');
  scanning=signal(false);
  presetLocked=computed(()=>this.scanning()||this.desktop.gameBusy()||this.desktop.playing()&&!this.desktop.game().progress?.background);
  editing=signal('');
  title=signal('');
  checked=signal<string[]>([]);
  removing=signal(false);
  presetError=signal('');
  invalidName=computed(()=>{
    const name=this.title().trim().toLowerCase();
    if(!name)return '';
    if(name==='standard'||this.saved().some(p=>p.id!==this.editing()&&p.name.toLowerCase()===name))return 'Choose a different name.';
    if(!this.editing()&&this.saved().length>=32)return 'Edit or delete one of your 32 saved presets first.';
    return '';
  });
  async ngOnInit(){
    await this.change();
  }
  describe(item:PlaytestPreset){
    if(!item.available)return 'Missing game option. Edit this preset to update it.';
    if(!item.options.length)return 'Start without extra game options.';
    return item.options.map(id=>this.settings()?.options.find(o=>o.id===id)?.flag).join(' ');
  }
  async change(change?:PlaytestChange){
    if(this.scanning()||change&&this.presetLocked())return;
    this.presetError.set('');this.scanning.set(true);
    try{
      const result=await this.desktop.playtestPreset(this.project(),change);
      if(!result){
        this.presetError.set('Could not update presets. Scan again and check the game folder.');
        return;
      }
      this.settings.set(result);
      this.checked.update(ids=>ids.filter(id=>result.options.some(o=>o.id===id)));
      if(change?.action==='save')this.manager().nativeElement.close();
      if(change?.action==='delete')this.edit('');
    }finally{this.scanning.set(false);}
  }
  async manage(){
    this.edit(this.preset()?.id??'');
    this.manager().nativeElement.showModal();
    await this.change();
  }
  edit(id:string){
    const entry=this.settings()?.presets.find(p=>p.id===id);
    const saved=entry?.id.startsWith('p-');
    this.editing.set(saved?id:'');
    this.title.set(saved?entry?.name??'':'');
    this.checked.set((entry?.options??[]).filter(key=>this.settings()?.options.some(o=>o.id===key)));
    this.removing.set(false);this.presetError.set('');
  }
  toggle(id:string){
    this.checked.update(list=>list.includes(id)?list.filter(k=>k!==id):[...list,id]);
    this.removing.set(false);
  }
  savePreset(){
    if(this.invalidName()||!this.title().trim()||!this.checked().length)return;
    const id=this.editing();
    void this.change({action:'save',...(id?{id}:{}),name:this.title().trim(),options:this.checked()});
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
  prior=computed(()=>{
    const current=this.current();
    return current&&this.rows().find(r=>samePlaySettings(current,r)&&r.start<current.start&&r.samples&&['Exited','Stopped'].includes(r.outcome||''));
  });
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
    this.selected.set('');this.copied.set('');this.preview.set(false);this.message.set('');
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
  handoff=computed(()=>{
    const row=this.current();
    if(!row?.outcome||row.unsaved||!this.rows().slice(0,25).includes(row))return '';
    return '@Copper use copper-playthrough to review Desktop run '+row.id+
      '. How well did it hold 30 and 60 FPS? Walk me through errors and slow stretches, compare a similar run if available, and suggest one test. Make no changes.';
  });
  copied=signal('');
  async copyPrompt(field:HTMLTextAreaElement){
    const text=this.handoff();
    if(!text)return;
    try{
      await navigator.clipboard.writeText(text);
      this.copied.set(text);
    }catch{
      field.select();
      this.copied.set('');
    }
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
