import {planLabel} from './plan-label';
import {DatePipe} from '@angular/common';
import {Component,computed,DestroyRef,inject,input,signal} from '@angular/core';
import {plans,price,promotion,projectCount, type BillingMode, type Cycle, type Plan} from '../shared/membership';
import {account,billingIntent,memberRequest,refreshAccount} from './pilot';
import {confirmationDelays} from './plan-refresh';

type Status={enabled:boolean;email?:string;subscribed?:boolean;cycle?:Cycle;plan?:string;pending?:boolean;ending?:boolean;renewal?:number;
  checkout?:{plan:string;cycle:Cycle;state:'open'|'complete'|'expired'|'interrupted'}};
@Component({selector:'pd-membership',imports:[DatePipe],templateUrl:'./membership.html',styleUrl:'./membership.css'})
export class Membership {
  readonly planLabel=planLabel;
  current=input.required<string>();
  desktop=input.required<boolean>();
  billingMode=input<BillingMode>();
  desktopEmail=input<string>();
  syncMessage=input('');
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
  private readonly lifetime=inject(DestroyRef);
  private timer?:ReturnType<typeof setTimeout>;
  private attempts=0;
  resume=computed(()=>{
    const c=this.status().checkout;
    return (c?.state==='interrupted'||c?.state==='open'&&!this.changing())?plans.find(p=>p.name===c.plan):undefined;
  });
  canChoose=computed(()=>{
    const s=this.status();
    return s.enabled&&!s.pending&&!s.ending&&s.checkout?.state!=='complete'&&!this.resume();
  });
  ngOnInit(){
    this.lifetime.onDestroy(()=>clearTimeout(this.timer));
    if(billingIntent)void this.request('status');
  }
  // Cancellation and success share a return URL. Only recheck the signed-in
  // member's existing session. Never repeat a checkout or infer a purchase.
  private awaitingPayment(state:'open'|'complete'|'pending'){
    const id=account()?.memberId;
    const retry=id&&!this.lifetime.destroyed&&(state==='complete'||billingIntent==='return')&&this.attempts<confirmationDelays.length;
    if(retry){
      this.timer=setTimeout(()=>{
        if(this.changing()||account()?.memberId!==id)return;
        this.attempts++;
        void this.request('status');
      },confirmationDelays[this.attempts]);
    }
    const notice={
      open:'No active subscription yet. If you canceled, you can resume the same checkout or change plans.',
      complete:'Checkout completed. Waiting for Stripe to confirm your subscription. Do not pay again.',
      pending:'Payment pending. Check Manage billing for any action needed.'
    };
    this.message.set(notice[state]+(retry?' Checking automatically…':' If you paid, check your account email and contact support before paying again.'));
  }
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
    clearTimeout(this.timer);
    this.message.set('');
    this.busy.set(true);
    try{
      const id=account()?.memberId;
      let data;
      try{
        data=await memberRequest({op:'billing',action,...(plan?{plan:plan.name,cycle:this.cycle()}:{})});
      }catch(error){
        // A response can be lost before or after Stripe creates Checkout. Read
        // the member's persisted choice once. Never repeat the purchase here.
        if(action!=='choose'||this.status().subscribed||!id||this.lifetime.destroyed||account()?.memberId!==id)throw error;
        action='status';
        data=await memberRequest({op:'billing',action});
        if(!data.checkout&&!data.subscribed)throw error;
      }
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
        if(data.enabled&&data.pending&&billingIntent==='return')this.awaitingPayment('pending');
        else if(data.enabled&&!data.subscribed){
          if(data.checkout?.state==='interrupted'){
            this.message.set('Checkout was interrupted. Resume the same selection below. If you already paid, refresh Usage or contact support before trying again.');
          }else if(data.checkout?.state==='complete'||data.checkout?.state==='open')this.awaitingPayment(data.checkout.state);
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
