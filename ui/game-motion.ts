import {MotionReview} from './motion-review';
import type {Sound} from './audio-tools';
import {Component,computed,effect,input,output,signal} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {motionAdvice} from '../api/motion-advice';
import type {Action} from './field-preview';
import type {Asset} from './findings';
import type {Viewer} from './art-tools';

@Component({selector:'pd-game-motion',imports:[DecimalPipe,MotionReview],templateUrl:'./game-motion.html',styles:`
  :host{display:block;min-width:0;font-size:13px}
  section{padding-block:16px}
  .source{display:block;overflow-wrap:anywhere;color:var(--muted);font:11px/1.5 var(--mono)}
  .reference{margin-top:9px;overflow-wrap:anywhere}
  .quick{margin-top:10px}
  .quick button[aria-pressed=true]{background:var(--copper);color:#231b14}
  input{width:100%;margin-block:10px 5px;accent-color:var(--copper)}
  summary{cursor:pointer;font-weight:600;color:var(--mint);margin-top:12px}
  small{display:block;color:var(--muted);line-height:1.5}
  .title{color:var(--copper);margin-bottom:6px}
`})
export class GameMotion{
  model=input.required<Asset>();
  project=input.required<string>();
  assets=input.required<Asset[]>();
  local=input<Sound[]>();
  pauseEditor=output<void>();
  viewer=input.required<Viewer|null>();
  mode=input.required<string>();
  discuss=output<string>();
  reportedClips=input(0);
  advice=computed(()=>motionAdvice(this.model(),this.reportedClips()));
  field=computed(()=>this.model().gameLinks?.field);
  action=signal<Action>('reload');
  point=signal(0);
  phase=signal(0);
  playing=signal(false);
  message=signal('');
  duration=computed(()=>this.field()?.[this.action()]??0);
  private frame=0;
  constructor(){
    effect(cleanup=>{
      const viewer=this.viewer(),f=this.field(),mode=this.mode();
      this.pause();this.phase.set(0);this.message.set('');this.point.set(0);
      if(!viewer||!f)return;
      if(mode==='Animation')viewer.frameField(f,this.action());
      cleanup(()=>{this.pause();viewer.field();if(mode==='Animation')viewer.frameField();});
    });
    effect(()=>{
      const v=this.viewer(),f=this.field();
      if(!v||!f)return;
      if(this.mode()==='Rigging')v.field(f,undefined,0,this.point());
      else if(this.mode()==='Animation'&&this.phase()>0)v.field(f,this.action(),this.phase());
      else v.field();
    });
  }
  pause(){cancelAnimationFrame(this.frame);this.playing.set(false);}
  seek(value:number){this.pause();this.phase.set(value);}
  play(){
    if(this.playing()){this.pause();return;}
    const length=this.duration()*1000;
    if(!length)return;
    const start=performance.now()-(this.phase()>=1?0:this.phase())*length;
    this.playing.set(true);
    const step=(now:number)=>{
      const t=Math.min(1,Math.max(0,(now-start)/length));
      this.phase.set(t);
      if(t<1)this.frame=requestAnimationFrame(step);
      else this.pause();
    };
    this.frame=requestAnimationFrame(step);
  }
  save(){
    const f=this.field(),v=this.viewer();
    if(!v||!f)return;
    try{
      const bytes=v.trial(f);
      const url=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
      const a=document.createElement('a');
      a.href=url;a.download=this.model().path.split('/').pop()!.replace(/\.glb$/i,'')+'-motion-trial.glb';
      a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      this.message.set('Trial prepared · '+(bytes.byteLength/1048576).toFixed(2)+' MiB · 2 clips. Reopen the copy to check playback.');
    }catch{this.message.set('This file needs a manual rig review. Trial export supports a single rigid mesh with embedded textures.');}
  }
  ngOnDestroy(){this.pause();}
}
