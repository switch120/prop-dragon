import type {FeedbackPanel} from './feedback-panel';
import {formatName} from '../api/wav';
import {browserScope} from './pilot';
import {Component,computed,effect,ElementRef,inject,input,linkedSignal,output,signal,untracked,viewChild,OnDestroy} from '@angular/core';
import {Desktop} from './desktop';
import {AddSound} from './add-sound';
import {ListPlayer} from './list-player';
import {MiniWave} from './wave';
import {Icon} from './icon';
import {DecimalPipe} from '@angular/common';
import {fit,similarity,analyze} from './dsp';
import {type Sound,type Decoded,projectSound,decode,rate,score,evidence,peaks} from './audio-tools';
import {type Preset,presets} from './takes';
import {StudioLibrary} from './studio-library';
import {type Asset} from './findings';
import {linkExists,projectTakes,soundLink} from './model-sounds.data';

interface Recording {
  id:number;title:string;seconds:number;creator:string;url:string;license:string;indexed:string;
  openverseId:string;preview?:string;query?:string;
}
type Hits = {results:Recording[];more:boolean;remaining:number|null;authenticated:boolean};
type Layer = {sound:Sound; audio:Decoded};
type Saved = {picks:Recording[];disliked:number[];queries:string[]};
const blank=():Saved=>({picks:[],disliked:[],queries:[]});

@Component({selector:'sound-studio',host:{'[class.folded]':'folded()'},imports:[DecimalPipe,Icon,MiniWave,AddSound],templateUrl:'./studio.html',styleUrl:'./studio.css'})
export class Studio implements OnDestroy {
  project=input.required<string>();
  queue=input.required<FeedbackPanel>();
  formatName=formatName;
  needsFit=signal(false);
  cueAsset=computed(()=>this.items().find(a=>a.id===this.target()?.cue?.id));
  private pairs=new Map<string,{sound:Sound;matched:boolean;pitch:number}>();
  private previous='';
  private previousPass=-1;
  retained=computed(()=>{
    const a=this.cueAsset();
    if(!a)return;
    return this.queue().queued().find(r=>r.asset===a.id&&!this.queue().status(r)&&r.capture.candidate)?.capture.candidate;
  });
  private async reconnect(){
    const b=this.retained(),target=this.target();
    if(!b||!target||this.audition()||this.pending())return;
    const sound=[...this.personal(),...this.takes(),...this.starters(),...this.sounds()].find(s=>
      s.title===b.title&&(s.savedHash===b.sha256||s.sha256===b.sha256||s.file?.name===b.title||s.cue));
    if(!sound)return;
    const audio=await this.audio(sound).catch(()=>null);
    if(!audio||audio.digest!==b.sha256||target.key!==this.target()?.key||this.retained()!==b||
       this.audition()||this.pending()||this.session.signal.aborted)return;
    this.audition.set({sound,audio});this.matched.set(b.matched);this.semitones.set(b.pitch);
  }
  focusCue(id:string){
    this.needsFit.set(false);this.rights.set('All cues');this.cueText.set('');
    this.cueId.set(id);
  }
  filterCues(value:string){
    this.cueText.set(value);
    const list=this.cues();
    if(value.trim()&&list.length===1)this.cueId.set(list[0].cue!.id);
  }
  recordFeedback(){
    const a=this.cueAsset(),b=this.audition(),bed=this.backing();
    if(!a||this.original()?.sound.key!==this.target()?.key)return;
    this.stop();
    this.queue().open(a,{sourceHash:this.original()?.audio.digest,modelPath:this.model()?.path,
      trigger:this.context(),backing:bed?.sound.cue?.path,gain:bed?this.mix():undefined,
      candidate:b?{title:b.sound.title,sha256:b.audio.digest,format:b.audio.format,
        matched:this.matched(),pitch:this.semitones()}:undefined});
  }
  formatWarning=computed(()=>{
    const a=this.original()?.audio.format,b=this.audition()?.audio.format;
    return !!a&&!!this.audition()&&(!b||a.rate!==b.rate||a.bits!==b.bits||a.channels!==b.channels||a.pcm!==b.pcm);
  });
  items=input.required<Asset[]>();
  initial=input('');
  modelId=input('');
  start=input('');
  showModel=output<Asset>();
  library=inject(StudioLibrary);
  takes=computed(()=>projectTakes(this.library.items()));
  models=computed(()=>this.items().filter(a=>a.kind==='model'));
  targetId=linkedSignal(()=>this.modelId());
  model=computed(()=>this.models().find(a=>a.id===this.targetId()));
  context=signal('');
  saving=signal(false);
  outcome=signal('');
  localSave=signal(false);
  active=computed(()=>this.audition()?.sound??this.target());
  editor=viewChild(AddSound);
  removing=signal('');
  references=computed(()=>{
    const id=this.active()?.savedId;
    return id?this.library.items().filter(i=>i.kind==='sound'&&i.modelId&&i.meta?.['soundId']===id):[];
  });
  canSave=computed(()=>{const s=this.active();return !!s&&!s.cue&&!s.savedId;});
  duplicate=computed(()=>{
    const s=this.active();
    return !!s&&!!this.model()&&linkExists(this.library.items(),this.targetId(),s,this.context());
  });
  sounds=computed(()=>this.items().filter(x=>x.kind==='sound').map(c=>projectSound(this.project(),c)));
  cueId=signal('');
  target=computed(()=>this.sounds().find(c=>c.cue?.id===(this.cueId()||this.initial()))??this.sounds()[0]);
  folded=signal(false);
  cueText=signal('');
  rights=signal('All cues');
  checks(s:Sound){
    if(s.key.startsWith('workshop:'))return 'Original synthesis';
    if(!s.cue?.credit)return 'No record';
    if(s.cue.credit.warning)return 'Review rights';
    if(this.original()?.sound.key===s.key && s.cue.credit.expected &&
       this.original()?.audio.digest!==s.cue.credit.expected)return 'Review rights';
    return 'Recorded claims';
  }
  counts=computed(()=>{
    const counts:Record<string,number>={'All cues':this.sounds().length};
    for(const s of this.sounds()){const tag=this.checks(s);counts[tag]=(counts[tag]??0)+1;}
    return Object.entries(counts);
  });
  cues=computed(()=>this.sounds().filter(s=>{
    if(this.needsFit()&&!s.cue?.review?.reason&&!(s.cue?.runtime?.length&&!s.cue.uses.length))return false;
    if(this.rights()!=='All cues' && this.checks(s)!==this.rights())return false;
    const q=this.cueText().trim().toLowerCase();
    return !q||[s.title,...s.tags].some(text=>text.toLowerCase().includes(q));
  }));
  starters=signal<Sound[]>([]);
  recipes=computed(()=>{
    if(this.starters().length||!['Starter','Library'].includes(this.source()))return [];
    const q=this.search().trim().toLowerCase();
    return presets.filter(p=>p.toLowerCase().includes(q));
  });
  personal=signal<Sound[]>([]);
  source=signal('Library');
  desktop=inject(Desktop);
  sources=['Library','Starter','Project','Local',...this.desktop.browser?[]:['Openverse']];
  group=signal('');
  search=signal('');
  matches=signal(new Map<string,number>());
  progress=signal('');
  message=signal('');
  libraryError=signal('');
  remoteError=signal('');
  audition=signal<Layer|null>(null);
  original=signal<Layer|null>(null);
  backing=signal<Layer|null>(null);
  backingId=signal('');
  pending=signal('');
  semitones=signal(0);
  matched=signal(false);
  mix=signal(-16);
  playing=signal('');
  network=signal(false);
  remoteTerm=signal('');
  found=signal<Hits|null>(null);
  submitted=signal('');
  page=signal(0);
  saved=signal<Saved>(blank());
  showSaved=signal(false);
  showHidden=signal(false);
  evidence=evidence;
  categories=computed(()=>[...new Set(this.starters().map(s=>s.category))]);
  list=computed(()=>{
    const tab=this.source(), group=this.group();
    const entries=tab==='Starter'?this.starters():tab==='Project'?[...this.takes(),...this.sounds()]:tab==='Local'?this.personal():
      [...this.takes(),...this.starters(),...this.personal(),...this.sounds()];
    const q=this.search().trim();
    return entries.filter(s=>(tab==='Project'||s.key!==this.target()?.key)&&(!group||s.category===group))
      .map(s=>({s,rank:score(s,q),match:this.matches().get(s.key)}))
      .filter(item=>!q||item.rank>0)
      .sort((a,b)=>((b.match??-1)-(a.match??-1))||b.rank-a.rank);
  });
  displayHits=computed(()=>(this.showSaved()?this.saved().picks:this.found()?.results??[])
    .filter(r=>this.showHidden()||!this.saved().disliked.includes(r.id)));
  processed=computed(()=>{
    const candidate=this.audition()?.audio, original=this.original()?.audio;
    if(!candidate)return null;
    if(!this.matched()||!original)return candidate;
    const pcm=fit(candidate.pcm,rate,{duration:original.meta.duration,rmsDb:original.meta.rmsDb,pitch:this.semitones()});
    return {pcm,peaks:peaks(pcm),meta:analyze(pcm,rate),digest:candidate.digest};
  });
  private listPlayer=inject(ListPlayer);
  private host=inject<ElementRef<HTMLElement>>(ElementRef);
  private session=new AbortController();
  private selected?:AbortController;
  private matching?:AbortController;
  private soundEngine?:AudioContext;
  private node?:AudioBufferSourceNode;
  private attempt=0;
  private backingAttempt=0;
  private saveKey='';
  private cache=new Map<string,Decoded>();
  private cacheBytes=0;
  private folderId=0;
  private opened='';
  constructor(){
    if(!this.desktop.browser)void this.load();
    effect(()=>{
      this.retained();this.personal();this.takes();this.starters();this.original();
      untracked(()=>{if(this.original()?.sound.key===this.target()?.key)void this.reconnect();});
    });
    effect(()=>{
      const target=this.target(),pass=this.queue().review().pass;
      const key=browserScope()+'sound-review:'+this.project()+':'+(target?.key??'none');
      untracked(()=>{
        if(this.previousPass!==pass){
          this.previousPass=pass;this.pairs.clear();this.previous='';this.saveKey='';
        }
        if(this.saveKey===key){
          if(target && this.original())this.original.update(a=>a&&{...a,sound:target});
          return;
        }
        this.saveKey=key;
        this.resetCue(target);
      });
    });
    effect(()=>{
      const cues=this.sounds();
      untracked(()=>{
        const has=(s:Sound)=>!s.cue||cues.some(c=>c.key===s.key);
        const pick=this.audition(),bed=this.backing();
        if(pick&&!has(pick.sound)){this.stop();this.audition.set(null);}
        else if(pick?.sound.cue)this.audition.set({...pick,sound:cues.find(s=>s.key===pick.sound.key)!});
        if(bed?.sound.cue&&has(bed.sound))this.backing.set({...bed,sound:cues.find(s=>s.key===bed.sound.key)!});
        if(bed&&!has(bed.sound))void this.setBacking('');
      });
    });
    effect(()=>{
      const id=this.start(),s=this.takes().find(t=>t.savedId===id);
      if(!id){this.opened='';return;}
      if(id==='record'&&this.opened!==id){
        const editor=this.editor();
        if(editor){this.opened=id;untracked(()=>this.create(editor));}
        return;
      }
      if(id==='starters'&&this.opened!==id){
        this.opened=id;untracked(()=>this.selectSource('Starter'));return;
      }
      if(!s||this.opened===id)return;
      this.opened=id;
      untracked(()=>{this.selectSource('Project');void this.pick(s);});
    });
  }
  async load(){
    try {
      const r=await fetch('/api/sounds/starter',{signal:this.session.signal});
      if(!r.ok)throw Error();
      const rows:{id:string;title:string;category:string;tags:string[];duration:number;sha256:string}[]=await r.json();
      this.starters.set(rows.map(s=>({...s,key:'starter:'+s.id,url:'/api/sounds/starter/'+s.id})));
    }catch{this.libraryError.set('Starter audio unavailable. You can still use the offline recipes.');}
  }
  ngOnDestroy(){
    this.listPlayer.transport.clear();this.session.abort();this.selected?.abort();this.matching?.abort();this.stop();
    void this.soundEngine?.close();this.cache.clear();
  }
  stop(){
    this.listPlayer.transport.stop();
    this.node?.stop();this.node=undefined;this.playing.set('');
  }
  private async audio(s:Sound,signal=this.session.signal){
    const cached=this.cache.get(s.key);
    if(cached)return cached;
    const result=await decode(s,signal);
    signal.throwIfAborted();
    if(this.cache.has(s.key))return result;
    while(this.cache.size && (this.cache.size>=40 || this.cacheBytes+result.pcm.byteLength>48*1024*1024)){
      const [old,entry]=this.cache.entries().next().value!;
      this.cacheBytes-=entry.pcm.byteLength;
      this.cache.delete(old);
    }
    this.cache.set(s.key,result);this.cacheBytes+=result.pcm.byteLength;
    return result;
  }
  private async resetCue(s?:Sound){
    const last=this.audition();
    if(this.previous&&last)this.pairs.set(this.previous,{sound:last.sound,matched:this.matched(),pitch:this.semitones()});
    this.previous=s?.key??'';
    const pair=this.pairs.get(this.previous);
    const attempt=++this.attempt;
    this.stop();this.cancelRank();this.selected?.abort();this.backingAttempt++;
    this.original.set(null);this.audition.set(null);this.backing.set(null);this.backingId.set('');
    this.pending.set('');this.message.set('');this.outcome.set('');this.semitones.set(0);this.matched.set(false);
    this.found.set(null);this.remoteError.set('');this.showSaved.set(false);this.showHidden.set(false);
    try{this.saved.set(JSON.parse(localStorage.getItem(this.saveKey)??'null')??blank());}catch{this.saved.set(blank());}
    if(!s)return;
    try{
      const audio=await this.audio(s);
      if(attempt!==this.attempt)return;
      this.original.set({sound:s,audio});
      if(pair&&!this.pending()&&!this.audition()&&(!pair.sound.savedId||this.takes().some(t=>t.key===pair.sound.key))){
        await this.pick(pair.sound);
        if(attempt===this.attempt&&this.audition()?.sound.key===pair.sound.key){
          this.matched.set(pair.matched);this.semitones.set(pair.pitch);
        }
      }
    }catch(e){if(attempt===this.attempt)this.message.set(this.error(e));}
  }
  error(e:unknown){return e instanceof Error?e.message:'Could not decode this sound.';}
  selectSource(tab:string){
    this.stop();this.cancelRank();this.message.set('');this.source.set(tab);this.group.set('');
    if(tab==='Openverse')this.remoteTerm.set(this.search().slice(0,100));
  }
  addFolder(input:HTMLInputElement){
    const batch=++this.folderId;
    const items=Array.from(input.files??[]).filter(f=>/\.(wav|mp3|ogg|m4a|flac)$/i.test(f.name));
    this.personal.set([...this.personal(),...items.map((file,i)=>({
      key:'local:'+batch+':'+i,title:file.name,category:'Local',tags:[file.webkitRelativePath],file
    }))]);
    this.selectSource('Local');this.search.set('');input.value='';
  }
  create(editor:AddSound,preset?:Preset){
    this.stop();
    this.host.nativeElement.querySelectorAll('audio').forEach(player=>player.pause());
    if(preset)editor.openPreset(preset);else editor.open();
  }
  private async store(s:Sound){
    if(s.savedId||s.cue)return s;
    const signal=this.session.signal;
    let file=s.file;
    if(!file){
      if(!s.url?.startsWith('/api/sounds/starter/')||!s.sha256)throw Error('Select a local file or starter sound.');
      const response=await fetch(s.url,{signal});
      if(!response.ok)throw Error('Starter file unavailable.');
      const blob=await response.blob();
      file=new File([blob],s.title+'.wav',{type:blob.type});
    }
    if(file.size>20*1024*1024)throw Error('Choose a file under 20 MiB.');
    const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    const sha256=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    if(s.sha256&&s.sha256!==sha256)throw Error('Starter file changed. Refresh the library.');
    signal.throwIfAborted();
    const source=s.sha256?'Prop Dragon starter':s.origin||'Local import';
    const provenance=s.provenance??(s.sha256?{starter:s.key}:{filename:file.name});
    const prior=this.takes().find(t=>t.savedHash===sha256&&t.title===s.title&&t.origin===source&&
      JSON.stringify(t.provenance)===JSON.stringify(provenance));
    if(prior)return prior;
    const row=await this.library.save({kind:'sound',title:s.title,notes:'',blob:file,filename:file.name,
      meta:{source,sha256,tags:s.category==='Local'?[]:s.tags,duration:s.duration,provenance}});
    signal.throwIfAborted();
    return projectTakes([row])[0];
  }
  async accept(takes:Sound[]){
    if(this.saving()||!takes.length)return;
    this.saving.set(true);this.outcome.set('');this.message.set('');
    let added=0;
    try{
      let first:Sound|undefined;
      for(const take of takes){
        this.session.signal.throwIfAborted();
        const item=await this.store(take);
        this.editor()?.markSaved(take);
        first??=item;added++;
      }
      this.session.signal.throwIfAborted();
      this.search.set('');this.selectSource('Project');
      if(first)await this.pick(first);
      this.localSave.set(true);
      this.outcome.set(added===1?'Saved in this project’s Studio.':added+' takes saved in this project’s Studio.');
    }catch(e){this.message.set((added?added+' saved. ':'')+this.error(e)+' Your drafts are still in New sound.');}
    finally{this.saving.set(false);}
  }
  async assign(){
    const s=this.active(),model=this.model(),context=this.context().trim();
    if(this.saving()||this.duplicate()||!s||(!model&&!this.canSave())||this.pending())return;
    this.saving.set(true);this.outcome.set('');this.message.set('');
    try{
      const item=await this.store(s);
      this.session.signal.throwIfAborted();
      if(model&&!linkExists(this.library.items(),model.id,item,context)){
        await this.library.save(soundLink(model.id,item,context));
      }
      this.session.signal.throwIfAborted();
      if(s!==item){
        this.search.set('');this.selectSource('Project');await this.pick(item);
      }
      this.localSave.set(!model);
      if(model)this.library.soundChoice.set(item.key);
      this.outcome.set(model?item.title+' linked to '+model.name+' in Studio. Game files unchanged. View model to set preview timing.':item.title+' saved to this project.');
    }catch(e){this.message.set(this.error(e));}
    finally{this.saving.set(false);}
  }
  async forget(id:string){
    if(this.saving()||!id||id!==this.active()?.savedId||this.removing()!==id||this.references().length)return;
    this.saving.set(true);this.stop();this.selected?.abort();this.message.set('');
    const key=this.active()!.key;
    try{
      await this.library.remove(id);
      const entry=this.cache.get(key);
      if(entry){this.cacheBytes-=entry.pcm.byteLength;this.cache.delete(key);}
      this.listPlayer.transport.clear();
      for(const [key,pair] of this.pairs)if(pair.sound.savedId===id)this.pairs.delete(key);
      if(this.active()?.savedId===id)this.audition.set(null);
      this.localSave.set(false);
      this.outcome.set('Removed the saved copy from this project on this device.');
    }catch(e){this.message.set(this.error(e));}
    finally{this.saving.set(false);this.removing.set('');}
  }
  cancelRank(){this.matching?.abort();this.matches.set(new Map());this.progress.set('');}
  async rank(){
    this.cancelRank();
    const ref=this.original();
    if(!ref)return;
    const ctrl=this.matching=new AbortController();
    const items=this.list().slice(0,60);
    const results=new Map<string,number>();
    for(const [i,{s}] of items.entries()){
      if(ctrl.signal.aborted)return;
      this.progress.set('Analyzing '+(i+1)+' / '+items.length);
      try{
        const audio=await this.audio(s,ctrl.signal);
        results.set(s.key,similarity(ref.audio.meta,audio.meta));
      }catch{/* Ignore unsupported codecs and very large tracks. */}
    }
    if(!ctrl.signal.aborted){
      this.matches.set(results);this.progress.set('');
      this.message.set('Compared '+results.size+' of '+this.list().length+' results by audio. Up to 60 per search.');
    }
  }
  async pick(s:Sound){
    this.outcome.set('');this.removing.set('');
    this.stop();this.selected?.abort();this.message.set('');
    const ctrl=this.selected=new AbortController();
    this.pending.set(s.key);this.matched.set(false);this.semitones.set(0);this.audition.set(null);
    try{
      const audio=await this.audio(s,ctrl.signal);
      if(!ctrl.signal.aborted&&(!s.cue||this.sounds().some(item=>item.key===s.key))){
        this.audition.set({sound:s,audio});
        this.library.soundChoice.set(s.cue||s.savedId?s.key:'');
      }
    }catch(e){if(!ctrl.signal.aborted)this.message.set(this.error(e));}
    finally{if(!ctrl.signal.aborted)this.pending.set('');}
  }
  async setBacking(key:string){
    const id=++this.backingAttempt;
    this.stop();this.backing.set(null);this.backingId.set(key);
    const s=this.sounds().find(s=>s.key===key);
    if(!s)return;
    try{const audio=await this.audio(s);if(id===this.backingAttempt&&this.sounds().some(item=>item.key===key))this.backing.set({sound:s,audio});}
    catch(e){if(id===this.backingAttempt){this.backingId.set('');this.message.set(this.error(e));}}
  }
  play(which:string){
    if(this.playing()===which){this.stop();return;}
    this.stop();
    const a=this.original()?.audio,b=this.processed();
    const data=which==='A'?a:b;
    if(!data)return;
    const ctx=this.soundEngine??=new AudioContext();
    void ctx.resume();
    const background=this.backing()?.audio.pcm;
    const gain=Math.pow(10,this.mix()/20);
    const output=ctx.createBuffer(1,data.pcm.length,rate);
    const channel=output.getChannelData(0);
    for(let i=0;i<channel.length;i++){
      channel[i]=background?(data.pcm[i]+(background[i]??0)*gain)/(1+gain):data.pcm[i];
    }
    const node=this.node=ctx.createBufferSource();
    node.buffer=output;node.connect(ctx.destination);this.playing.set(which);
    node.onended=()=>{if(node===this.node)this.stop();};
    node.start();
  }
  variation(pitch:number|null){
    this.stop();this.semitones.set(pitch??0);this.matched.set(pitch!==null);
    this.play('B');
  }
  remember(next:Partial<Saved>){
    this.saved.update(data=>({...data,...next}));
    try{localStorage.setItem(this.saveKey,JSON.stringify(this.saved()));}
    catch{this.remoteError.set('Browser storage full. Export your evidence.');}
  }
  has(id:number){return this.saved().picks.some(s=>s.id===id);}
  save(r:Recording){
    const {preview,...record}=r;
    this.remember({picks:this.has(r.id)?this.saved().picks.filter(s=>s.id!==r.id):[record,...this.saved().picks]});
  }
  hide(id:number){
    const list=this.saved().disliked;
    this.remember({disliked:list.includes(id)?list.filter(x=>x!==id):[id,...list]});
  }
  async discover(page=1){
    const query=this.remoteTerm().trim(),key=this.saveKey;
    if(!query||this.network())return;
    this.stop();this.network.set(true);this.remoteError.set('');
    try{
      const r=await fetch('/api/sounds/openverse?'+new URLSearchParams({q:query,page:String(page)}),{
        signal:this.session.signal,headers:{'X-Sound-Search':'manual'},cache:'no-store'});
      const data=await r.json();
      if(!r.ok)throw Error(typeof data.message==='string'?data.message:'Search failed. Try the offline library.');
      if(key!==this.saveKey)return;
      const hits=data as Hits;
      this.found.set({...hits,results:hits.results.map(record=>({...record,query}))});
      this.page.set(page);this.submitted.set(query);this.showSaved.set(false);
      this.remember({queries:[query,...this.saved().queries.filter(q=>q!==query)].slice(0,10)});
    }catch(e){if(key===this.saveKey)this.remoteError.set(this.error(e));}
    finally{this.network.set(false);}
  }
  exportEvidence(){
    const detail=(s?:Sound,d?:Decoded)=>{
      if(!s)return null;
      return {title:s.title,source:s.cue?.path??s.origin??(s.file?'Local file':s.key),sha256:d?.digest,
        savedHash:s.savedHash,provenance:s.provenance,
        evidence:evidence(s,d),credits:s.cue?.credit,metrics:d?.meta};
    };
    const report={project:this.project(),time:new Date().toISOString(),status:'Review only. Verify source and provider terms before use.',
      cue:detail(this.target(),this.original()?.audio),candidate:detail(this.audition()?.sound,this.audition()?.audio),
      audition:{matched:this.matched(),pitchSemitones:this.semitones(),metrics:this.processed()?.meta,
        background:detail(this.backing()?.sound,this.backing()?.audio),backgroundDb:this.mix()},
      projectInventory:this.sounds().map(s=>({path:s.cue?.path,state:this.checks(s),
        evidence:s.cue?.credit,verifiedFileHash:s.key===this.original()?.sound.key?this.original()?.audio.digest:undefined})),
      savedSounds:this.takes().map(s=>detail(s)),
      openverse:this.saved().picks};
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    link.download='sound-review-'+(this.target()?.cue?.id??'library')+'.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
}
