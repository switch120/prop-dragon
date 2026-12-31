import {Injectable,OnDestroy,signal} from '@angular/core';
import {ClipPlayer,type Progress} from './preview';

@Injectable({providedIn:'root'})
export class ListPlayer implements OnDestroy{
  state=signal<Progress|null>(null);
  transport=new ClipPlayer(value=>this.state.set(value));
  toggleFile(key:string,file:File){
    const current=this.state();
    if(current?.key===key&&!current.error){this.transport.stop();return;}
    void this.transport.start({key,title:file.name,tags:[],category:'Project',file},0);
  }
  ngOnDestroy(){this.transport.dispose();}
}
