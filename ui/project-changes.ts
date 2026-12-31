import {Component,ElementRef,input,output,signal,viewChild} from '@angular/core';
import {DatePipe} from '@angular/common';
import type {FeedbackPanel} from './feedback-panel';
import type {ProjectFiles} from './project-files';
import {Icon} from './icon';

@Component({selector:'pd-changes',imports:[Icon,DatePipe],templateUrl:'./project-changes.html',styleUrl:'./project-changes.css'})
export class ProjectChanges {
  queue=input.required<FeedbackPanel>();
  files=input<ProjectFiles|null>();
  assets=output<void>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private attempt=0;
  snapshot=signal<Awaited<ReturnType<FeedbackPanel['inspectProject']>>|undefined>(undefined);
  loading=signal(false);
  scope=signal('');
  revision=signal('');
  open(){
    const dialog=this.sheet().nativeElement;
    if(!dialog.open)dialog.showModal();
    const q=this.queue(),id=++this.attempt;
    this.scope.set(q.scope());this.revision.set(q.revision());
    this.snapshot.set(undefined);
    this.loading.set(q.installable()&&!q.unavailable());
    if(this.loading())void q.inspectProject().then(value=>{
      if(id===this.attempt)this.snapshot.set(value);
    }).catch(()=>{}).finally(()=>{if(id===this.attempt)this.loading.set(false);});
  }
  close(){
    this.attempt++;this.snapshot.set(undefined);this.sheet().nativeElement.close();
  }
  feedback(){
    this.close();
    if(this.queue().frame.page()!=='Feedback')this.queue().open();
  }
}
