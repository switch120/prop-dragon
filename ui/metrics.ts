import {Component,inject,ElementRef,signal,viewChild} from '@angular/core';
import {DatePipe,DecimalPipe} from '@angular/common';
import {account,memberRequest} from './pilot';
import {Desktop} from './desktop';
import type {MetricsReport} from '../api/metrics-data';

type Task={task:string;attempts:number;completed:number;input:number;output:number;committed:number};
type Report={limit:number;committed:number;attempts:number;tasks:Task[];asOf:number};

@Component({selector:'gam-metrics',imports:[DatePipe,DecimalPipe],templateUrl:'./metrics.html',styleUrl:'./metrics.css'})
export class MetricsPanel {
  desktop=inject(Desktop);
  web=account;
  ledger=signal<MetricsReport|null>(null);
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  data=signal<Report|null>(null);
  loading=signal(false);
  failed=signal(false);
  private generation=0;
  open(){
    if(this.desktop.browser&&!account()?.usage?.owner)return;
    this.sheet().nativeElement.showModal();
    void this.refresh();
  }
  clear(){
    this.generation++;
    this.data.set(null);this.ledger.set(null);
    this.loading.set(false);
  }
  async refresh(){
    this.clear();
    const current=this.generation;
    this.loading.set(true);
    this.failed.set(false);
    try{
      if(!this.desktop.browser){
        if(this.desktop.hasUsage)void this.desktop.syncUsage(true);
        const response=await fetch('/api/metrics',{cache:'no-store'});
        if(!response.ok)throw Error();
        const ledger:MetricsReport=await response.json();
        if(current===this.generation)this.ledger.set(ledger);
        return;
      }
      const owner=account();
      if(!owner?.usage?.owner)throw Error();
      const report:Report=await memberRequest({op:'cloudMetrics'});
      if(current===this.generation&&account()?.memberId===owner.memberId&&account()?.usage?.owner)this.data.set(report);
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
