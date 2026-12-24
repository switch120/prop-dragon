import {Component, ElementRef, inject, input, OnDestroy, OnInit, signal} from '@angular/core';
import {Icon} from './icon';

// One observer per scrolling library. The root margin applies to the pane,
// so we can prefetch two rows even when the list is clipped by its own edges.
const observers=new WeakMap<Element,IntersectionObserver>();
const rows=new WeakMap<Element,(near:boolean)=>void>();
function observerFor(root:Element){
  let observer=observers.get(root);
  if(!observer){
    observer=new IntersectionObserver(records=>{
      for(const entry of records)rows.get(entry.target)?.(entry.isIntersecting);
    },{root,rootMargin:'140px 0px'});
    observers.set(root,observer);
  }
  return observer;
}

@Component({
  selector:'gam-model-thumb',imports:[Icon],
  host:{'aria-hidden':'true'},
  template:`
    @if(state()!=='ready'){<gam-icon name="box" [class.pending]="state()==='loading'"/>}
    @if(state()==='loading'||state()==='ready'){
      <img [src]="src()" alt="" decoding="async" fetchpriority="low" draggable="false"
        [class.ready]="state()==='ready'" (load)="finish('ready')" (error)="finish('failed')">
    }`,
  styles:`
    :host{display:grid;place-items:center;width:100%;height:100%;position:relative;pointer-events:none}
    img{position:absolute;inset:0;opacity:0}
    img.ready{opacity:1;background:radial-gradient(ellipse at 50% 42%,#718196,#3c4858 85%);box-shadow:inset 0 0 0 1px #ffffff14}
    @media(prefers-reduced-motion:no-preference){
      img{transition:opacity .14s}
      .pending{animation:pulse 1.2s ease-in-out infinite alternate}
      @keyframes pulse{from{opacity:.35}to{opacity:.8}}
    }
  `
})
export class ModelThumb implements OnInit, OnDestroy {
  src=input.required<string>();
  scrollRoot=input.required<HTMLElement>();
  state=signal<'idle'|'loading'|'ready'|'failed'>('idle');
  private element=inject(ElementRef<HTMLElement>).nativeElement;
  private timer?:ReturnType<typeof setTimeout>;

  ngOnInit(){
    const observer=observerFor(this.scrollRoot());
    rows.set(this.element,near=>{
      clearTimeout(this.timer);
      // Let fast scrolling and filtering settle before queuing a render.
      if(near && this.state()==='idle'){
        this.timer=setTimeout(()=>this.state.set('loading'),85);
      }else if(!near && this.state()==='loading'){
        this.state.set('idle');
      }
    });
    observer.observe(this.element);
  }
  finish(result:'ready'|'failed'){
    if(this.state()!=='loading')return;
    this.state.set(result);
    this.disconnect();
  }
  ngOnDestroy(){this.disconnect();}
  private disconnect(){
    clearTimeout(this.timer);
    rows.delete(this.element);
    observers.get(this.scrollRoot())?.unobserve(this.element);
  }
}
