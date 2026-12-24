import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe, TitleCasePipe } from '@angular/common';
import { Icon } from './icon';
import { PlanSimulator } from './metrics-plan';
import type { MetricsReport, Stage, Summary, Totals } from './metrics-data';

const today=()=>new Date().toISOString().slice(0,7);
const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6});
const integer=new Intl.NumberFormat('en-US');
const names:Record<Stage,string>={benchmark:'Godot LOD benchmark',labels:'Catalog tags',discuss:'Asset conversation',baseline:'Original render',plan:'Planning',edit:'Blender edit',render:'Render',review:'Visual review'};
type Tab='Tasks'|'Projects'|'Assets'|'Models'|'Providers'|'Stages';
type Plot='Cost'|'Tokens'|'Time';
type Bucket={title:string;note?:string;project?:string;values:Totals;stats?:Summary};

@Component({selector:'gam-metrics',imports:[Icon,DatePipe,DecimalPipe,TitleCasePipe,PlanSimulator],templateUrl:'./metrics.html',styleUrl:'./metrics.css'})
export class MetricsPanel {
  scope=input.required<string>();
  label=input.required<string>();
  selectProject=output<string>();
  month=signal(today());
  currentMonth=signal(today());
  offset=signal(0);
  data=signal<MetricsReport|null>(null);
  loading=signal(true);
  error=signal(false);
  tabs:Tab[]=['Tasks','Projects','Assets','Models','Providers','Stages'];
  tab=signal<Tab>('Tasks');
  plots:Plot[]=['Cost','Tokens','Time'];
  plot=signal<Plot>('Cost');
  selectedDate=signal('');
  expanded=signal('');
  private revision=signal(0);
  readonly pageSize=25;
  readonly names=names;
  readonly money=(n:number|null)=>n===null?'—':dollars.format(n);
  readonly duration=(ms:number)=>ms<1000?Math.round(ms)+' ms':ms<60000?
    (ms/1000).toFixed(1)+' s':ms<3600000?Math.floor(ms/60000)+'m '+Math.floor(ms/1000%60)+'s':
    Math.floor(ms/3600000)+'h '+Math.floor(ms/60000%60)+'m';
  readonly bytes=(n:number)=>n<1024?integer.format(n)+' B':n<1048576?(n/1024).toFixed(1)+' KiB':
    n<1073741824?(n/1048576).toFixed(1)+' MiB':(n/1073741824).toFixed(1)+' GiB';
  readonly portion=(value:number,total:number)=>total>0?Math.min(100,Math.max(0,value/total*100)):0;
  projectAvailable(report:MetricsReport) {
    const {summary,budget,projectLimit}=report;
    const remaining=(projectLimit??budget.limit)-summary.cost-summary.held;
    return Math.max(0,Math.min(budget.remaining,Math.round(remaining*1e6)/1e6));
  }

  constructor(){
    effect(()=>{
      this.scope();
      this.offset.set(0);this.expanded.set('');this.selectedDate.set('');
    });
    effect(cleanup=>{
      const project=this.scope(),month=this.month(),offset=this.offset();
      this.revision();
      const existing=untracked(this.data);
      if(existing?.month!==month || (existing.scope||'')!==project)this.data.set(null);
      const controller=new AbortController();
      let refresh:number|undefined;
      const query=new URLSearchParams({month,offset:String(offset)});
      if(project)query.set('project',project);
      const read=async()=>{
        this.loading.set(true);this.error.set(false);
        try{
          const response=await fetch('/api/metrics?'+query,{cache:'no-store',
            signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
          if(!response.ok)throw new Error();
          const body:MetricsReport=await response.json();
          if(controller.signal.aborted)return;
          if(body.month!==month||(body.scope||'')!==project)throw new Error();
          if(offset && !body.tasks.length){this.offset.set(0);return;}
          this.data.set(body);
        }catch{
          if(!controller.signal.aborted){
            this.error.set(true);
            if(existing?.month===month && (existing.scope||'')===project && existing.offset!==offset)this.offset.set(existing.offset);
          }
        }finally{
          if(!controller.signal.aborted){
            this.loading.set(false);this.currentMonth.set(today());
            if(month===this.currentMonth())refresh=window.setTimeout(read,30000);
          }
        }
      };
      void read();
      cleanup(()=>{controller.abort();window.clearTimeout(refresh);});
    });
  }
  refresh(){this.revision.update(n=>n+1);}
  setMonth(value:string){
    this.currentMonth.set(today());
    if(!/^20\d\d-(0[1-9]|1[012])$/.test(value)||value>this.currentMonth()||value===this.month())return;
    this.month.set(value);this.offset.set(0);this.selectedDate.set('');this.expanded.set('');
  }
  step(increment:number){
    const date=new Date(this.month()+'-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth()+increment);
    this.setMonth(date.toISOString().slice(0,7));
  }
  page(increment:number){
    this.offset.update(n=>Math.max(0,n+increment*this.pageSize));
    this.expanded.set('');
  }
  toggleTask(id:string){this.expanded.update(old=>old===id?'':id);}
  navigateDates(e:KeyboardEvent){
    const current=e.currentTarget as HTMLButtonElement;
    const next=e.key==='ArrowRight'?current.nextElementSibling:e.key==='ArrowLeft'?current.previousElementSibling:null;
    if(next instanceof HTMLButtonElement){e.preventDefault();next.focus();}
  }
  exportPage(){
    const report=this.data();
    if(!report)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    link.download='prop-dragon-'+report.month+'-'+(report.scope||'all')+'-page-'+(report.offset/this.pageSize+1)+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }

  buckets=computed<Bucket[]>(()=>{
    const d=this.data();
    if(!d)return [];
    let groups:Bucket[];
    switch(this.tab()){
      case 'Projects':groups=d.projects.map(p=>({title:p.name,project:p.id,values:p,stats:p}));break;
      case 'Assets':groups=d.assets.map(a=>({title:a.name,note:a.projectName,values:a,stats:a}));break;
      case 'Providers':groups=d.providers.map(p=>({title:p.provider,note:p.provider==='codex'?'ChatGPT plan':p.provider==='openai'?'API billing':'Local',values:p}));break;
      case 'Models':groups=d.models.map(m=>({title:m.model,values:m}));break;
      case 'Stages':groups=d.stages.map(s=>({title:names[s.stage],values:s}));break;
      default:return [];
    }
    return groups.sort((a,b)=>b.values.cost-a.values.cost || b.values.localMs-a.values.localMs);
  });

  formatValue(value:number){
    return this.plot()==='Cost'?this.money(value):this.plot()==='Time'?this.duration(value):integer.format(value);
  }
  chart=computed(()=>{
    const report=this.data();
    if(!report)return null;
    const date=report.asOf.slice(0,10);
    const bars=report.daily.map(day=>{
      const future=day.date>date,forecast=future&&this.plot()==='Cost'&&report.forecast.dailyRate!==null;
      const value=forecast?report.forecast.dailyRate!:this.plot()==='Cost'?day.cost:
        this.plot()==='Time'?day.localMs+day.cloudMs:day.input+day.output;
      return {date:day.date,future,value,forecast,day};
    });
    const peak=Math.max(0,...bars.map(bar=>bar.value));
    const selected=bars.find(b=>b.date===this.selectedDate()) ??
      bars.findLast(b=>!b.future&&b.value>0) ?? bars.findLast(b=>!b.future);
    return {bars,peak,selected};
  });
}
