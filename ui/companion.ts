import {Component,computed,DestroyRef,effect,ElementRef,HostListener,inject,input,output,signal,ViewChild} from '@angular/core';
import {Desktop,Preferences} from './desktop';
import type {Asset,Finding} from './findings';
import {Icon} from './icon';

export type Question={project:string;asset?:string;text:string;done:(error?:string)=>void};

@Component({selector:'pd-companion',imports:[Icon],templateUrl:'./companion.html',styleUrl:'./companion.css'})
export class Companion{
  project=input.required<string>();
  titleText=input.required<string>();
  asset=input<Asset>();
  models=input.required<number>();
  checks=input.required<Finding[]>();
  area=input.required<string>();
  prepare=output<Question>();
  @ViewChild('panel') panel!:ElementRef<HTMLDialogElement>;
  @ViewChild('question') question!:ElementRef<HTMLTextAreaElement>;
  prefs=inject(Preferences);
  private desktop=inject(Desktop);
  private api=this.desktop.api!;
  readonly canPasteImage=!!this.api.readPaste;
  reading=signal(false);
  private pasteId=0;
  readonly shortcut=this.desktop.appleKeys?'⌥⌘K':'Ctrl+Alt+K';
  private media=matchMedia('(prefers-reduced-motion: reduce)');
  reduced=signal(this.media.matches);
  still=signal('');
  idle=signal('');
  animated=computed(()=>!this.reduced()&&!this.prefs.still());
  shown=signal(false);
  hovering=signal(false);
  ready=signal(false);
  floating=signal(false);
  shortcutActive=signal(false);
  pending=signal(false);
  notice=signal('');
  text=signal('');
  byAsset=signal(false);
  target=computed(()=>this.byAsset()?this.asset():undefined);
  finding=computed(()=>this.checks().find(f=>!f.ack&&(!this.target()||this.target()?.id===f.a.id)));
  summary=computed(()=>{
    const a=this.target(),f=a?.facts;
    const count=(n:number,unit:string)=>n.toLocaleString()+' '+unit+(n===1?'':'s');
    if(f)return [count(f.triangles,'triangle'),count(f.bones,'joint'),count(f.clips.length,'clip')].join(' · ');
    if(a)return a.kind+' · '+count(a.uses.length,'reference');
    return [this.area(),count(this.models(),'model'),count(this.checks().filter(f=>!f.ack).length,'open check')].join(' · ');
  });
  constructor(){
    const destroy=inject(DestroyRef);
    const change=()=>this.reduced.set(this.media.matches);
    this.media.addEventListener('change',change);
    const off=this.api.companionEvent?.(event=>{
      if(event==='ask')this.open();
      if(event==='ready')this.ready.set(true);
      if(event==='docked'){this.floating.set(false);this.shortcutActive.set(false);}
    });
    destroy.onDestroy(()=>{
      this.media.removeEventListener('change',change);
      off?.();void this.api.companion!('dock');
    });
    void this.art('still');
    effect(()=>{void this.api.companion!(this.animated()?'resume':'pause');});
    effect(()=>{
      if(this.animated()&&(this.shown()||this.hovering())&&!this.idle())void this.art('idle');
    });
    effect(()=>{
      this.project();
      this.panel?.nativeElement.close();
      this.text.set('');
    });
  }
  private async art(pose:'still'|'idle'){
    const result=await this.api.companion!(pose);
    if(typeof result.value==='string')this[pose].set(result.value);
  }
  @HostListener('document:keydown',['$event'])
  shortcutKey(event:KeyboardEvent){
    if(!event.altKey||!(this.desktop.appleKeys?event.metaKey:event.ctrlKey)||event.shiftKey||event.code!=='KeyK'||event.repeat)return;
    event.preventDefault();this.open();
  }
  open(){
    const panel=this.panel.nativeElement;
    if(!panel.open){
      if(document.querySelector('dialog:modal'))return;
      this.byAsset.set(!!this.asset());
      this.ready.set(false);this.notice.set('');this.shown.set(true);
      panel.showModal();
    }
    this.question.nativeElement.focus();
  }
  closed(){
    this.pasteId++;this.reading.set(false);
    this.shown.set(false);this.text.set('');this.notice.set('');
  }
  async paste(event:ClipboardEvent){
    const image=event.clipboardData?.files[0];
    if(!image)return;
    event.preventDefault();
    if(this.reading())return;
    if(!this.api.readPaste||image.type!=='image/png'||image.size>6*1024*1024){
      this.notice.set(this.canPasteImage?'Paste a smaller PNG (up to 6 MB) or copy the error text.':'Paste the error text instead.');
      return;
    }
    const id=++this.pasteId;
    this.reading.set(true);this.notice.set('');
    try{
      const bytes=new Uint8Array(await image.arrayBuffer());
      if(id!==this.pasteId)return;
      const {value}=await this.api.readPaste(bytes);
      if(id!==this.pasteId)return;
      if(!value?.trim())throw Error();
      const text=[this.text(),value].filter(Boolean).join('\n');
      this.text.set(text.slice(0,900));
      this.notice.set(text.length>900?'Only the first 900 characters fit. Check the text before sharing.':'Read on this Mac. Check the text and remove private details.');
    }catch{
      if(id===this.pasteId)this.notice.set('Couldn’t read that image. Try a closer crop or paste the error text.');
    }finally{if(id===this.pasteId)this.reading.set(false);}
  }
  async toggleFloat(){
    if(this.pending())return;
    this.pending.set(true);this.notice.set('');
    const dock=this.floating();
    try{
      const {value,error}=await this.api.companion!(dock?'dock':'float');
      if(error||!value)throw Error();
      this.floating.set(!dock);
      this.shortcutActive.set(typeof value==='object'&&value.shortcut);
    }catch{this.notice.set('Couldn’t change the floating window. Try again in Studio.');}
    finally{this.pending.set(false);}
  }
  suggest(kind:'learn'|'technical'|'check'){
    const f=this.finding();
    if(kind==='check'&&f)this.text.set(('Help me understand this check for '+f.a.name+'. '+f.title+' — '+f.evidence.trim().replace(/[.!?]?$/,'.')+' What should I verify first?').slice(0,900));
    if(kind==='learn')this.text.set('I’m new to Godot. What’s one small change I could try with this '+(this.target()?'asset':'project')+'? Walk me through it.');
    if(kind==='technical')this.text.set('What would you measure first in Godot for this '+(this.target()?'asset':'project')+'? Explain the tradeoffs and how to verify the result.');
    this.question.nativeElement.focus();
  }
  handoff(){
    const text=this.text().trim();
    // Keep pasted commands in the question path, even if the text starts with an edit verb.
    this.prepare.emit({project:this.project(),asset:this.target()?.id,text:!text?'':'Question for Copper\n'+text,
      done:error=>{
        if(error){this.notice.set(error);return;}
        this.panel.nativeElement.close();
      }});
  }
}
