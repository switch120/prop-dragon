import {Sterling} from './sterling';
import {GameFile} from '../game-download';
import {Component,ElementRef,OnDestroy,signal,viewChild} from '@angular/core';
import {Action,Cue,dt,Island} from './island';
import {cover,Painter,sky} from './paint';
import bell from './bell.wav';
import hit from './hit.wav';
import jump from './jump.wav';
import puff from './puff.wav';
import quill from './quill.wav';
import rush from './rush.wav';
import strike from './strike.wav';
import wake from './wake.wav';
import warn from './warn.wav';

const cues={bell,hit,jump,puff,quill,rush,strike,wake,warn};
const keys:Record<string,Action>={
  ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'jump',KeyW:'jump',ArrowUp:'jump',
  KeyF:'fire',KeyJ:'fire',KeyK:'dash',ShiftLeft:'dash',ShiftRight:'dash'
};

@Component({imports:[GameFile,Sterling],selector:'pd-first-flight',templateUrl:'./showcase.html',styleUrl:'./showcase.css',
  host:{'(window:blur)':'pause()', '(document:visibilitychange)':'visibility()'}})
export class Showcase implements OnDestroy{
  readonly cover=cover;
  readonly sky=sky;
  readonly pad=[
    ['left','←','Move left'],['right','→','Move right'],['dash','Dash','Dash'],['fire','Fire','Breathe fire'],['jump','Jump','Jump or flap']
  ] as const;
  readonly panel=viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  readonly stage=viewChild.required<ElementRef<HTMLCanvasElement>>('stage');
  readonly sterling=signal(true);
  readonly guest=viewChild.required<ElementRef<HTMLButtonElement>>('guest');
  readonly trigger=viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  readonly state=signal<'closed'|'loading'|'playing'|'paused'|'won'|'failed'>('closed');
  readonly muted=signal(false);
  readonly hint=signal('');
  readonly stats=signal('');
  private sound?:AudioContext;
  private samples=new Map<Cue,AudioBuffer>();
  private game=new Island();
  private painter?:Painter;
  private frame=0;
  private last=0;
  private elapsed=0;
  private controls=new Map<string,Action>();
  private jump=false;
  private dash=false;
  private fire=false;
  private audio(){
    if(this.sound || this.muted() || typeof AudioContext==='undefined')return;
    try{
      const context=this.sound=new AudioContext();
      const samples=this.samples;
      for(const name of Object.keys(cues) as Cue[])
        void context.decodeAudioData(new Uint8Array(cues[name]).buffer).then(data=>samples.set(name,data)).catch(()=>{});
    }catch{ /* A disabled audio device must not prevent play. */ }
  }
  private play(name:Cue){
    const buffer=this.samples.get(name);
    if(!buffer || this.muted() || !this.sound)return;
    const source=this.sound.createBufferSource(),gain=this.sound.createGain();
    source.buffer=buffer;gain.gain.value=.40;
    source.connect(gain).connect(this.sound.destination);source.start();
  }
  aim(event:PointerEvent){
    if(event.button!==0)return;
    this.stage().nativeElement.focus({preventScroll:true});
    this.touch(event,'fire');
  }
  private release(){
    this.controls.clear();this.jump=this.dash=this.fire=false;
  }
  private silence(){
    void this.sound?.close().catch(()=>{});this.sound=undefined;this.samples=new Map();
  }
  toggleSound(){
    this.muted.update(value=>!value);
    if(this.muted())this.silence();
    else if(this.state()==='playing')this.audio();
  }
  async start(sterling=this.sterling()){
    this.sterling.set(sterling);
    const panel=this.panel().nativeElement,canvas=this.stage().nativeElement;
    if(!panel.open)panel.showModal();
    this.release();this.audio();
    this.state.set('loading');this.stats.set('');this.hint.set('Preparing Emberfall…');
    this.game=new Island(name=>this.play(name));
    let painter:Painter|undefined;
    try{
      painter=this.painter=new Painter(canvas.getContext('2d')!,matchMedia('(prefers-reduced-motion: reduce)').matches,sterling);
      await painter.ready;
      if(this.painter!==painter || !panel.open)return;
      this.elapsed=0;
      this.draw(0);
      if(document.hidden){this.state.set('paused');this.silence();}
      else this.resume();
    }catch{
      if(painter && this.painter!==painter)return;
      this.silence();this.state.set('failed');this.hint.set('Emberfall could not load. Close the game and try again.');
    }
  }
  private draw(seconds:number){
    const g=this.game;
    this.painter!.frame(g,seconds);
    this.hint.set(g.hint);
    this.stats.set('Health '+g.hp+'/4  ·  Flames '+g.flames+'/3  ·  Feathers '+(5-g.feathers.length)+'/5');
  }
  private tick=(now:number)=>{
    if(this.state()!=='playing')return;
    const seconds=Math.min(.1,Math.max(0,(now-this.last)/1000));
    this.last=now;this.elapsed+=seconds;
    const held=new Set(this.controls.values());
    while(this.elapsed>=dt){
      this.game.step(Number(held.has('right'))-Number(held.has('left')),this.jump,held.has('jump'),this.fire||held.has('fire'),this.dash);
      this.jump=this.dash=this.fire=false;
      this.elapsed-=dt;
    }
    this.draw(seconds);
    if(this.game.won){this.state.set('won');this.release();return;}
    this.frame=requestAnimationFrame(this.tick);
  };
  resume(){
    if(!this.painter || !['loading','paused'].includes(this.state()))return;
    this.audio();this.last=performance.now();this.state.set('playing');
    this.stage().nativeElement.focus({preventScroll:true});
    this.frame=requestAnimationFrame(this.tick);
  }
  pause(){
    if(this.state()!=='playing')return;
    cancelAnimationFrame(this.frame);this.release();this.silence();this.state.set('paused');
  }
  visibility(){if(document.hidden)this.pause();}
  private press(id:string,action:Action){
    if(this.state()!=='playing')return;
    this.controls.set(id,action);
    if(action==='jump')this.jump=true;
    if(action==='dash')this.dash=true;
    if(action==='fire')this.fire=true;
  }
  key(event:KeyboardEvent){
    event.stopPropagation();
    if(event.type==='keyup'){this.controls.delete(event.code);return;}
    if(event.altKey || event.metaKey || event.ctrlKey)return;
    if(event.code==='KeyP' && !event.repeat){
      if(this.state()==='playing')this.pause();
      else if(this.state()==='paused')this.resume();
      return;
    }
    if(event.code==='Space' && event.target instanceof HTMLButtonElement)return;
    if(!keys[event.code])return;
    event.preventDefault();
    if(!event.repeat)this.press(event.code,keys[event.code]);
  }
  touch(event:PointerEvent,action:Action){
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.press(String(event.pointerId),action);
  }
  lift(event:PointerEvent){this.controls.delete(String(event.pointerId));}
  activate(event:MouseEvent,action:Action){
    // Assistive clicks and keyboard activation have no captured pointer.
    if(event.detail!==0)return;
    const id='activate-'+action;
    this.press(id,action);
    setTimeout(()=>this.controls.delete(id),180);
  }
  close(){
    this.stop();
    // Native focus restoration happens before the queued close event. Only
    // provide a fallback if the user has not already moved on to another control.
    const panel=this.panel().nativeElement,active=panel.ownerDocument.activeElement;
    if(!active||active===panel.ownerDocument.body||panel.contains(active)){
      (this.sterling()?this.trigger():this.guest()).nativeElement.focus({preventScroll:true});
    }
  }
  private stop(){
    cancelAnimationFrame(this.frame);this.release();this.silence();this.painter=undefined;this.state.set('closed');
  }
  ngOnDestroy(){this.stop();}
}
