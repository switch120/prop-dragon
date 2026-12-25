import {Injectable,signal} from '@angular/core';

export type Destination='Drive'|'Assets'|'Concepts'|'Creations'|'Feedback'|'Project'|'Usage';

// Keep the underlying Studio mounted so returning preserves editor state.
// Only contextual actions use showModal and take over focus.
@Injectable({providedIn:'root'})
export class WorkspaceFrame {
  page=signal<Destination|null>(null);
  private current?:HTMLDialogElement;
  open(name:Destination,view:HTMLDialogElement){
    if(this.current!==view)this.leave();
    this.current=view;
    this.page.set(name);
    view.classList.add('workspace-page');
    view.setAttribute('role','region');
    if(!view.open)view.show();
    view.scrollTop=0;
    view.querySelector('.body')?.scrollTo(0,0);
    view.addEventListener('close',()=>{
      if(!view.open&&this.current===view)this.leave();
    },{once:true});
  }
  leave(){
    const el=this.current;
    if(!el)return;
    this.current=undefined;this.page.set(null);
    el.classList.remove('workspace-page');
    el.removeAttribute('role');
    el.close();
  }
}
