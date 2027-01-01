import {motionAdvice} from '../api/motion-advice';
import {conversationBody} from './conversation';
import {Answer} from './answer';
import {StudioLibrary} from './studio-library';
import {Component,inject,input,output,signal,computed,ViewChild,ElementRef} from '@angular/core';
import {Perform} from './perform';
import {AddSound} from './add-sound';
import type {Asset} from './findings';
import type {Sound} from './audio-tools';
import type {Viewer} from './art-tools';

const drafts=new Map<string,string>();
type Turn={question:string;reply:string};
const prompts={
  'Optimize':'What matters most here — frame time, memory or download size? Tell me the target device and how often this appears.',
  'Add animation':'What should move, and how long should the motion last? You can record or import reference video. For guided tracking, start with a rig.',
  'Add rigging':'Which parts should flex or pivot? A short video can help us plan bones and joints. New skeletons and skin weights require manual rigging.',
  'Add sound':'What action should trigger the sound? Record a take, import a clip or describe the effect and its timing.',
  'Discuss':'What would you like to know about this asset?'
};
export type Topic=keyof typeof prompts;

@Component({selector:'gam-guide',imports:[Answer,Perform,AddSound],templateUrl:'./guide.html',styleUrl:'./guide.css'})
export class Guide{
  context=input('');
  reportedClips=input(0);
  embedded=input(false);
  evidence=input('');
  private poll?:ReturnType<typeof setTimeout>;
  project=input.required<string>();asset=input.required<Asset>();topic=input.required<Topic>();
  viewer=input<Viewer|null>(null);draft=output<string>();dismiss=output<void>();
  @ViewChild('sheet',{static:true}) sheet!:ElementRef<HTMLDialogElement>;
  @ViewChild('message',{static:true}) message!:ElementRef<HTMLTextAreaElement>;
  focusComposer(){this.message.nativeElement.focus({preventScroll:true});}
  static hasDraft(active?:Guide){
    const text=active?.text().trim();
    return !!(text&&text!==active?.evidence().slice(0,1000).trim())||
      [...drafts].some(([key,d])=>key!==active?.draftKey()&&!!d.trim());
  }
  private draftKey(){return this.base()+'/'+this.topic()+'/'+this.evidence();}
  @ViewChild('log',{static:true}) log!:ElementRef<HTMLElement>;
  provider=signal('openai');
  text=signal('');busy=signal(true);error=signal('');enabled=signal(false);local=signal<Turn[]>([]);
  library=inject(StudioLibrary);
  turns=computed(()=>this.asset().creation?this.library.session(this.asset().id)?.extras.turns??[]:this.local());
  blocked=computed(()=>this.busy()||!!this.asset().creation&&(!this.library.session(this.asset().id)||
    this.library.loading().has(this.asset().id)||this.library.errors().has(this.asset().id)));
  prompt=computed(()=>{
    const a=this.asset();
    if(this.topic()==='Optimize'&&a.facts){
      const advice=motionAdvice(a,this.reportedClips());
      return [advice.title,advice.reason,advice.keep].join(' · ');
    }
    if(this.evidence()&&this.topic()==='Discuss'&&!this.turns().length)
      return 'Review your draft below. Nothing is sent until you choose Send.';
    return prompts[this.topic()];
  });
  base=computed(()=>'/api/copper/library/'+this.project()+'/'+this.asset().id+'/conversation');
  clips=signal<{url:string;name:string}[]>([]);
  private controller=new AbortController();
  ngAfterViewInit(){if(this.embedded())this.sheet.nativeElement.show();else this.sheet.nativeElement.showModal();
    this.text.set(drafts.get(this.draftKey())??this.evidence().slice(0,1000));
    void this.load();}
  async load(){
    let pending=false;
    try{
      const r=await fetch(this.base()+'/'+encodeURIComponent(this.topic()),{signal:this.controller.signal});
      if(!r.ok)throw Error();
      const state=await r.json();this.local.set(state.turns);this.enabled.set(state.configured);this.provider.set(state.provider);
      pending=!!state.pending;
      if(pending&&!this.controller.signal.aborted)this.poll=setTimeout(()=>void this.load(),2400);
      if(!state.configured)this.error.set(state.provider==='codex'?'Codex worker offline. No API fallback.':'Set up Copper’s API key to send a message.');
    }catch{this.error.set('Conversation unavailable. Reopen the asset.');}
    finally{this.busy.set(pending);this.bottom();}
  }
  bottom(){requestAnimationFrame(()=>{const el=this.log.nativeElement;el.scrollTop=el.scrollHeight;});}
  append(note:string){this.text.set((this.text()+'\n'+note).trim().slice(0,1200));}
  takes(items:Sound[]){
    for(const s of items)if(s.file){
      this.clips.update(c=>[...c,{name:s.title,url:URL.createObjectURL(s.file!)}]);
      this.append('Local sound reference · '+s.duration?.toFixed(2)+' seconds · '+s.category);
    }
  }
  async send(){
    const question=this.text().trim(),a=this.asset();
    if(this.blocked()||!this.enabled()||!question)return;
    this.busy.set(true);this.error.set('');
    const verify=a.creation?this.library.check(a.id):undefined;
    const body=conversationBody(question,this.topic(),String(a.version??a.mtime),a.creation?this.turns():undefined,this.context()||undefined);
    const key=this.draftKey();drafts.delete(key);
    try{
      const r=await fetch(this.base(),{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},
        body,signal:AbortSignal.timeout(240000)});
      const result=await r.json();
      if(!r.ok)throw Error(result.message||'Message failed.');
      if(a.creation){
        verify?.();
        await this.library.append(a.id,{question,reply:result.reply,topic:this.topic()});
      }else this.local.update(t=>[...t,{question,reply:result.reply}]);
      this.text.set('');this.bottom();
    }catch(e){this.error.set(e instanceof Error?e.message:'Message failed.');}
    finally{this.busy.set(false);}
  }
  brief(){
    const last=this.turns().at(-1);
    this.draft.emit([this.topic()+' · '+this.asset().name,this.text(),last?.question,last?.reply].filter(Boolean).join('\n').slice(0,1600));
  }
  ngOnDestroy(){
    if(this.text()&&this.text()!==this.evidence())drafts.set(this.draftKey(),this.text());else drafts.delete(this.draftKey());
    clearTimeout(this.poll);this.controller.abort();for(const c of this.clips())URL.revokeObjectURL(c.url);}
}
