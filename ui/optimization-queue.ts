import {maxPacket} from '../api/motion-data';
import type {Asset} from './findings';
import {Component,computed,input,signal,output,viewChildren,effect} from '@angular/core';
import {reviewSet,type Pair,type ReviewSet} from '../api/review-set';
import {FeedbackModel} from './feedback-model';
import {digest} from './feedback-compare';

type Choice='Needs attention'|'Prefer A'|'Prefer B';
type RecordRow={choice:Choice;note:string};
type Active={pair:Pair;a:string;b:string};
@Component({selector:'pd-optimization-queue',host:{'[class.comparing]':'!!viewing()'},imports:[FeedbackModel],templateUrl:'./optimization-queue.html',
 styleUrls:['./feedback-panel.css','./optimization-queue.css']})
export class OptimizationQueue{
 base=input.required<string>();scope=input.required<string>();native=input(false);
 set=signal<ReviewSet>({game:'',items:[]});choices=signal<Record<string,RecordRow>>({});
 open=signal(false);query=signal('');pending=signal(true);message=signal('');busy=signal(false);
 viewing=signal<Active|null>(null);private files?:Map<string,File>;private seq=0;
 remaining=computed(()=>this.set().items.filter(x=>this.status(x)==='Needs attention').length);
 rows=computed(()=>this.set().items.filter(x=>(!this.pending()||this.status(x)==='Needs attention')&&
   [x.name,x.file,x.caution].join(' ').toLowerCase().includes(this.query().trim().toLowerCase())));
 status(x:Pair){return this.choices()[x.digest]?.choice??'Needs attention';}
 size(n:number){return (n/1000000).toFixed(2)+' MB';}
 savings(p:Pair){return Math.round(100*(1-p.optimized/p.bytes));}
 key(p:Pair){return JSON.stringify(['optimization/1',this.scope(),p.source,p.packed,p.digest]);}
 direct=input<Asset|null>(null);
 project=input('');
 resolve=input<(id:string,version:string)=>string>();
 dismiss=output<void>();
 previews=viewChildren(FeedbackModel);
 linked=signal(true);
 private stop=new AbortController();
 constructor(){
   effect(cleanup=>{
     const [a,b]=this.previews().map(p=>p.viewer());
     if(!this.linked()||!a||!b)return;
     const left=a.linkView(b),right=b.linkView(a);
     a.reset();b.reset();
     cleanup(()=>{left();right();});
   });
 }
 async startDirect(file?:File){
   const asset=this.direct(),resolve=this.resolve();
   if(!asset||!resolve||this.busy())return;
   const version=String(asset.version??asset.mtime),signal=this.stop.signal;
   this.busy.set(true);this.message.set('');
   try{
     const max=file?maxPacket:64*1024*1024;
     if(asset.bytes>max||file&&(file.size>max||!file.name.toLowerCase().endsWith('.glb')))
       throw new Error(file?'Choose embedded GLBs up to 160 MiB each.':'Local reduction supports models up to 64 MiB. Choose a prepared copy for larger models.');
     const res=await fetch(resolve(asset.id,version),{signal,cache:'no-store'});
     if(!res.ok)throw new Error('Reopen this model and try again.');
     const original=await res.blob();
     if(original.size>max||original.size!==asset.bytes)throw new Error('The model changed. Scan the project again.');
     const source=await digest(await original.arrayBuffer());
     let copy:Blob;
     if(file)copy=file;
     else{
       if(!this.native())return;
       const path='/api/copper/'+encodeURIComponent(this.project())+'/'+encodeURIComponent(asset.id)+'/local-copy';
       const response=await fetch(path,{method:'POST',signal,headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},
         body:JSON.stringify({version,digest:source})});
       if(!response.ok)throw new Error(response.status===409?'Check the current source or finish another comparison.':'Could not simplify this model. Try a static single-mesh GLB or choose a copy.');
       copy=await response.blob();
     }
     const stamp=await digest(await copy.arrayBuffer());
     if(stamp===source)throw new Error('Both files are identical. Choose a different copy.');
     signal.throwIfAborted();
     const pair:Pair={name:asset.name,file:asset.path,source,digest:stamp,dependencies:{},bytes:original.size,
       optimized:copy.size,triangles:0,originalTriangles:0,joints:0,clips:[],caution:file?'B · '+file.name:'Local mesh trial'};
     this.set.set({game:'Local comparison',items:[pair]});
     this.choices.set(this.saved(pair));
     this.viewing.set({pair,a:URL.createObjectURL(original),b:URL.createObjectURL(copy)});
   }catch(err){
     if(!signal.aborted)this.message.set(err instanceof Error?err.message:'Could not compare these files.');
   }finally{this.busy.set(false);}
 }
 private saved(pair:Pair):Record<string,RecordRow>{
   try{
     const value=JSON.parse(localStorage.getItem(this.key(pair))||'null');
     if(value&&['Prefer A','Prefer B','Needs attention'].includes(value.choice)&&typeof value.note==='string')return {[pair.digest]:value};
   }catch{/* A damaged preference should not block a comparison. */}
   return {};
 }
 async ngOnInit(){
   if(this.direct()||!this.native())return;
   try{
     const res=await fetch(this.base()+'/optimizations');
     if(res.ok)this.load(await res.text());
   }catch{this.message.set('Could not read local optimization reviews.');}
 }
 load(raw:string){
   const data=reviewSet(raw);
   data.items.sort((a,b)=>a.triangles/a.originalTriangles-b.triangles/b.originalTriangles||a.name.localeCompare(b.name));
   const saved:Record<string,RecordRow>={};
   for(const pair of data.items){
     Object.assign(saved,this.saved(pair));
   }
   this.set.set(data);this.choices.set(saved);this.pending.set(this.remaining()>0);
 }
 async choose(el:HTMLInputElement){
   const entries=Array.from(el.files??[]).filter(f=>f.webkitRelativePath.split('/').length===2);
   el.value='';
   const files=new Map(entries.map(f=>[f.name,f]));
   const index=files.get('index.json');
   this.message.set('');
   try{
     if(!index||index.size>1000000)throw Error();
     this.load(await index.text());this.files=files;this.open.set(true);this.query.set('');
   }catch{this.message.set('Choose one Prop Dragon review folder containing index.json and its GLBs.');}
 }
 async read(p:Pair,side:'a'|'b'){
   const stamp=side==='b'?p.digest:p.packed||p.source;
   const file=this.files?.get(stamp+'.glb');
   if(!file||file.size>268435456||await digest(await file.arrayBuffer())!==stamp)throw Error();
   return file;
 }
 async compare(pair:Pair,anchor:HTMLElement){
   const current=++this.seq;
   this.busy.set(true);this.message.set('');
   try{
     if(this.files){
       const a=await this.read(pair,'a'),b=await this.read(pair,'b');
       if(current!==this.seq)return;
       this.viewing.set({pair,a:URL.createObjectURL(a),b:URL.createObjectURL(b)});
     }else{
       // The registered project route pins both responses to their SHA-256
       // before sending bytes. Feed it straight to the GLB viewer so large
       // landscape models never need an intermediate, disk-backed blob.
       const base=this.base()+'/optimizations/'+pair.digest+'/';
       this.viewing.set({pair,a:base+'a',b:base+'b'});
     }
     anchor.scrollIntoView({block:'start'});
   }catch{this.message.set('Review folder incomplete or files changed. Rebuild the pair before reviewing.');}
   finally{this.busy.set(false);}
 }
 loaded=signal(0);
 addTiming(note:HTMLTextAreaElement,route:HTMLInputElement,a:HTMLInputElement,b:HTMLInputElement){
   if(!route.value.trim()||![a,b].every(f=>f.validity.valid&&Number.isFinite(f.valueAsNumber)&&f.valueAsNumber>0)){
     this.message.set('Enter a route and positive frame times for both versions.');return;
   }
   const row=route.value.trim()+' · A '+a.valueAsNumber+' ms/frame · B '+b.valueAsNumber+' ms/frame';
   const text=[note.value,row].filter(Boolean).join('\n');
   if(text.length>note.maxLength){this.message.set('Shorten the note to fit these results.');return;}
   note.value=text;this.message.set('Choose a preference or Keep flagged to save the note.');note.focus();
 }
 mark(pair:Pair,choice:Choice,note:string){
   const next={choice,note};
   try{
     localStorage.setItem(this.key(pair),JSON.stringify(next));
     this.choices.update(m=>({...m,[pair.digest]:next}));
     this.message.set('Saved on this device. Both game files and copies are unchanged.');
   }catch{this.message.set('Storage unavailable. Decision could not be saved.');}
 }
 report(){
   const items=this.set().items.map(p=>({...p,choice:this.status(p),note:this.choices()[p.digest]?.note??''}));
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([JSON.stringify({game:this.set().game,items},null,2)],{type:'application/json'}));
   a.download='optimization-decisions.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 back(){
   this.seq++;
   const pair=this.viewing();
   if(pair?.a.startsWith("blob:")){URL.revokeObjectURL(pair.a);URL.revokeObjectURL(pair.b);}
   this.viewing.set(null);this.loaded.set(0);this.message.set('');
 }
 ngOnDestroy(){this.stop.abort();this.back();}
}
