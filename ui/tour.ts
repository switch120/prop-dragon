import {Component, ElementRef, HostListener, signal, viewChild} from '@angular/core';

const stops=[
  ['New project','Start with a playable game','Browse starter games, start a game from scratch or connect your Godot folder. Use Save game to keep your changes.'],
  ['Community','Play a starter game','Open Community, then Games. Choose a title and select Play. Playing and customizing a private copy are free. Saving a new cloud game uses one project slot.'],
  ['Copper Cloud','Make a prop together','Describe an object you need, like a brass lantern for a foggy dock. Check the credit cost before you make it.'],
  ['Concept art','Try out a look','Describe the mood or sketch an idea. Use a concept as a reference before building the model.'],
  ['Models','Inspect your assets','Choose a model to see it up close. Rotate the view and check the details before bringing it into your game.'],
  ['My Creations','Find your work','Come back here to review the things you made with Copper and download the ones you want to keep.'],
  ['Usage','Keep track of credits','Check your Agent and Render balances here. This tour uses no credits.'],
  ['Account menu','Find your way back','Choose Account → App settings → General → Replay tour to start again for free.']
] as const;

@Component({selector:'pd-tour',template:`
  <dialog #modal aria-labelledby="tour-title" (keydown)="onKey($event)" (pointerdown)="keyboard=false" (close)="onClose()">
    <div class="ring" #ring></div>
    <section #card>
      <header><i class="copper-avatar" aria-hidden="true"></i><b>Copper</b>
        <span>{{index()+1}} / {{steps().length}}</span></header>
      <div aria-live="polite" aria-atomic="true">
        <h2 id="tour-title">{{steps()[index()]?.[1]}}</h2>
        <p>{{steps()[index()]?.[2]}}</p>
      </div>
      <footer>
        <button (click)="modal.close()">Skip tour</button>
        <button [disabled]="!index()" (click)="move(-1)">Back</button>
        <button class="go" autofocus (click)="move(1)">{{index()+1===steps().length?'Finish':'Next →'}}</button>
      </footer>
    </section>
  </dialog>`,styles:`
  dialog{inset:0;margin:0;max-width:none;max-height:none;width:100dvw;height:100dvh;background:transparent;border:0;box-shadow:none;padding:0;overflow:hidden}
  dialog::backdrop{background:transparent;backdrop-filter:none}
  .ring{position:absolute;pointer-events:none;border:2px dashed #ffb57c;border-radius:12px;box-shadow:0 0 0 200vmax #070b10ba,0 0 18px #ffad6444}
  button:focus{outline:3px solid #96f4dd;outline-offset:3px;border-radius:9px}
  section{position:absolute;margin:0;box-sizing:border-box;width:min(340px,100vw - 32px);background:#21262d;color:#faf6ed;border:1px solid #92684a;border-radius:18px;padding:20px;box-shadow:0 16px 60px #0007}
  section:before{content:'';position:absolute;border:11px solid transparent}
  .right:before{right:100%;top:var(--tip);border-right-color:#ffb57c}
  .down:before,.up:before{left:var(--tip)}
  .down:before{bottom:100%;border-bottom-color:#ffb57c}
  .up:before{top:100%;border-top-color:#ffb57c}
  header,footer{background:transparent;border:0;padding:0;display:flex;align-items:center;gap:10px}
  header{color:#ffba86;font-size:15px}
  span{margin-left:auto;color:#bec7ce;font:12px var(--mono)}
  h2{font-size:21px;line-height:1.2;margin:14px 0 8px}
  p{font-size:14px;line-height:1.55;color:#d1d6da;margin:0 0 18px}
  button{padding:9px 6px;font-size:14px}
  button:first-child{margin-right:auto}
  button:disabled{opacity:.4}
  .go{padding:10px 16px;background:#ffb07a;color:#26180f;border-radius:9px;font-weight:650}
  @media(max-height:490px){
    section{padding:12px 16px;max-height:calc(100dvh - 28px);overflow:auto}
    h2{margin:7px 0 4px;font-size:18px}
    p{margin-bottom:8px;line-height:1.4}
  }
  `})
export class Tour {
  modal=viewChild.required<ElementRef<HTMLDialogElement>>('modal');
  ring=viewChild.required<ElementRef<HTMLElement>>('ring');
  card=viewChild.required<ElementRef<HTMLElement>>('card');
  steps=signal<ReadonlyArray<typeof stops[number]>>([]);
  index=signal(0);
  showReplay=signal(false);
  keyboard=false;
  private frame=0;
  private target(label:string){
    return document.querySelector<HTMLElement>('.workspace button[aria-label="'+label+'"]');
  }
  dismissReminder(){
    this.showReplay.set(false);
    document.querySelector<HTMLElement>('.workspace .skip-usage, .workspace .destination')?.focus();
  }
  start(){
    this.showReplay.set(false);
    this.keyboard=false;
    this.steps.set(stops.filter(([label])=>this.target(label)?.getClientRects().length));
    if(!this.steps().length)return;
    this.index.set(0);
    this.modal().nativeElement.returnValue='';
    this.modal().nativeElement.showModal();
    this.position();
  }
  reset(){cancelAnimationFrame(this.frame);}
  onClose(){
    this.reset();
    this.showReplay.set(this.modal().nativeElement.returnValue!=='finished');
    // The welcome and replay buttons disappeared when the tour opened.
    if(this.keyboard&&!document.querySelector('dialog:modal')){
      const next=this.modal().nativeElement.returnValue==='finished'?this.target('New project'):null;
      (next??document.querySelector<HTMLElement>('.workspace .skip-usage, .workspace .destination'))?.focus();
    }
  }
  onKey(event:KeyboardEvent){
    this.keyboard=true;
    event.stopPropagation();
    if(event.key!=='Tab'||event.metaKey||event.ctrlKey||event.altKey)return;
    const controls=this.card().nativeElement.querySelectorAll<HTMLButtonElement>('button:enabled');
    const first=controls[0],last=controls[controls.length-1];
    if(event.target===(event.shiftKey?first:last)){
      event.preventDefault();
      (event.shiftKey?last:first).focus();
    }
  }
  move(delta:number){
    if(this.index()+delta>=this.steps().length)return this.modal().nativeElement.close('finished');
    this.index.update(n=>Math.max(0,n+delta));
    this.position();
  }
  @HostListener('window:resize')
  position(){
    if(!this.modal().nativeElement.open)return;
    this.reset();
    const node=this.target(this.steps()[this.index()][0]);
    node?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    this.frame=requestAnimationFrame(()=>{
      const card=this.card().nativeElement,ring=this.ring().nativeElement;
      const r=node?.getBoundingClientRect();
      const w=card.offsetWidth,h=card.offsetHeight;
      const clamp=(n:number,max:number)=>Math.max(14,Math.min(n,max-14));
      if(!r||!r.width||r.bottom<0||r.top>innerHeight){
        ring.style.cssText='inset:0;background:#070b10ba';
        card.className='';card.style.cssText='inset:0;margin:auto;height:fit-content';
        return;
      }
      ring.style.cssText='left:'+(r.left-4)+'px;top:'+(r.top-4)+'px;width:'+(r.width+8)+'px;height:'+(r.height+8)+'px';
      const x=r.left+r.width/2,y=r.top+r.height/2;
      const right=r.right+w+42<innerWidth&&r.left<120;
      const below=y<innerHeight/2;
      const left=right?r.right+24:clamp(x-w/2,innerWidth-w);
      const top=clamp(right?y-h/2:below?r.bottom+24:r.top-h-24,innerHeight-h);
      card.className=right?'right':below?'down':'up';
      card.style.cssText='left:'+left+'px;top:'+top+'px;--tip:'+
        (clamp(right?y-top:x-left,right?h:w)-11)+'px';
    });
  }
}
