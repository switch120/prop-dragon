import {Injectable,OnDestroy,signal} from '@angular/core';
import {ClipPlayer,type Progress} from './preview';

@Injectable({providedIn:'root'})
export class ListPlayer implements OnDestroy{
  state=signal<Progress|null>(null);
  transport=new ClipPlayer(value=>this.state.set(value));
  ngOnDestroy(){this.transport.dispose();}
}
