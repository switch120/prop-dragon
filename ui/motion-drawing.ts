import {Component,computed,input,output} from '@angular/core';
import type {Joint} from './motion-library';

@Component({
  selector:'pd-motion-drawing',
  template:`
    <svg [attr.viewBox]="'0 0 '+width()+' '+height()" [class.editable]="editable()"
      (pointerdown)="start($event)" (pointermove)="move($event)" (lostpointercapture)="drag=-1"
      (keydown)="nudge($event)" [attr.tabindex]="editable()?0:null"
      [attr.aria-label]="editable()?'Rig drawing. Select a joint and use the arrow keys to move it.':null">
      @if(image()){<image [attr.href]="image()" [attr.width]="width()" [attr.height]="height()"/>}
      @for(j of joints();track $index){
        @if(joints()[j.parent];as parent){
          <line [attr.x1]="parent.x*width()" [attr.y1]="parent.y*height()" [attr.x2]="j.x*width()" [attr.y2]="j.y*height()"/>
        }
      }
      @for(j of joints();track $index){
        <circle [attr.cx]="j.x*width()" [attr.cy]="j.y*height()" [attr.r]="editable()?10:14"
          [attr.data-joint]="$index" [class.active]="selected()===$index">
          <title>{{j.name}}</title>
        </circle>
      }
    </svg>`,
  styles:`
    :host,svg{display:block;width:100%;height:100%;min-width:0;min-height:0}
    svg.editable{touch-action:none}
    svg:focus-visible{outline:1px solid var(--copper)}
    .editable circle{cursor:grab}
    line{stroke:#adcadd;stroke-width:8;stroke-linecap:round}
    image~line{stroke:#ca7747;stroke-width:5;filter:drop-shadow(0 0 2px black)}
    circle{fill:var(--copper);stroke:#311f10;stroke-width:3}
    .editable circle:hover,circle.active{fill:#6cffe1;stroke:#143a34;stroke-width:5}
  `
})
export class Drawing {
  joints=input.required<Joint[]>();
  aspect=input(1);
  image=input('');
  selected=input(-1);
  editable=input(false);
  modify=output<{index:number;x:number;y:number}>();
  width=computed(()=>Math.max(1,this.aspect())*480);
  height=computed(()=>Math.max(1,1/this.aspect())*480);
  drag=-1;
  start(event:PointerEvent) {
    if(!this.editable()||!event.isPrimary||event.button!==0)return;
    const id=(event.target as SVGElement).getAttribute('data-joint');
    if(id===null)return;
    this.drag=Number(id);
    const svg=event.currentTarget as SVGSVGElement;
    svg.setPointerCapture(event.pointerId);
    const {x,y}=this.joints()[this.drag];
    this.modify.emit({index:this.drag,x,y});
  }
  move(event:PointerEvent) {
    const svg=event.currentTarget as SVGSVGElement;
    if(this.drag<0||!svg.hasPointerCapture(event.pointerId))return;
    const transform=svg.getScreenCTM();
    if(!transform)return;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
    this.update(this.drag,p.x/this.width(),p.y/this.height());
  }
  nudge(event:KeyboardEvent) {
    if(!this.editable())return;
    const i=this.selected(),j=this.joints()[i];
    if(!j||!event.key.startsWith('Arrow'))return;
    event.stopPropagation();event.preventDefault();
    const step=event.shiftKey?.025:.005;
    this.update(i,j.x+step*(+('ArrowRight'===event.key)-+('ArrowLeft'===event.key)),
      j.y+step*(+('ArrowDown'===event.key)-+('ArrowUp'===event.key)));
  }
  private update(index:number,x:number,y:number){
    const clamp=(v:number)=>Math.max(0,Math.min(1,v));
    this.modify.emit({index,x:clamp(x),y:clamp(y)});
  }
}
