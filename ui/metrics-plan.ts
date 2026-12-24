import { Component, ElementRef, ViewChild, computed, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import type { MetricsReport } from './metrics-data';
import { Icon } from './icon';
import { projectBasis, simulate, type Basis, type Scenario } from './metrics-simulator';

type Mode='Measured'|'Forecast'|'Custom';
type Field={key:Exclude<keyof Scenario,'cloud'>;label:string;min?:number;max?:number};
const initial=():Scenario=>({price:39,allowance:10,percent:3,flat:.3,hosting:2,multiplier:1,cloud:false,hourly:2,overhead:1.2});
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6});

@Component({selector:'gam-metrics-plan',imports:[Icon,DecimalPipe],templateUrl:'./metrics-plan.html',styleUrl:'./metrics-plan.css'})
export class PlanSimulator {
  @ViewChild('dialog',{static:true})dialog!:ElementRef<HTMLDialogElement>;
  readonly money=(n:number)=>usd.format(n);
  readonly presets=[{name:'Community',price:0},{name:'Creator',price:19},{name:'Workshop',price:39},{name:'Studio',price:79}];
  readonly modes:Mode[]=['Measured','Forecast','Custom'];
  readonly fields:Field[]=[
    {key:'price',label:'Monthly price ($)'},{key:'allowance',label:'Included processing ($)'},
    {key:'percent',label:'Fee (%)',max:100},{key:'flat',label:'Fixed fee ($)'},
    {key:'hosting',label:'Hosting & storage ($)'},{key:'multiplier',label:'Task volume (×)',max:1000}
  ];
  readonly workers:Field[]=[
    {key:'hourly',label:'Worker hour ($)',max:10000},{key:'overhead',label:'Time with overhead (×)',min:1,max:100}
  ];
  heading='';
  confidence='';
  actual=signal<Basis>({ai:0,hours:0});
  forecast=signal<Basis|null>(null);
  custom=signal<Basis>({ai:0,hours:0});
  mode=signal<Mode>('Measured');
  plan=signal(initial());
  base=computed(()=>this.mode()==='Custom'?this.custom():this.mode()==='Forecast'?this.forecast()!:this.actual());
  result=computed(()=>simulate(this.base(),this.plan()));

  open(d:MetricsReport,label:string){
    // Snapshot aggregates on open so the background refresh cannot move a
    // slider's baseline mid-comparison. No task or project IDs are retained.
    this.heading=label+' · '+d.month+' UTC';
    this.confidence=d.forecast.confidence;
    const actual={ai:d.summary.cost,hours:d.summary.localMs/3600000};
    const projected=projectBasis(actual,d.forecast.monthEnd,d.scope?0:d.budget.prior);
    this.actual.set(actual);this.forecast.set(projected);
    this.custom.set({...actual});this.mode.set(projected?'Forecast':'Measured');
    this.dialog.nativeElement.showModal();
  }
  edit(key:Field['key'],value:number){this.plan.update(p=>({...p,[key]:value}));}
  customize(key:keyof Basis,value:number){this.custom.update(b=>({...b,[key]:value}));}
  move(cloud:boolean){this.plan.update(p=>({...p,cloud}));}
  preset(price:number){
    this.plan.update(p=>({...p,price,hosting:price===0?0:p.price===0?2:p.hosting,
      allowance:Math.round(price/4),cloud:price===0?false:p.cloud}));
  }
  reset(){this.plan.set(initial());this.mode.set(this.forecast()?'Forecast':'Measured');this.custom.set({...this.actual()});}
}
