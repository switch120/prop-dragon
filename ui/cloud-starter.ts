import {planLabel} from './plan-label';
import {ReuseMatch} from './reuse-match';
import {estimate,quickPrice,modelReceipt} from './credit-estimate';
import {Component,afterNextRender,effect,inject,Injector,ElementRef,input,output,signal,viewChild} from '@angular/core';
import {gamePrompt,rememberCreation} from './creation-home';
import {cloudFile} from './revisions';
import {account,refreshAccount,starter,updatesOnly,NoChargeError} from './pilot';

@Component({selector:'pd-starter',imports:[ReuseMatch],templateUrl:'./cloud-starter.html',styleUrl:'./cloud-starter.css',
  host:{'(window:focus)':'refresh()'}})
export class CloudStarter {
  readonly planLabel=planLabel;
  reference=output<{kind:string;prompt:string}>();
  created=output<{file:File;receipt?:string}>();
  private injector=inject(Injector);
  private feedback=viewChild<ElementRef<HTMLElement>>('feedback');
  canRetry=signal(false);
  clearFailure(){this.error.set('');this.canRetry.set(false);}
  logout=output<void>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  member=account;
  projectKey=input('');
  sharedProject=input(false);
  title=input('');
  context=input('');
  contextPrompt=gamePrompt;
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
    let last='';
    effect(()=>{
      const scope=JSON.stringify([account()?.memberId,this.projectKey()]);
      if(last&&last!==scope){
        this.select(this.examples[0]);this.notice.set('');this.answer.set('');this.question.set('');
      }
      last=scope;
    });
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
    this.clearFailure();this.notice.set('');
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
    this.kind.set(item.id);this.prompt.set(item.text);this.clearFailure();
  }
  async run(op:'chat'|'model'|'updates',enabled=false){
    const owner=account()?.memberId,project=this.projectKey(),shared=this.sharedProject();
    if(this.pending()||!owner||op==='model'&&!project)return;
    if((op==='chat'||op==='model')&&this.forecast().short)return;
    this.clearFailure();this.pending.set(true);this.notice.set('');
    try{
      const id=crypto.randomUUID();
      if(op==='model'&&!shared)rememberCreation(owner,id,project);
      const result=await starter(op==='updates'?{op,enabled}:
        {op,id,kind:op==='model'?this.kind():this.deep()?'deep':'custom',prompt:(op==='model'?this.prompt():this.question()).trim(),
          ...(op==='model'&&shared?{project}:{})});
      if(result.memberId!==owner||account()?.memberId!==owner||this.projectKey()!==project)return;
      this.stale.set(false);
      if(op==='updates')this.notice.set(enabled?'Preference saved. New and returning Weekly readers need to confirm by email.':'You’re unsubscribed. Weekly delivery will also stop.');
      else if(op==='chat')this.answer.set(result.answer||'');
      else if(result.bytes&&result.name){
        if(!result.key)throw Error('Open My Creations to check this model.');
        if(!shared)rememberCreation(owner,result.key,project);
        const file=cloudFile({...result,bytes:result.bytes,name:result.name});
        this.created.emit({file,receipt:op==='model'?modelReceipt(result.usage,result.spent):undefined});
        this.sheet().nativeElement.close();
      }
    }catch(e){
      this.canRetry.set((op==='model'||op==='chat')&&e instanceof NoChargeError);
      this.error.set(e instanceof Error?e.message:'Try signing in again.');
      afterNextRender(()=>{
        const block=this.feedback()?.nativeElement;
        if(block&&this.sheet().nativeElement.open)block.scrollIntoView({block:'nearest'});
      },{injector:this.injector});
    }
    finally{this.pending.set(false);}
  }
}
