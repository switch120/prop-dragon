import {Component,ElementRef,signal,viewChild} from '@angular/core';
import {DatePipe,DecimalPipe} from '@angular/common';
import {memberRequest} from './pilot';

type Task={task:string;attempts:number;completed:number;input:number;output:number;committed:number};
type Report={limit:number;committed:number;attempts:number;tasks:Task[];asOf:number};

@Component({selector:'gam-metrics',imports:[DatePipe,DecimalPipe],templateUrl:'./metrics.html',styleUrl:'./metrics.css'})
export class MetricsPanel {
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  data=signal<Report|null>(null);
  loading=signal(false);
  failed=signal(false);
  private generation=0;
  open(){
    this.sheet().nativeElement.showModal();
    void this.refresh();
  }
  clear(){
    this.generation++;
    this.data.set(null);
    this.loading.set(false);
  }
  async refresh(){
    this.clear();
    const current=this.generation;
    this.loading.set(true);
    this.failed.set(false);
    try{
      const report:Report=await memberRequest({op:'cloudMetrics'});
      if(current===this.generation)this.data.set(report);
    }catch{
      if(current===this.generation)this.failed.set(true);
    }finally{
      if(current===this.generation)this.loading.set(false);
    }
  }
  unsettled(report:Report){
    return report.attempts-report.tasks.reduce((n,t)=>n+t.attempts,0);
  }
}
