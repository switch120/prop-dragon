import {Component, computed, effect, output, ElementRef, inject, input, OnDestroy, signal} from '@angular/core';
import {type Cue,type Sound,projectSound,smallWave,readSamples} from './audio-tools';
import {Icon} from './icon';
import {ListPlayer} from './list-player';
import {fraction} from './preview';

// One observer and at most two simultaneous decodes across both scroll panes.
// Retain only tiny envelopes. Browser file keys are scoped to the actual File.
const envelopes=new Map<string|File,number[]>();
const jobs=new Map<string|File,Job>();
type Reader=(samples:number[]|null)=>void;
type Job={readers:Set<Reader>;sound:Sound;controller?:AbortController};
let running=0;
function pump(){
  for(const [key,job] of jobs){
    if(running>=2)break;
    if(job.controller)continue;
    const control=job.controller=new AbortController();
    running++;
    void readSamples(job.sound,control.signal,12000).then(buffer=>{
      const shape=smallWave(buffer);
      if(control.signal.aborted)return;
      if(envelopes.size>=1000)envelopes.delete(envelopes.keys().next().value!);
      if(typeof key==='string')envelopes.set(key,shape);
      else files.set(key,shape);
      job.readers.forEach(write=>write(shape));
    }).catch(()=>job.readers.forEach(write=>write(null))).finally(()=>{
      if(jobs.get(key)===job)jobs.delete(key);
      running--;pump();
    });
  }
}
const files=new WeakMap<File,number[]>();
function subscribe(s:Sound,write:Reader){
  const key=s.file??s.key;
  const previous=s.waveform??(typeof key==='string'?envelopes.get(key):files.get(key));
  if(previous){write(previous);return;}
  const job:Job=jobs.get(key)??{readers:new Set(),sound:s};
  jobs.set(key,job);job.readers.add(write);pump();
  return ()=>{
    job.readers.delete(write);
    if(!job.readers.size&&jobs.get(key)===job){
      jobs.delete(key);
      job.controller?.abort();
    }
  };
}
const entries=new WeakMap<Element,(visible:boolean)=>void>();
const visibleRows=new IntersectionObserver(records=>{
  for(const record of records)entries.get(record.target)?.(record.isIntersecting);
});

@Component({
  selector:'gam-wave',imports:[Icon],
  template:`
    <button type="button" class="listen" (click)="clicked($event)" (keydown)="keys($event)"
      (pointermove)="hover.set(position($event))" (pointerleave)="hover.set(null)"
      [attr.aria-label]="'Audition '+item()?.title" [class.sounding]="current()"
      [title]="current()?'Click to seek · Escape to stop':'Click anywhere to listen from that point'">
    @if(path()){
      <svg viewBox="0 0 144 32" preserveAspectRatio="none" aria-hidden="true">
        <path [attr.d]="path()" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
    }@else if(failed()){
      <gam-icon name="audio-lines" title="Waveform unavailable"/>
    }@else{<span></span>}
    @if(current();as active){
      <span class="played" [style.width.%]="active.ratio*100"></span>
    }
    @if(hover()!==null){<span class="cursor" [style.left.%]="hover()!*100"></span>}
    </button>`,
  styles:`
    :host{display:flex;align-items:center;justify-content:center;flex:none;width:100%;height:100%;position:relative;z-index:1}
    .listen{position:relative;color:inherit;width:100%;height:100%;border-radius:4px;overflow:hidden}
    .listen:hover,.listen:focus-visible,.sounding{background:#7fe2be16;color:#9df2d5}
    .played,.cursor{position:absolute;inset:0 auto 0 0;height:100%;background:#ffaf782b;opacity:1;border-right:2px solid #ffc28f}
    .cursor{border-color:white;opacity:.8;width:0;pointer-events:none}
    svg{pointer-events:none}
    svg{display:block;width:100%;height:100%}
    span{height:1px;width:100%;background:currentColor;opacity:.3}
  `
})
export class MiniWave implements OnDestroy{
  sound=input<Sound>();
  cue=input<Cue>();
  project=input('');
  stopOnExit=input(false);
  beforePlay=output<void>();
  private player=inject(ListPlayer);
  item=computed(()=>this.sound()??(this.cue()?projectSound(this.project(),this.cue()!):null));
  hover=signal<number|null>(null);
  current=computed(()=>{
    const state=this.player.state();
    return state && state.key===this.item()?.key&&!state.error ? state : null;
  });
  position(event:MouseEvent){
    const rect=(event.currentTarget as HTMLElement).getBoundingClientRect();
    return fraction(event.clientX,rect.left,rect.width);
  }
  private start(at:number){
    const item=this.item();
    if(!item)return;
    this.beforePlay.emit();
    void this.player.transport.start(item,at);
  }
  clicked(event:MouseEvent){
    event.stopPropagation();
    if(event.detail===0&&this.current()){this.player.transport.stop();return;}
    this.start(event.detail===0?0:this.position(event));
  }
  keys(event:KeyboardEvent){
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const at=(this.current()?.ratio??0)+(event.key==='ArrowRight'?.05:-.05);
    this.start(event.key==='Home'?0:event.key==='End'?.95:at);
  }
  private host=inject(ElementRef<HTMLElement>).nativeElement;
  private visible=signal(false);
  private shape=signal<number[]|null|undefined>(undefined);
  failed=computed(()=>this.shape()===null);
  path=computed(()=>{
    const samples=this.shape();
    if(!samples?.length)return '';
    return samples.map((v,i)=>{
      const h=Math.round(Math.sqrt(Math.min(1,Math.max(0,v)))*14);
      return 'M'+(i*3+1.5)+' '+(15.8-h)+'V'+(16.2+h);
    }).join('');
  });
  constructor(){
    entries.set(this.host,value=>this.visible.set(value));
    visibleRows.observe(this.host);
    effect(cleanup=>{
      const sound=this.item();
      this.shape.set(undefined);
      if(!sound||!this.visible())return;
      const off=subscribe(sound,value=>this.shape.set(value));
      if(off)cleanup(off);
    });
  }
  ngOnDestroy(){
    if(this.stopOnExit()&&this.current())this.player.transport.stop();
    visibleRows.unobserve(this.host);entries.delete(this.host);
  }
}
