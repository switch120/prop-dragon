import {brief,catalog,modes,type Recipe} from './foundation';
import {StudioLibrary} from './studio-library';
import {Component,inject,computed,input,OnDestroy,output,signal,ElementRef} from '@angular/core';
import {account,memberRequest,starter} from './pilot';
import {Desktop} from './desktop';
import type {ModelInfo} from './model-preview';

type Session={prompt(text:string):Promise<string>;destroy():void};
type DeviceAI={availability():Promise<string>;create():Promise<Session>};

// The standalone preview uses only the local path. Cloud sends the visible summary on explicit submission.
@Component({selector:'pd-browser-copper',template:`
  @if(member();as m){
    <div class="local-note"><strong class="copper-by">Copper · Prop Dragon AI</strong>
      <button [disabled]="busy()" (click)="personal.set(!personal());notice.set('')">{{personal()?'Use Prop Dragon AI':'Use my AI'}}</button>
    </div>
    @if(!personal()){
      <p>OpenAI receives your question, this summary and recent replies in this conversation. No asset files are sent.</p>
      <small>{{summary()}}</small>
      <textarea aria-label="Ask Copper" rows="3" maxlength="1000" placeholder="What would you like to change?"
        [value]="question()" (input)="question.set($any($event.target).value)"></textarea>
      <div class="local-note">
        <select aria-label="Copper model" [disabled]="busy()" (change)="deep.set($any($event.target).value==='deep')">
          <option value="sol" [selected]="!deep()">Sol · 2 Agent</option><option value="deep" [selected]="deep()">Astra · 4 Agent</option>
        </select>
        <button class="web-action primary" [disabled]="blocked()||question().trim().length<3||m.usage.agent.remaining+m.usage.bonus.remaining<(deep()?4:2)" (click)="cloud()">{{busy()?'Thinking…':'Ask Copper'}}</button>
      </div>
      <small>{{m.usage.agent.remaining+m.usage.bonus.remaining}} Agent remaining</small>
    }
  }
  @if(!member()||personal()){
  <div class="local-note"><strong>Use your own AI</strong>
    @if(browser()){<button (click)="install.emit()">Connect Codex on Desktop ↗</button>}
    @else{<small>Open a local project folder for Codex.</small>}</div>
  <p>0 Prop Dragon credits. Your provider’s rates may apply. {{ready()?'Ask the model on this device or copy a prompt for another AI.':'Copy a prompt for your AI. No on-device model is ready here.'}}
     Includes your question, the summary and recent replies.</p>
  <small>{{summary()}}</small>
  <textarea aria-label="Ask Copper" placeholder="What would you like to change?" rows="2" maxlength="3000"
    [value]="question()" (input)="question.set($any($event.target).value);notice.set('')"></textarea>
  <div class="local-note">
    <button class="web-action" [disabled]="!question().trim()" (click)="copy()">Copy for my AI</button>
    @if(ready()){<button class="web-action primary" [disabled]="!question().trim()||busy()" (click)="ask()">{{busy()?'Thinking…':'Ask on device'}}</button>}
  </div>
  }
  <p role="status">{{notice()}}</p>
  @if(manual()){<textarea readonly aria-label="Prompt to copy" (focus)="$any($event.target).select()" [value]="prompt()"></textarea>}
  @if(linked()){
    @if(turns().length){<small>This model conversation syncs privately to My Creations.</small>}
    @for(turn of turns();track $index){
      <p><strong>You · {{turn.topic||'Discuss'}}</strong></p><p>{{turn.question}}</p>
      <div class="local-reply"><strong class="copper-by">Copper</strong><span>{{turn.reply}}</span></div>
    }
  }
  @if(answer()){<div class="local-reply"><strong class="copper-by">Copper</strong><span>{{answer()}}</span></div>}
`})
export class BrowserCopper implements OnDestroy {
  private host=inject<ElementRef<HTMLElement>>(ElementRef);
  focusComposer(){this.host.nativeElement.querySelector<HTMLTextAreaElement>('textarea:not([readonly])')?.focus({preventScroll:true});}
  linked=input('');
  library=inject(StudioLibrary);
  turns=computed(()=>this.library.session(this.linked())?.extras.turns??[]);
  blocked=computed(()=>this.busy()||!!this.linked()&&(!this.library.session(this.linked())||
    this.library.loading().has(this.linked())||this.library.errors().has(this.linked())));
  private async record(id:string,question:string,reply:string,verify?:()=>void){
    if(id&&reply){
      try{
        verify?.();
        await this.library.append(id,{topic:this.topic(),question,reply});
        if(!this.closed)this.question.set('');
      }catch{if(!this.closed){this.answer.set(reply);this.notice.set('Copy this reply before closing. It could not be saved.');}}
    }else if(!this.closed)this.answer.set(reply);
  }
  cloudProject=input('');
  desktop=inject(Desktop);
  member=computed(()=>{
    const usage=this.desktop.usage();
    return account()||(this.cloudProject()&&this.desktop.member()&&usage?{usage}:null);
  });
  personal=signal(false);
  deep=signal(false);
  async cloud(){
    if(this.blocked()||!this.member()||this.personal())return;
    const id=this.linked(),question=this.question().trim(),verify=id?this.library.check(id):undefined;
    this.busy.set(true);this.answer.set('');this.notice.set('');
    try{
      const request={id:crypto.randomUUID(),kind:this.deep()?'deep':'custom',prompt:this.prompt()};
      const result=account()?await starter({op:'chat',...request}):
        await memberRequest({op:'projectChat',key:this.cloudProject(),provider:'propdragon-v1',...request});
      if(!account())void this.desktop.syncUsage(true);
      await this.record(id,question,result.answer||'',verify);
    }catch(error){if(!this.closed)this.notice.set(error instanceof Error?error.message:'Check your balance and try again.');}
    finally{this.busy.set(false);}
  }
  browser=input.required<boolean>();
  info=input<ModelInfo>();count=input.required<number>();topic=input.required<string>();
  install=output<void>();
  question=signal('');notice=signal('');answer=signal('');busy=signal(false);manual=signal(false);
  initialQuestion=input('');
  ngOnInit(){this.question.set(this.initialQuestion());}
  ready=signal(false);
  foundation=input<Recipe>();
  context=input('');
  summary=computed(()=>{
    const m=this.info();
    const r=this.foundation();
    const context=r?'Godot foundation · '+modes[r.mode][0]+' · '+brief(r)+' · '+catalog(r).map(a=>a.role+' '+a.model+' ('+a.fit+')').join(', ')+' · ':'';
    return (this.context()?this.context()+' · ':'')+context+this.topic()+' · '+(m?m.triangles+' triangles, '+m.bones+' bones, '+m.clips.length+' clips':this.count()+' models');
  });
  prompt=computed(()=>{
    const prompt=this.question().trim(),intro='Help me with a game asset. ';
    const remaining=5000-new TextEncoder().encode(intro+'\n'+prompt).length;
    const contextBytes=new TextEncoder().encode(this.summary());
    const summary=contextBytes.length>remaining?new TextDecoder().decode(contextBytes.subarray(0,Math.max(0,remaining-3))):this.summary();
    const question=intro+summary+'\n'+prompt;
    let context='';
    for(const t of this.turns().slice(-4).reverse()){
      const next='Previous question: '+t.question.slice(0,300)+'\nCopper: '+t.reply.slice(0,600)+'\n'+context;
      if(new TextEncoder().encode(next+question).length>5000)break;
      context=next;
    }
    return context+question;
  });
  private ai=(window as Window & {LanguageModel?:DeviceAI}).LanguageModel;
  private session?:Session;
  private closed=false;
  constructor(){if(!account())void this.desktop.syncUsage();void this.available().then(value=>this.ready.set(value));}
  private async available(){
    try{return await this.ai?.availability()==='available';}catch{return false;}
  }
  async copy(){
    try{await navigator.clipboard.writeText(this.prompt());this.manual.set(false);this.notice.set('Prompt copied. Paste it into your AI.');}
    catch{this.manual.set(true);this.notice.set('Select and copy the prompt below.');}
  }
  async ask(){
    if(this.blocked()||!this.question().trim())return;
    const prompt=this.prompt();
    const id=this.linked(),question=this.question().trim(),verify=id?this.library.check(id):undefined;
    this.busy.set(true);this.answer.set('');this.notice.set('');
    try{
      if(!this.ai||!await this.available()||this.closed)throw Error();
      this.session=await this.ai.create();
      await this.record(id,question,await this.session.prompt(prompt),verify);
    }catch{this.notice.set('On-device AI unavailable. Copy your prompt to use it elsewhere.');}
    finally{this.release();this.busy.set(false);}
  }
  private release(){this.session?.destroy();this.session=undefined;}
  ngOnDestroy(){this.closed=true;this.release();}
}
