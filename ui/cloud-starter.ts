import {planLabel} from './plan-label';
import {ReuseMatch} from './reuse-match';
import {estimate,quickPrice} from './credit-estimate';
import {Component,afterNextRender,ElementRef,output,signal,viewChild} from '@angular/core';
import {cloudFile} from './revisions';
import {account,refreshAccount,starter,updatesOnly} from './pilot';

@Component({selector:'pd-starter',imports:[ReuseMatch],templateUrl:'./cloud-starter.html',styleUrl:'./cloud-starter.css',
  host:{'(window:focus)':'refresh()'}})
export class CloudStarter {
  readonly planLabel=planLabel;
  reference=output<{kind:string;prompt:string}>();
  created=output<File>();
  logout=output<void>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  member=account;
  examples=[
    {id:'lantern',label:'Lantern',text:'A copper camping lantern with dark teal trim and warm amber light'},
    {id:'tree',label:'Pine',text:'A tall pine with deep green branches, snowy tips and a gold ornament'},
    {id:'potion',label:'Potion',text:'A round violet potion bottle with gold trim and a turquoise gem'},
    {id:'custom',label:'Free form',text:''},
  ];
  kind=signal('lantern');
  prompt=signal(this.examples[0].text);
  question=signal('');
  deep=signal(false);
  answer=signal('');
  mode=signal<'model'|'chat'|'updates'>(updatesOnly?'updates':'model');
  pending=signal(false);
  error=signal('');
  notice=signal('');
  refreshing=signal(false);
  stale=signal(false);
  constructor(){
    afterNextRender(()=>{
      if(updatesOnly)this.sheet().nativeElement.showModal();
    });
  }
  emailStatus(){
    if(this.pending()||this.refreshing())return 'Checking…';
    const optedIn=this.member()?.optedIn;
    return this.stale()||typeof optedIn!=='boolean'?'Unavailable':optedIn?'On':'Off';
  }
  open(mode:'model'|'updates'='model'){
    this.error.set('');this.notice.set('');
    this.mode.set(mode);
    this.sheet().nativeElement.showModal();
    this.sheet().nativeElement.scrollTop=0;
    void this.refresh();
  }
  async refresh(){
    if(this.pending()||this.refreshing())return;
    const before=account();
    this.refreshing.set(true);
    try{await refreshAccount();this.stale.set(false);}
    catch{if(account()===before)this.stale.set(true);}
    finally{this.refreshing.set(false);}
  }
  capacity(agent:number,render:number){
    const u=this.member()!.usage;
    return Math.floor(Math.min((u.agent.remaining+u.bonus.remaining)/agent,u.render.remaining/render));
  }
  forecast(){
    return estimate(this.member()?.usage,this.mode()==='chat'?{agent:this.deep()?4:2,render:0}:quickPrice);
  }
  select(item:typeof this.examples[number]){
    this.kind.set(item.id);this.prompt.set(item.text);this.error.set('');
  }
  async run(op:'chat'|'model'|'updates'|'restore',enabled=false){
    if(this.pending())return;
    if((op==='chat'||op==='model')&&this.forecast().short)return;
    this.error.set('');this.pending.set(true);this.notice.set('');
    try{
      const result=await starter(op==='updates'?{op,enabled}:op==='restore'?{op}:
        {op,id:crypto.randomUUID(),kind:op==='model'?this.kind():this.deep()?'deep':'custom',prompt:(op==='model'?this.prompt():this.question()).trim()});
      this.stale.set(false);
      if(op==='updates')this.notice.set(enabled?'Preference saved. New and returning Weekly readers need to confirm by email.':'You’re unsubscribed. Weekly delivery will also stop.');
      else if(op==='chat')this.answer.set(result.answer||'');
      else if(result.bytes&&result.name){
        this.created.emit(cloudFile({...result,bytes:result.bytes,name:result.name}));
        this.sheet().nativeElement.close();
      }
    }catch(e){this.error.set(e instanceof Error?e.message:'Try signing in again.');}
    finally{this.pending.set(false);}
  }
}
