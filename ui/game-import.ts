import {Component,computed,inject,input,signal} from '@angular/core';
import {Desktop} from './desktop';
import {Icon} from './icon';

@Component({selector:'pd-game-import',imports:[Icon],templateUrl:'./game-import.html',styleUrl:'./game-import.css'})
export class GameImport {
  name=input.required<string>();
  desktop=inject(Desktop);
  game=this.desktop.game;
  active=computed(()=>this.game().phase==='importing'||(this.game().phase==='stopping'&&!!this.game().progress));
  private collapsed=signal('');
  expanded=computed(()=>this.active()&&this.collapsed()!==this.game().report?.id);
  toggle(){this.collapsed.set(this.expanded()?this.game().report?.id||'':'');}
  activity=computed(()=>{
    const {progress:p,report}=this.game();
    const cache=p?.cacheMs??0,update=p?.updatedMs??0;
    const age=Math.max(0,(report?.importMs??0)-Math.max(cache,update));
    const label=cache>update?'Cache updated':p?.updatedMs!==undefined?'Godot reported progress':'';
    return {label,age};
  });
  time(ms:number){
    const seconds=Math.floor(ms/1000);
    return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }
  stop(){
    const game=this.game();
    if(game.phase==='importing'&&game.project)void this.desktop.play(game.project);
  }
}
