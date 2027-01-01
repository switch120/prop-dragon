import {ChangeDetectorRef,Component,inject,ElementRef,signal,viewChild} from '@angular/core';
import {workshop} from './browser-library';
import {account,memberRequest} from './pilot';

type Action='prepare'|'status'|'check'|'reserve'|'revoke';
type Seat='available'|'reserved'|'claimed';

@Component({selector:'pd-invitations',templateUrl:'./invitations.html',styleUrl:'./invitations.css'})
export class Invitations {
  readonly emailLogin=workshop?.pilot?.emailLogin;
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  address=signal('');
  accepting=signal<boolean|null>(null);
  seat=signal<Seat|null>(null);
  emailPrepared=signal<boolean|null>(null);
  pending=signal<'reserve'|'revoke'|null>(null);
  busy=signal(false);
  error=signal('');
  notice=signal('');
  private generation=0;
  private changes=inject(ChangeDetectorRef);

  private focus(selector:string){
    const sheet=this.sheet().nativeElement;
    if(!sheet.open)return;
    this.changes.detectChanges();
    sheet.querySelector<HTMLElement>(selector)?.focus();
  }
  review(action:'reserve'|'revoke'){
    this.notice.set('');
    this.pending.set(action);
    this.focus('.back');
  }
  back(){
    this.pending.set(null);
    this.focus('.review');
  }
  escape(event:Event){
    if(this.pending()){event.preventDefault();this.back();}
  }

  open(){
    if(!account()?.usage.owner)return;
    this.sheet().nativeElement.showModal();
    void this.request('status');
  }
  reset(value=''){
    this.generation++;
    this.address.set(value);
    this.pending.set(null);
    this.seat.set(null);
    this.emailPrepared.set(null);
    this.notice.set('');
    this.error.set('');
    this.busy.set(false);
  }
  close(){
    this.reset();
    this.accepting.set(null);
  }
  async request(action:Action){
    const owner=account();
    if(!owner?.usage.owner||this.busy())return;
    if((action==='reserve'||action==='revoke')&&this.pending()!==action)return;
    const email=this.address().trim().toLowerCase();
    this.reset(email);
    const current=this.generation;
    this.busy.set(true);
    try{
      const result=await memberRequest({op:'betaInvite',action,...(action==='status'?{}:{email})});
      if(this.generation!==current||owner.memberId!==account()?.memberId||!account()?.usage.owner)return;
      if(typeof result.accepting!=='boolean'||(action!=='status'&&!['available','reserved','claimed'].includes(result.state)))throw Error();
      this.accepting.set(result.accepting);
      this.seat.set(result.state??null);
      if(typeof result.emailPrepared==='boolean')this.emailPrepared.set(result.emailPrepared);
      if(action==='prepare'&&result.state==='reserved'){
        this.notice.set(result.emailPrepared?'Email sign-in ready. No email sent.':'Could not verify email sign-in setup. No email sent.');
      }
      if(action==='reserve'&&result.state==='reserved')this.notice.set('Spot reserved. No email sent.');
      if(action==='revoke'&&result.state==='available')this.notice.set('Unused invite revoked.');
    }catch{
      if(this.generation!==current||owner.memberId!==account()?.memberId||!account()?.usage.owner)return;
      this.accepting.set(null);
      const messages:Record<Action,string>={
        status:'Could not read admission status. Refresh to try again.',
        check:'Could not check this invitation. Confirm the address and your owner access, then check again.',
        reserve:'The spot may already be reserved. Check invitation again before retrying.'+
          (this.emailLogin?' If reserved, use Prepare email sign-in to finish interrupted setup.':''),
        prepare:'Email sign-in setup could not be confirmed. Check invitation again before retrying setup.',
        revoke:'Could not confirm revocation. Check invitation again before retrying.'
      };
      this.error.set(messages[action]);
    }finally{
      if(this.generation===current){
        this.busy.set(false);
        if(action!=='status')this.focus('.result');
      }
    }
  }
  invitation(){
    const timing=this.accepting()?'Your spot is ready.':'Your spot is reserved. I’ll let you know when sign-in opens.';
    const instruction=this.accepting()?'Open':'Once it opens, visit';
    return [
      'You’re invited to the Prop Dragon beta!',
      timing+' '+instruction+' https://propdragon.app/studio and sign in with '+this.address()+'.',
      ...(this.emailLogin&&this.emailPrepared()!==false?['Choose Continue with email and enter the invited address as your username. Use the newest code within three minutes or choose Try another way to use your password.']:[]),
      'For a first build, try a prop small enough to fit in a backpack. What would your character never leave home without?',
      'See you in the workshop,\nThe Prop Dragon team'
    ].join('\n\n');
  }
  async copy(field:HTMLTextAreaElement){
    const current=this.generation;
    try{
      await navigator.clipboard.writeText(field.value);
      if(current===this.generation)this.notice.set('Invitation copied. No email sent.');
    }catch{
      if(current!==this.generation)return;
      field.select();
      this.notice.set('Copy the selected invitation manually.');
    }
  }
}
