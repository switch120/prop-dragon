import {Component,computed,input} from '@angular/core';
import {type PlayPhase,type Recipe} from './foundation';

// In the editor only Play, a board click or a game control may give the
// engine focus. The Community player already has its own tab stop.
export function activateGame(canvas:HTMLCanvasElement){
  if(!canvas.hasAttribute('tabindex'))canvas.tabIndex=-1;
  canvas.focus({preventScroll:true});
}

// Send the same key events as the keyboard, scoped to this one preview.
// Pointer capture keeps a held control paired with its release outside the pad.
@Component({
  selector:'pd-game-controls',
  template:`
    <div role="group" aria-label="Game controls">
      @for(key of controls();track key[0]){
        <button type="button" [attr.aria-label]="key[2]||key[1]"
          (pointerdown)="press($event,key[0])" (lostpointercapture)="release($event)"
          (pointerup)="release($event)" (pointercancel)="release($event)"
          (click)="activate($event,key[0])">{{key[1]}}</button>
      }
    </div>
    <small>For the best experience, play on a larger screen with a keyboard.</small>`,
  styles:`
    :host{display:none}
    @media(max-width:820px),(pointer:coarse){
      :host{display:block;margin:10px auto 0;width:min(100%,580px)}
      div{display:flex;gap:6px;flex-wrap:wrap}
      button{flex:1 0 auto;min-width:44px;min-height:46px;padding:8px;border:1px solid #525d69;
        border-radius:10px;background:#242c35;color:#f8f8f8;font:bold 15px system-ui;
        touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
      button:active{background:var(--copper);color:#17130e}
      small{display:block;font:13px/1.4 system-ui;color:var(--muted);margin-top:6px}
    }
    @media(max-height:540px) and (min-width:550px){
      button{font-size:14px;padding:5px;min-height:44px}
      small{display:none}
    }`
})
export class GameControls {
  canvas=input.required<HTMLCanvasElement>();
  recipe=input.required<Recipe>();
  phase=input<PlayPhase>('opening');
  private held=new Map<number,{el:HTMLCanvasElement;code:string}>();
  controls=computed(()=>{
    const {scenario:g,mode}=this.recipe();
    const phase=this.phase();
    if(phase==='advance'||phase==='replay')return [['KeyE',phase==='advance'?'Next stage':'Replay'],['KeyR','Reset']];
    if(phase==='finished')return [['KeyR','Reset']];
    const move=[['KeyA','←','Move left'],['KeyW','↑','Move up'],['KeyS','↓','Move down'],['KeyD','→','Move right']];
    const keys:string[][]=[];
    if(mode==='depth')keys.push(...move,['Space',g==='vault'?'Fire':'Punch'],['KeyE',g==='vault'?'Burst':'Leap']);
    else if(g==='cinder')keys.push(move[0],['KeyS','Brake'],move[3]);
    else if(g==='prism'||g==='corsair'){
      keys.push(['KeyA','Prev','Previous '+(g==='prism'?'mirror':'port')],['KeyD','Next','Next '+(g==='prism'?'mirror':'port')],['Space',g==='prism'?'Rotate':'Claim']);
    }else if(g==='batter')keys.push(move[1],move[2],['Space','Fire'],['KeyE','Volley']);
    else if(mode==='platform')keys.push(move[0],move[3],['Space',g==='clock'?'Low jump':'Jump']);
    else{
      keys.push(...move);
      if(mode==='shooter'||mode==='adventure'){
        keys.push(['ArrowLeft','↶','Turn left'],['ArrowRight','↷','Turn right'],
          ['Space',mode==='shooter'?'Fire':g==='airmail'?'Boost':'Jump']);
      }
      if(g==='lotus')keys.push(['Space','Leap']);
      if(mode==='sim'||mode==='rpg')keys.push(['KeyE','Interact']);
    }
    if(this.recipe().v===3){
      if(phase==='second'&&g==='batter')keys.push(['KeyU','Jam']);
      if(phase==='second'&&g==='kindle')keys.push(['KeyE','Build']);
      if(g==='trail')keys.push(['KeyE','Interact']);
    }
    if(mode==='puzzle')keys.push(['KeyU','Undo']);
    keys.push(['KeyR','Reset']);
    return keys;
  });
  private key(el:HTMLCanvasElement,code:string,down:boolean){
    el.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,cancelable:true}));
  }
  press(event:PointerEvent,code:string){
    if(event.button!==0)return;
    event.preventDefault();
    const el=this.canvas();
    activateGame(el);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.held.set(event.pointerId,{el,code});
    this.key(el,code,true);
  }
  release(event:PointerEvent){
    const key=this.held.get(event.pointerId);
    if(!key)return;
    this.held.delete(event.pointerId);
    if(!Array.from(this.held.values()).some(k=>k.code===key.code&&k.el===key.el))this.key(key.el,key.code,false);
  }
  activate(event:MouseEvent,code:string){
    if(event.detail!==0)return;
    const el=this.canvas();
    activateGame(el);
    this.key(el,code,true);this.key(el,code,false);
  }
}
