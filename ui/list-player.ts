import {Injectable,OnDestroy,signal} from '@angular/core';
import {ClipPlayer,type Progress} from './preview';

@Injectable({providedIn:'root'})
export class ListPlayer implements OnDestroy{
  state=signal<Progress|null>(null);
  finished=signal<{key:string;duration:number}|null>(null);
  transport=new ClipPlayer(value=>{
    if(!value)this.finished.set(null);
    this.state.set(value);
  });
  toggleFile(key:string,file:File){
    const current=this.state();
    if(current?.key===key&&!current.error){this.transport.stop();return;}
    void this.transport.start({key,title:file.name,tags:[],category:'Project',file},0,duration=>this.finished.set({key,duration}));
  }
  ngOnDestroy(){this.transport.dispose();}
}
