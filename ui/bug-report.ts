import {ChangeDetectorRef,Component,computed,effect,ElementRef,inject,signal,untracked,viewChild} from '@angular/core';
import {version} from '../desktop/package.json';
import {Desktop} from './desktop';
import {account,memberRequest} from './pilot';
import {keepReport,lastReport,reportKey,validReceipt} from './report-receipt';
import {WorkspaceFrame} from './frame';
import {Icon} from './icon';

@Component({selector:'pd-bug-report',imports:[Icon],styleUrl:'./bug-report.css',templateUrl:'./bug-report.html'})
export class BugReport {
  private desktop=inject(Desktop);
  private frame=inject(WorkspaceFrame);
  private dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private previous='';
  private requestId='';
  client=this.desktop.browser?'Web':'Desktop';
  version=version;
  private render=inject(ChangeDetectorRef);
  area=signal('Studio');
  confirming=signal(false);
  message=signal('');
  details=signal(true);
  blocked=signal(false);
  preview=signal(false);
  busy=signal(false);
  receipt=signal('');
  error=signal('');
  previousReceipt=signal('');
  copyStatus=signal('');
  kept=signal(false);
  retrySeconds=signal(0);
  retrying=signal(false);
  private until=0;
  private timer?:number;
  private owner=computed(()=>reportKey(this.client,this.desktop.browser?account()?.memberId:this.desktop.member()?.id));
  private openedFor='';
  constructor(){
    effect(()=>{
      const current=this.owner();
      if(this.openedFor&&this.openedFor!==current)untracked(()=>this.discard());
    });
  }
  private resetWait(){
    window.clearInterval(this.timer);
    this.timer=undefined;
    this.retrySeconds.set(0);
  }
  private countdown(){
    this.resetWait();
    const update=()=>{
      const left=Math.ceil((this.until-Date.now())/1000);
      if(left>0)this.retrySeconds.set(left);
      else this.resetWait();
    };
    update();
    if(this.retrySeconds())this.timer=window.setInterval(update,250);
  }
  ngOnDestroy(){this.resetWait();}
  async copy(reference:string){
    if(!validReceipt(reference)||this.openedFor!==this.owner())return;
    try{
      await navigator.clipboard.writeText(reference);
      this.copyStatus.set('Reference copied.');
    }catch{this.copyStatus.set('Select the reference and copy it manually.');}
  }
  open(view:string){
    this.openedFor=this.owner();
    this.previousReceipt.set(lastReport(this.openedFor));
    this.copyStatus.set('');
    this.area.set(this.frame.page()||view);
    this.render.detectChanges();
    this.dialog().nativeElement.showModal();
  }
  private focus(selector:string){
    // Render the replacement controls before moving focus out of the old step.
    this.render.detectChanges();
    this.dialog().nativeElement.querySelector<HTMLElement>(selector)?.focus();
  }
  edit(){
    if(this.busy())return;
    this.confirming.set(false);this.preview.set(false);this.error.set('');
    this.focus('textarea');
  }
  onKey(event:KeyboardEvent){
    if(event.key!=='Escape')return;
    // A repeated native dialog cancel can be non-cancelable. Consume the key
    // before the browser closes the dialog, including held-key repeats.
    event.preventDefault();
    event.stopPropagation();
    if(!event.repeat)this.escape();
  }
  escape(){
    if(this.confirming()||this.preview()&&!this.receipt())this.edit();
    else this.close();
  }
  close(){
    if(this.busy())return;
    if(!this.receipt()&&this.message().trim()){
      this.confirming.set(true);
      this.focus('.continue');
      return;
    }
    this.discard();
  }
  discard(){
    if(this.busy())return;
    this.dialog().nativeElement.close();
    this.confirming.set(false);
    this.openedFor=this.previous=this.requestId='';
    this.until=0;this.resetWait();this.retrying.set(false);
    this.previousReceipt.set('');this.kept.set(false);this.copyStatus.set('');
    this.message.set('');this.blocked.set(false);this.details.set(true);
    this.preview.set(false);this.receipt.set('');this.error.set('');
  }
  review(){
    const text=this.message().trim();
    if(text.length<3||text.length>1500)return this.error.set('Describe what happened in 3 to 1,500 characters.');
    if(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:https?|file):\/\/|[\w.+-]+@[\w.-]+|(?:^|\s)(?:\/(?:Users|home|private)\/|[A-Z]:\\)|\b\d{6,8}\b|\b(?:bearer\s+|password\s*[:=]|sk-[a-z0-9]{12})/i.test(text))
      return this.error.set('Remove links, email addresses, local paths, codes or credentials before sending.');
    this.retrying.set(this.previous===JSON.stringify(this.data()));
    if(this.retrying())this.countdown();
    this.error.set('');this.preview.set(true);this.focus('.edit-report');
  }
  private data(){
    return {message:this.message().trim(),blocked:this.blocked(),area:this.details()?this.area():null,
      ...(this.details()?{version:this.version}:{})};
  }
  async send(){
    if(this.busy()||this.receipt()||!this.preview()||this.confirming()||!this.openedFor||this.owner()!==this.openedFor)return;
    const data=this.data(),key=JSON.stringify(data);
    if(this.previous===key&&Date.now()<this.until){this.countdown();return;}
    if(this.previous!==key){this.requestId=crypto.randomUUID();this.previous=key;}
    const id=this.requestId;
    this.resetWait();
    this.error.set('');this.busy.set(true);
    try{
      const result=await memberRequest({op:'reportBug',id,...data});
      if(id!==this.requestId||this.owner()!==this.openedFor)return;
      if(!validReceipt(result.receipt))throw Error();
      this.kept.set(keepReport(this.openedFor,result.receipt));
      this.receipt.set(result.receipt);
      this.message.set('');this.previous='';this.copyStatus.set('');
    }catch{
      if(id!==this.requestId||this.owner()!==this.openedFor)return;
      this.error.set('Delivery unconfirmed. Your draft is still here.');
      this.retrying.set(true);this.until=Date.now()+15000;this.countdown();
    }finally{
      this.busy.set(false);
      if(id===this.requestId&&this.owner()===this.openedFor)this.focus(this.receipt()?'footer .primary':'.edit-report');
    }
  }
}
