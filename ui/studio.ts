import {Component,computed,effect,ElementRef,inject,input,signal,untracked,OnDestroy} from '@angular/core';
import {AddSound} from './add-sound';
import {ListPlayer} from './list-player';
import {MiniWave} from './wave';
import {Icon} from './icon';
import {DecimalPipe} from '@angular/common';
import {fit,similarity,analyze} from './dsp';
import {type Cue,type Sound,type Decoded,projectSound,decode,rate,score,evidence,peaks} from './audio-tools';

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
  items=input.required<Cue[]>();
  initial=input('');
  sounds=computed(()=>this.items().filter(x=>x.kind==='sound').map(c=>projectSound(this.project(),c)));
  cueId=signal('');
  target=computed(()=>this.sounds().find(c=>c.cue?.id===(this.cueId()||this.initial()))??this.sounds()[0]);
  folded=signal(false);
  cueText=signal('');
  rights=signal('All cues');
  checks(s:Sound){
    if(s.key.startsWith('workshop:'))return 'Original synthesis';
    if(!s.cue?.credit)return 'No record';
    if(s.cue.credit.warning)return 'Needs review';
    if(this.original()?.sound.key===s.key && s.cue.credit.expected &&
       this.original()?.audio.digest!==s.cue.credit.expected)return 'Needs review';
    return 'Recorded claims';
  }
  counts=computed(()=>{
    const counts:Record<string,number>={'All cues':this.sounds().length};
    for(const s of this.sounds()){const tag=this.checks(s);counts[tag]=(counts[tag]??0)+1;}
    return Object.entries(counts);
  });
  cues=computed(()=>this.sounds().filter(s=>{
    if(this.rights()!=='All cues' && this.checks(s)!==this.rights())return false;
    const q=this.cueText().trim().toLowerCase();
    return !q||[s.title,...s.tags].some(text=>text.toLowerCase().includes(q));
  }));
  starters=signal<Sound[]>([]);
  personal=signal<Sound[]>([]);
  source=signal('Library');
  sources=['Library','Starter','Project','Local','Openverse'];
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
    const entries=tab==='Starter'?this.starters():tab==='Project'?this.sounds():tab==='Local'?this.personal():
      [...this.starters(),...this.personal(),...this.sounds()];
    const q=this.search().trim();
    return entries.filter(s=>s.key!==this.target()?.key&&(!group||s.category===group))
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
  constructor(){
    void this.load();
    effect(()=>{
      const target=this.target();
      const key='sound-review:'+this.project()+':'+(target?.key??'none');
      untracked(()=>{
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
  }
  async load(){
    try {
      const r=await fetch('/api/sounds/starter',{signal:this.session.signal});
      if(!r.ok)throw Error();
      const rows:{id:string;title:string;category:string;tags:string[];duration:number;sha256:string}[]=await r.json();
      this.starters.set(rows.map(s=>({...s,key:'starter:'+s.id,url:'/api/sounds/starter/'+s.id})));
    }catch{this.libraryError.set('Starter sounds unavailable. Select Project or Local to work with your own sounds.');}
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
    const attempt=++this.attempt;
    this.stop();this.cancelRank();this.selected?.abort();this.backingAttempt++;
    this.original.set(null);this.audition.set(null);this.backing.set(null);this.backingId.set('');
    this.pending.set('');this.message.set('');this.semitones.set(0);this.matched.set(false);
    this.found.set(null);this.remoteError.set('');this.showSaved.set(false);this.showHidden.set(false);
    try{this.saved.set(JSON.parse(localStorage.getItem(this.saveKey)??'null')??blank());}catch{this.saved.set(blank());}
    if(!s)return;
    try{
      const audio=await this.audio(s);
      if(attempt===this.attempt)this.original.set({sound:s,audio});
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
  create(editor:AddSound){
    this.stop();
    this.host.nativeElement.querySelectorAll('audio').forEach(player=>player.pause());
    editor.open();
  }
  accept(takes:Sound[]){
    const keys=new Set(takes.map(t=>t.key));
    for(const key of keys){
      const audio=this.cache.get(key);
      if(audio)this.cacheBytes-=audio.pcm.byteLength;
      this.cache.delete(key);
    }
    this.personal.update(entries=>[...takes,...entries.filter(item=>!keys.has(item.key))]);
    this.search.set('');this.selectSource('Local');
    void this.pick(takes[0]);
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
    this.stop();this.selected?.abort();this.message.set('');
    const ctrl=this.selected=new AbortController();
    this.pending.set(s.key);this.matched.set(false);this.semitones.set(0);this.audition.set(null);
    try{
      const audio=await this.audio(s,ctrl.signal);
      if(!ctrl.signal.aborted&&(!s.cue||this.sounds().some(item=>item.key===s.key)))
        this.audition.set({sound:s,audio});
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
      return {title:s.title,source:s.cue?.path??(s.file?'Local file':s.key),sha256:d?.digest,
        evidence:evidence(s,d),credits:s.cue?.credit,metrics:d?.meta};
    };
    const report={project:this.project(),time:new Date().toISOString(),status:'Review only. Verify source and provider terms before use.',
      cue:detail(this.target(),this.original()?.audio),candidate:detail(this.audition()?.sound,this.audition()?.audio),
      audition:{matched:this.matched(),pitchSemitones:this.semitones(),metrics:this.processed()?.meta,
        background:detail(this.backing()?.sound,this.backing()?.audio),backgroundDb:this.mix()},
      projectInventory:this.sounds().map(s=>({path:s.cue?.path,state:this.checks(s),
        evidence:s.cue?.credit,verifiedFileHash:s.key===this.original()?.sound.key?this.original()?.audio.digest:undefined})),
      openverse:this.saved().picks};
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    link.download='sound-review-'+(this.target()?.cue?.id??'library')+'.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
}
