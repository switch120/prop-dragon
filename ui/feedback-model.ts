import {Component,ElementRef,input,output,signal,viewChild} from '@angular/core';
import type {renderAsset} from './viewport';
import type {Feedback} from './feedback';
import {Icon} from './icon';

@Component({selector:'pd-feedback-model',imports:[Icon],styleUrl:'./feedback-panel.css',template:`
  @if(row();as item){<h2>{{item.name}} · Original</h2><small>{{item.path}}</small>}
  <div class="source-view" #stage role="group" [attr.aria-label]="label()"></div>
  @if(viewer();as v){
    @let f=v.stats;
    <div class="lineup">
      <b>{{f.triangles.toLocaleString()}} triangles</b>
      <small>{{f.bones}} {{f.bones===1?'bone':'bones'}} · {{f.clips.length}} {{f.clips.length===1?'clip':'clips'}}</small>
      @if(f.bones){<button [attr.aria-pressed]="rig()" (click)="rig.set(!rig());v.skeleton(rig());frames()"><gam-icon name="waypoints"/>Rig overlay</button>}
      <button (click)="v.reset()"><gam-icon name="rotate-ccw"/>Reset view</button>
    </div>
    @if(f.clips.length){
      <div class="lineup transport">
        <select aria-label="Animation clip" [value]="clip()" (change)="select(+$any($event.target).value)">
          <option value="-1" [selected]="clip()===-1">Rest pose</option>
          @for(name of f.clips;track $index){<option [value]="$index" [selected]="clip()===$index">{{name}}</option>}
        </select>
        @if(clip()>=0){
          <button [disabled]="!f.clipDurations[clip()]" (click)="toggle()">{{playing()?'Pause':'Play clip'}}</button>
          <input aria-label="Clip position" type="range" min="0" step=".001" [max]="f.clipDurations[clip()]"
            [value]="time()" (input)="seek(+$any($event.target).value)">
          <small>{{time().toFixed(2)}} / {{f.clipDurations[clip()].toFixed(2)}} s</small>
        }
      </div>
      @if(poses().length){
        <div class="poses" aria-label="Clip poses">
          @for(pose of poses();track pose.time){
            <button (click)="seek(pose.time)" [attr.aria-label]="'Jump to '+pose.time.toFixed(2)+' seconds'">
              <img [src]="pose.image" alt=""><small>{{pose.time.toFixed(2)}} s</small>
            </button>
          }
        </div>
      }
    }
    @if(dimensions()){<small>{{v.textureError?'Some textures failed to load':v.imageSizes().length?'Texture dimensions · '+v.imageSizes().join(' · '):'No embedded textures'}}</small>}
    @else{<small>Drag to orbit · Scroll to zoom</small>}
  }@else if(error()){<p role="alert">Couldn’t open the 3D preview. Try opening the model again.</p>}
  @else{<p role="status">Opening {{label()}}…</p>}
  @if(row();as item){<div class="subject"><b>{{item.use||'Feedback'}}</b><p>{{item.note}}</p></div>}
`})
export class FeedbackModel{
  ready=output<void>();
  row=input<Feedback>();
  dimensions=input(false);
  label=input('Original model');
  url=input.required<string>();
  stage=viewChild.required<ElementRef<HTMLElement>>('stage');
  viewer=signal<Awaited<ReturnType<typeof renderAsset>>|null>(null);
  rig=signal(false);
  clip=signal(-1);
  time=signal(0);
  poses=signal<{image:string;time:number}[]>([]);
  playing=signal(false);
  error=signal(false);
  private stop=new AbortController();
  private frame=0;
  async ngAfterViewInit(){
    const signal=this.stop.signal;
    try{
      const {renderAsset}=await import('./viewport');
      if(signal.aborted)return;
      const viewer=await renderAsset(this.stage().nativeElement,this.url(),signal);
      if(signal.aborted)return;
      this.viewer.set(viewer);this.ready.emit();
      const {clip,seconds}=this.row()?.capture??{clip:viewer.stats.clips[0],seconds:0};
      const index=clip?viewer.stats.clips.indexOf(clip):viewer.stats.clips.length===1?0:-1;
      if(index>=0){this.clip.set(index);this.seek(seconds??0);this.frames();}
    }catch{if(!signal.aborted)this.error.set(true);}
  }
  select(index:number){
    this.clip.set(index);this.seek(0);this.frames();
  }
  frames(){
    this.poses.set([]);
    const v=this.viewer();
    if(!v||this.clip()<0)return;
    try{this.poses.set(v.sequence(this.clip(),true,this.playing(),320));}
    catch{/* Playback is still usable when frame capture is unavailable. */}
  }
  seek(t:number){
    cancelAnimationFrame(this.frame);this.playing.set(false);
    const viewer=this.viewer()!;
    if(this.clip()<0)viewer.rest();
    else viewer.seek(this.clip(),t);
    this.time.set(viewer.time());
  }
  toggle(){
    if(this.playing()){this.seek(this.viewer()!.time());return;}
    this.playing.set(true);this.viewer()!.play(this.clip(),true);
    const tick=()=>{this.time.set(this.viewer()!.time());this.frame=requestAnimationFrame(tick);};
    tick();
  }
  ngOnDestroy(){cancelAnimationFrame(this.frame);this.stop.abort();}
}
