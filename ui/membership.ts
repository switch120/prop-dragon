import {DatePipe} from '@angular/common';
import {Component,computed,input,signal} from '@angular/core';
import {plans,price,promotion,projectCount, type Cycle, type Plan} from '../shared/membership';
import {billingIntent,memberRequest,refreshAccount} from './pilot';

type Status={enabled:boolean;email?:string;subscribed?:boolean;cycle?:Cycle;plan?:string;pending?:boolean;ending?:boolean;renewal?:number};
@Component({selector:'pd-membership',imports:[DatePipe],templateUrl:'./membership.html',styleUrl:'./membership.css'})
export class Membership {
  current=input.required<string>();
  desktop=input.required<boolean>();
  desktopEmail=input<string>();
  email=computed(()=>this.desktop()?this.desktopEmail():this.status().email);
  plans=plans;
  price=price;
  promotion=promotion;
  projects=projectCount;
  show=signal(!!billingIntent);
  busy=signal(false);
  status=signal<Status>({enabled:false});
  message=signal('');
  selected=signal(billingIntent?.split('-')[0]||'');
  cycle=signal<Cycle>(billingIntent?.endsWith('-annual')?'annual':'monthly');
  active=computed(()=>this.status().plan||this.current());
  rank=computed(()=>plans.findIndex(p=>p.name===this.active()));
  ngOnInit(){if(billingIntent)void this.request('status');}
  expand(){
    if(!this.show())this.toggle();
  }
  toggle(){
    this.show.update(v=>!v);
    if(this.show()&&!this.desktop())void this.request('status');
  }
  async request(action:'status'|'manage'|'choose',plan?:Plan){
    if(this.busy()||this.desktop())return;
    this.message.set('');
    this.busy.set(true);
    try{
      const data=await memberRequest({op:'billing',action,...(plan?{plan:plan.name,cycle:this.cycle()}:{})});
      if(action==='status'){
        this.status.set(data);
        if(data.cycle)this.cycle.set(data.cycle);
        if(data.enabled&&data.plan&&data.plan!==this.current())await refreshAccount();
        if(billingIntent==='return'&&data.enabled&&!data.subscribed)this.message.set('No active subscription yet. If you just paid, refresh before retrying.');
        return;
      }
      const target=new URL(data.url);
      if(!['https://checkout.stripe.com','https://billing.stripe.com'].includes(target.origin)||target.username||target.password)throw Error();
      location.assign(target.href);
    }catch{
      this.status.set({enabled:false});
      this.message.set('Billing is unavailable. Check your subscription before trying again.');
    }finally{this.busy.set(false);}
  }
}
