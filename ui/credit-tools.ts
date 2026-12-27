import {Component,computed,input,signal} from '@angular/core';
import {DatePipe,DecimalPipe} from '@angular/common';
import {estimate,propPrice,type StartingPoint} from './credit-estimate';
import type {Account} from './pilot';

@Component({selector:'pd-credit-tools',imports:[DatePipe,DecimalPipe],templateUrl:'./credit-tools.html',styleUrl:'./credit-tools.css'})
export class CreditTools {
  usage=input.required<Account['usage']>();
  stale=input(false);
  start=signal<StartingPoint>('new');
  rounds=signal(0);
  price=computed(()=>propPrice(this.start(),this.rounds()));
  result=computed(()=>estimate(this.usage(),this.price()));
  choose(value:string){
    if(value==='new'||value==='approved'||value==='mesh'){
      this.start.set(value);
      if(value==='mesh'&&!this.rounds())this.rounds.set(1);
    }
  }
}
