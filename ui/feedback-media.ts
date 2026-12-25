import {Component,computed,inject,input,output,linkedSignal} from '@angular/core';
import {Icon} from './icon';
import {MiniWave} from './wave';
import {ListPlayer} from './list-player';
import {projectSound,type Sound} from './audio-tools';
import type {Asset} from './findings';
import type {Feedback} from './feedback';
import {formatName} from '../api/wav';

@Component({
  selector:'pd-feedback-media',imports:[Icon,MiniWave],template: `
    @let r=row();
    @if(sound();as s){
      <div class="sound">
        <button class="play" [disabled]="!s.url" (click)="toggle(s)"
          [attr.aria-label]="(active()?'Stop original ':'Play original ')+r.name" [title]="active()?'Stop':'Play original from start'">
          <gam-icon [name]="active()?'pause':'play'"/>
        </button>
        <div class="audio">
          <div class="tags"><b>Original</b><small>{{format()}}</small></div>
          @if(s.url){<gam-wave [sound]="s"/>}@else{<small>Source unavailable</small>}
          @if(error()){<small role="alert">{{error()}}</small>}
        </div>
      </div>
    }@else if(r.kind==='model'){
      @let facts=asset()?.facts;
      <button class="model" [disabled]="!asset()&&!original()" (click)="inspect.emit()"
          [attr.aria-label]="'Preview original '+r.name" title="Inspect model, rig and animation">
        <div class="image">
          @if(image()){<img loading="lazy" decoding="async" [src]="image()" alt="" (error)="image.set('')">}
          @else{<gam-icon name="box"/>}
        </div>
        <div class="meta">
          <b>Original · GLB</b>
          @if(r.capture.clip){<small>{{r.capture.clip}} · {{r.capture.seconds??0}} s</small>}
          @if(facts){
            <small>{{facts.triangles.toLocaleString()}} triangles</small>
            @if(facts.bones||facts.clips.length){<small>{{facts.bones}} {{facts.bones===1?'bone':'bones'}} · {{facts.clips.length}} {{facts.clips.length===1?'clip':'clips'}}</small>}
          }
        </div>
        <gam-icon name="expand"/>
      </button>
    }
  `,styles:`
    :host{display:block;margin:12px 0}
    .sound,.model{display:flex;align-items:center;width:100%;min-height:100px;gap:15px;border-radius:9px;
      text-align:left;background:#1c2228;box-shadow:0 0 0 1px #ffffff08 inset}
    .sound{padding:12px 16px}
    .play{width:40px;height:40px;flex:none;border-radius:50%;color:var(--mint);border:1px solid #83dcb963;background:#83dcb912}
    .play:hover:enabled{background:var(--mint);color:var(--base)}
    .audio{flex:1;min-width:0}
    .tags{display:flex;gap:6px;align-items:center;justify-content:space-between;flex-wrap:wrap}
    b{font-size:13px;font-weight:600}
    small{font-size:12px;color:var(--muted)}
    [role=alert]{color:var(--copper)}
    gam-wave{height:46px;color:var(--mint);margin-top:5px}
    .model{justify-content:flex-start;padding-right:14px;overflow:hidden}
    .model:hover:enabled{box-shadow:0 0 0 1px #ffaf7880 inset}
    button:disabled{opacity:.6;cursor:default}
    .image{flex:none;display:grid;place-items:center;width:34%;height:104px;background:radial-gradient(ellipse at 50% 45%,#58606b,#282f39)}
    img{width:100%;height:104px;object-fit:contain}
    .meta{min-width:0;flex:1;display:grid;gap:3px;overflow-wrap:anywhere}
    .model>gam-icon{color:var(--copper)}
    @media(max-width:520px){.sound,.model{gap:9px}.sound{padding:10px}}
  `
})
export class FeedbackMedia{
  row=input.required<Feedback>();
  asset=input<Asset>();
  project=input.required<string>();
  original=input('');
  thumb=input('');
  inspect=output<void>();
  image=linkedSignal(()=>this.thumb());
  private player=inject(ListPlayer);
  format=computed(()=>{
    const f=this.row().format??this.asset()?.wave;
    return f?formatName(f):this.row().path.split('.').pop()?.toUpperCase();
  });
  sound=computed<Sound|null>(()=>{
    const r=this.row(),a=this.asset(),url=this.original();
    if(r.kind!=='sound')return null;
    if(!url&&a)return projectSound(this.project(),a);
    return {key:'feedback:'+url,title:r.name,category:'Original',tags:[],url};
  });
  private progress=computed(()=>{
    const state=this.player.state();
    return state&&state.key===this.sound()?.key?state:null;
  });
  active=computed(()=>!!this.progress()&&!this.progress()?.error);
  error=computed(()=>this.progress()?.error);
  toggle(s:Sound){
    if(this.active())this.player.transport.stop();
    else void this.player.transport.start(s,0);
  }
}
