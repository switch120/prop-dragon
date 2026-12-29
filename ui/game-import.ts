import {Component,computed,inject,input,signal} from '@angular/core';
import {Desktop} from './desktop';
import {Icon} from './icon';

@Component({selector:'pd-game-import',imports:[Icon],templateUrl:'./game-import.html',styleUrl:'./game-import.css'})
export class GameImport {
  names=input.required<Map<string,string>>();
  selected=input.required<string>();
  titleText=input.required<string>();
  projectName(id?:string){return id===this.selected()?this.titleText():this.names().get(id||'')||'Game';}
  name=computed(()=>this.projectName(this.game().project));
  desktop=inject(Desktop);
  game=computed(()=>{
    const job=this.desktop.game();
    return job.parallel&&!job.progress?job.parallel:job;
  });
  secondary=computed(()=>this.desktop.game().progress?this.desktop.game().parallel:undefined);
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
    if(game.phase==='importing')void this.desktop.stopRun(game);
  }
}
