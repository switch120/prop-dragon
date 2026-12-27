import {Component,ElementRef,inject,signal,viewChild} from '@angular/core';
import {version} from '../desktop/package.json';
import {Desktop} from './desktop';
import {memberRequest} from './pilot';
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
  area='Studio';
  message=signal('');
  details=signal(true);
  blocked=signal(false);
  preview=signal(false);
  busy=signal(false);
  receipt=signal('');
  error=signal('');
  open(view:string){
    this.area=this.frame.page()||view;
    this.dialog().nativeElement.showModal();
  }
  close(){
    if(this.busy())return;
    this.dialog().nativeElement.close();
    this.previous=this.requestId='';
    this.message.set('');this.blocked.set(false);this.details.set(true);
    this.preview.set(false);this.receipt.set('');this.error.set('');
  }
  review(){
    const text=this.message().trim();
    if(text.length<3||text.length>1500)return this.error.set('Describe what happened in 3 to 1,500 characters.');
    if(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:https?|file):\/\/|[\w.+-]+@[\w.-]+|(?:^|\s)(?:\/(?:Users|home|private)\/|[A-Z]:\\)|\b\d{6,8}\b|\b(?:bearer\s+|password\s*[:=]|sk-[a-z0-9]{12})/i.test(text))
      return this.error.set('Remove links, email addresses, local paths, codes or credentials before sending.');
    this.error.set('');this.preview.set(true);
  }
  async send(){
    if(this.busy()||this.receipt()||!this.preview())return;
    this.error.set('');this.busy.set(true);
    try{
      const data={message:this.message().trim(),blocked:this.blocked(),area:this.details()?this.area:null,...(this.details()?{version:this.version}:{})};
      const key=JSON.stringify(data);
      if(this.previous!==key){this.requestId=crypto.randomUUID();this.previous=key;}
      const result=await memberRequest({op:'reportBug',id:this.requestId,...data});
      if(typeof result.receipt!=='string'||!/^PD-[A-F0-9]{12}$/.test(result.receipt))throw Error();
      this.receipt.set(result.receipt);
    }catch{
      this.error.set('Delivery unconfirmed. Wait 15 seconds and retry, or email support@aethercode.com. Your draft stays here until you close.');
    }finally{this.busy.set(false);}
  }
}
