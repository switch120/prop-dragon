import {DatePipe} from '@angular/common';
import {Component,computed,input,signal} from '@angular/core';
import {plans,price,promotion,projectCount, type Cycle, type Plan} from '../shared/membership';
import {account,billingIntent,memberRequest,refreshAccount} from './pilot';

type Status={enabled:boolean;email?:string;subscribed?:boolean;cycle?:Cycle;plan?:string;pending?:boolean;ending?:boolean;renewal?:number;
  checkout?:{plan:string;cycle:Cycle;state:'open'|'complete'|'expired'}};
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
  suggested=computed(()=>plans.find(p=>p.name===this.selected())??plans[this.rank()+1]);
  changing=signal(false);
  resume=computed(()=>{
    const c=this.status().checkout;
    return c?.state==='open'&&!this.changing()?plans.find(p=>p.name===c.plan):undefined;
  });
  canChoose=computed(()=>{
    const s=this.status();
    return s.enabled&&!s.pending&&!s.ending&&s.checkout?.state!=='complete'&&!this.resume();
  });
  ngOnInit(){if(billingIntent)void this.request('status');}
  expand(){
    if(!this.show())this.toggle();
  }
  toggle(){
    this.show.update(v=>!v);
    if(this.show()&&!this.desktop())void this.request('status');
  }
  async request(action:'status'|'manage'|'choose',plan?:Plan,force=false){
    if(this.busy()||this.desktop())return;
    if(action==='choose'&&(!plan||(!this.canChoose()&&this.resume()!==plan)))return;
    this.message.set('');
    this.busy.set(true);
    try{
      const data=await memberRequest({op:'billing',action,...(plan?{plan:plan.name,cycle:this.cycle()}:{})});
      if(action==='status'){
        if(force||data.enabled&&data.plan&&data.plan!==account()?.plan){
          await refreshAccount(true);
          if(data.enabled&&data.plan&&data.plan!==account()?.plan)throw Error();
        }
        this.status.set(data);
        this.changing.set(false);
        if(data.cycle)this.cycle.set(data.cycle);
        if(data.checkout){
          this.selected.set(data.checkout.plan);
          this.cycle.set(data.checkout.cycle);
        }else if(data.subscribed)this.selected.set('');
        if(data.enabled&&!data.subscribed){
          if(data.checkout?.state==='complete')this.message.set('Checkout completed. Waiting for Stripe to confirm your subscription. Refresh to check again. Do not pay again.');
          else if(data.checkout?.state==='open')this.message.set('No active subscription yet. If you paid, use Refresh. Otherwise resume the same checkout or change plans.');
          else if(data.checkout?.state==='expired')this.message.set('Checkout expired. Your selection is saved. Review the price before starting again.');
          else if(billingIntent==='return')this.message.set('No active subscription yet. If you just paid, refresh before retrying.');
        }
        return;
      }
      const target=new URL(data.url);
      if(!['https://checkout.stripe.com','https://billing.stripe.com'].includes(target.origin)||target.username||target.password)throw Error();
      location.assign(target.href);
    }catch(error){
      this.status.set({enabled:false});
      this.message.set('Billing is unavailable. Check your subscription before trying again.');
      if(force)throw error;
    }finally{this.busy.set(false);}
  }
}
