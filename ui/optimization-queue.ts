import {engineeringAdvice,type CheckBrief} from '../api/asset-checks';
import {CheckHandoff} from './check-handoff';
import {maxPacket} from '../api/motion-data';
import type {Asset,Finding} from './findings';
import {dispositions,type Decision as CheckDecision,type Disposition} from '../api/finding-queue';
import {optimizationAdvice,triangleChange} from './optimization-advice';
import {Component,HostListener,computed,input,signal,output,viewChildren,effect,untracked} from '@angular/core';
import {preparedPair,reviewSet,type Pair,type ReviewSet} from '../api/review-set';
import {FeedbackModel} from './feedback-model';
import {digest} from './feedback-compare';
import {assetSize} from './asset-size';
import {decisionKey,readDecision,type Choice,type Decision} from './comparison-decisions';
import {checkModel,handoff,reviewStatus,type Check,type Checks} from './batch-review';
import {comparisonRevision} from './comparison-history';

type Active={pair:Pair;a:string;b:string;copy?:string};
@Component({selector:'pd-optimization-queue',host:{'[class.comparing]':'!!viewing()','[class.guided]':'!!finding()'},imports:[FeedbackModel,CheckHandoff],templateUrl:'./optimization-queue.html',
 styleUrls:['./feedback-panel.css','./optimization-queue.css']})
export class OptimizationQueue{
 base=input.required<string>();scope=input.required<string>();native=input(false);
 set=signal<ReviewSet>({game:'',items:[]});choices=signal<Record<string,Decision>>({});
 open=signal(false);query=signal('');pending=signal(true);message=signal('');busy=signal(false);
 viewing=signal<Active|null>(null);private files?:Map<string,File>;private seq=0;
 workspace=input('Workshop');
 checks=signal<Checks>({});
 preview=signal(false);
 full=signal(false);
 includeNotes=signal(false);
 progress=signal('');
 private indexText='';
 private get items(){return this.set().items;}
 failed=computed(()=>this.items.filter(p=>this.checks()[p.digest]?.ok===false).length);
 remaining=computed(()=>this.items.filter(x=>this.needsReview(x)).length);
 rows=computed(()=>this.items.filter(x=>(!this.pending()||this.needsReview(x))&&
   [x.name,x.file,x.caution].join(' ').toLowerCase().includes(this.query().trim().toLowerCase())));
 selected=computed(()=>this.full()?this.items:this.rows());
 exportable=computed(()=>this.selected().length>0&&this.selected().every(x=>this.checks()[x.digest]?.ok));
 noteCount=computed(()=>this.selected().filter(x=>!!this.choices()[x.digest]?.note).length);
 status(x:Pair){return reviewStatus(this.choices()[x.digest]);}
 needsReview(x:Pair){
   return !this.checks()[x.digest]?.ok||['Unreviewed','Flagged'].includes(this.status(x));
 }
 showAll(){this.query.set('');this.pending.set(false);}
 size=assetSize;
 sizeChange(p:Pair){
   const percent=100*(1-p.optimized/this.originalSize(p));
   const amount=Math.round(Math.abs(percent));
   if(amount===0)return 'similar size';
   return percent>0?(amount===100?'over 99':amount)+'% smaller':amount+'% larger';
 }
 originalSize(p:Pair){
   const check=this.checks()[p.digest];
   return check?.ok?check.bytes:p.bytes;
 }
 key(p:Pair){return decisionKey(this.scope(),p);}
 direct=input<Asset|null>(null);
 finding=input<Finding>();
 nextFinding=input<Finding>();
 continueReview=output<Finding>();
 reviewError=input('');
 sharedReviews=input(false);
 decisions=input<CheckDecision[]>();
 dispositions=dispositions;
 when=(at:number)=>new Date(at).toLocaleString();
 outcomes=(Object.keys(dispositions) as Disposition[]).filter(d=>d!=='reviewed'&&d!=='reopen');
 resolveFinding=output<Disposition>();
 limit=maxPacket;
 advice=optimizationAdvice;
 details=computed(()=>{
   if(!this.finding()||!this.ready())return [];
   const original=this.previews()[0]?.viewer();
   if(!original)return [];
   return original.detailViews().map(view=>{
     const percent=100*view.triangles/original.stats.triangles;
     return {...view,share:percent<1?'<1%':percent>99&&percent<100?'>99%':Math.round(percent)+'%'};
   });
 });
 // A private note never enters the default brief. Only a verified, loaded
 // comparison can contribute its measurements and saved decision.
 brief=computed<CheckBrief|undefined>(()=>{
   const f=this.finding();
   if(!f)return;
   const a=f.a,v=this.ready()?this.viewing():null,p=v?.pair;
   return {project:this.workspace(),path:a.path,rule:f.rule,title:f.title,priority:f.priority,evidence:f.evidence,reviewed:f.ack,
     bytes:a.bytes,source:p?.source??a.fileHash,triangles:a.facts?.triangles,instances:a.facts?.instances,
     references:this.native()?a.uses.length:undefined,scenePaths:a.sceneUses?.map(r=>r.scene),
     parts:this.details().map(({name,triangles})=>({name,triangles})),
     comparison:p?{sha256:p.digest,bytes:p.optimized,triangles:this.previews()[1].viewer()!.stats.triangles,
       review:v?.copy?undefined:p.caution,packedOriginalBytes:p.packed?this.originalSize(p):undefined,packedOriginalSha256:p.packed}:undefined,
     preference:p?this.choices()[p.digest]?.choice:undefined};
 });
 handoffNote=computed(()=>{
   const v=this.viewing();
   return v&&this.ready()?this.choices()[v.pair.digest]?.note??'':'';
 });
 engineering=computed(()=>{
   const b=this.brief();
   return b&&engineeringAdvice(b.rule,b.instances??0,b.parts,b.comparison?.review);
 });
 showNotes=signal(false);
 geometryChange=computed(()=>{
   const [a,b]=this.previews().map(p=>p.viewer()?.stats.triangles);
   return a&&b?triangleChange(a,b):'';
 });
 ngOnInit(){
   if(this.finding()&&this.native()&&/^[0-9a-f]{16}$/.test(this.project()))void this.openPrepared();
 }
 private async openPrepared(){
   const a=this.direct();
   if(!a||this.busy())return;
   this.busy.set(true);
   this.progress.set('Looking for a saved comparison…');
   try{
     const data=reviewSet(await this.index());
     let pair:Pair|undefined;
     try{pair=preparedPair(a,data.items);}
     catch(error){if(error instanceof Error)this.message.set(error.message);return;}
     if(!pair)return;
     this.progress.set('Verifying the original and saved copy…');
     const files=await this.checked(pair);
     this.stop.signal.throwIfAborted();
     if(!files){this.message.set('Couldn’t verify the saved comparison against this model. Choose a new copy.');return;}
     this.choices.set(this.saved(pair));
     this.viewing.set({pair,a:URL.createObjectURL(files.a),b:URL.createObjectURL(files.b)});
   }catch{
     if(!this.stop.signal.aborted)this.message.set('Couldn’t read saved comparisons. You can still choose a copy.');
   }finally{this.busy.set(false);this.progress.set('');}
 }
 project=input('');
 resolve=input<(id:string,version:string)=>string>();
 dismiss=output<void>();
 previews=viewChildren(FeedbackModel);
 linked=signal(true);
 private stop=new AbortController();
 constructor(){
   effect(()=>{
     if(this.open()&&this.native()&&!this.direct())untracked(()=>this.loadNative());
   });
   effect(()=>{
     const active=this.viewing();
     if(active&&!this.direct()&&this.invalid()){
       this.fail(active.pair,'Preview failed. Check both models and textures.');
     }
   });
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
     if(file){
       const header=new DataView(await file.slice(0,20).arrayBuffer());
       if(header.byteLength!==20||header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||
          header.getUint32(8,true)!==file.size||header.getUint32(16,true)!==0x4e4f534a||header.getUint32(12,true)>file.size-20)
         throw Error('Couldn’t read this GLB. Choose a complete GLB with embedded textures.');
       copy=file;
     }else{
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
     this.choices.set(this.saved(pair));
     this.viewing.set({pair,copy:file?.name??'Local mesh trial',a:URL.createObjectURL(original),b:URL.createObjectURL(copy)});
   }catch(err){
     if(!signal.aborted)this.message.set(err instanceof Error?err.message:'Could not compare these files.');
   }finally{this.busy.set(false);}
 }
 private saved(pair:Pair):Record<string,Decision>{
   try{
     const value=readDecision(localStorage.getItem(this.key(pair)));
     if(value)return {[pair.digest]:value};
   }catch{/* A damaged preference should not block a comparison. */}
   return {};
 }
 private async index(){
   if(this.files){
     const index=this.files.get('index.json');
     if(!index||index.size>1000000)throw Error();
     return index.text();
   }
   const res=await fetch(this.base()+'/optimizations',{cache:'no-store',signal:this.stop.signal});
   if(!res.ok)throw Error();
   return res.text();
 }
 private nativeStarted=false;
 private async loadNative(){
   if(this.nativeStarted||this.files||this.busy())return;
   this.nativeStarted=true;
   await this.load();
 }
 async choose(el:HTMLInputElement){
   const entries=Array.from(el.files??[]).filter(f=>f.webkitRelativePath.split('/').length===2);
   el.value='';
   if(this.busy())return;
   if(!entries.length){
     this.clearBatch();this.files=undefined;
     this.message.set('No review files found. Choose a folder containing index.json and the GLBs.');return;
   }
   this.files=new Map(entries.map(f=>[f.name,f]));
   await this.load();
 }
 private clearBatch(){
   this.indexText='';
   this.set.set({game:'',items:[]});this.choices.set({});this.checks.set({});
   this.preview.set(false);this.includeNotes.set(false);this.query.set('');
 }
 private async load(){
   this.busy.set(true);this.message.set('');
   this.clearBatch();
   try{
     this.indexText=await this.index();
     const data=reviewSet(this.indexText);
     if(!data.items.length){
       if(this.files)throw Error();
       return;
     }
     data.items.sort((a,b)=>a.triangles/a.originalTriangles-b.triangles/b.originalTriangles||a.name.localeCompare(b.name));
     this.set.set(data);this.open.set(true);this.pending.set(false);
     await this.verify(data.items);
     this.pending.set(this.remaining()>0);
   }catch{
     this.clearBatch();
     this.message.set('Could not open this batch. Reopen the folder containing index.json and the matching GLBs. Saved decisions are unchanged.');
   }finally{this.progress.set('');this.busy.set(false);}
 }
 private async read(pair:Pair,side:'a'|'b'){
   const stamp=side==='b'?pair.digest:pair.packed||pair.source;
   let file:Blob|undefined;
   try{
     if(this.files){
       file=this.files.get(stamp+'.glb');
       if(!file&&side==='a'&&pair.packed)file=this.files.get(pair.source+'-packed.glb');
     }
     else{
       const url=this.base()+'/optimizations/'+pair.digest+'/'+side;
       const response=await fetch(url,{cache:'no-store',signal:this.stop.signal});
       if(response.ok)file=await response.blob();
     }
     if(!file)throw Error();
     await checkModel(pair,side,file,digest);
     return file;
   }catch(err){
     if(file&&err instanceof Error&&!(err instanceof DOMException))throw err;
     throw Error((side==='a'?'Original A':'Candidate B')+' is missing or unreadable.');
   }
 }
 private fail(pair:Pair,reason:string){
   this.checks.update(checks=>({...checks,[pair.digest]:{ok:false,reason}}));
   this.choices.update(choices=>{
     const next={...choices};delete next[pair.digest];return next;
   });
 }
 private async checked(pair:Pair){
   try{
     const a=await this.read(pair,'a'),b=await this.read(pair,'b');
     this.stop.signal.throwIfAborted();
     const check:Check={ok:true,bytes:a.size,optimized:b.size};
     this.checks.update(checks=>({...checks,[pair.digest]:check}));
     return {a,b};
   }catch(err){
     this.fail(pair,err instanceof Error?err.message:'File check failed.');
     return;
   }
 }
 private async verify(rows:Pair[]){
   const saved:Record<string,Decision>={};
   // Process one pair at a time. Never retain the whole folder in memory.
   for(const [n,pair] of rows.entries()){
     this.stop.signal.throwIfAborted();
     this.progress.set('Checking files · '+(n+1)+' of '+rows.length);
     if(await this.checked(pair))Object.assign(saved,this.saved(pair));
   }
   this.choices.update(current=>{
     const next={...current};
     for(const p of rows)delete next[p.digest];
     return {...next,...saved};
   });
 }
 async compare(pair:Pair,anchor:HTMLElement){
   if(this.busy()||this.checks()[pair.digest]?.ok!==true)return;
   const current=++this.seq;
   this.busy.set(true);this.message.set('');
   try{
     const files=await this.checked(pair);
     if(current!==this.seq||!files)return;
     this.viewing.set({pair,a:URL.createObjectURL(files.a),b:URL.createObjectURL(files.b)});
     anchor.scrollIntoView({block:'start'});
   }finally{this.busy.set(false);}
 }
 invalid=computed(()=>this.previews().some(p=>p.error()||p.viewer()?.textureError||p.viewer()?.stats.triangles===0));
 ready=computed(()=>!this.invalid()&&this.previews().length===2&&this.previews().every(p=>!!p.viewer()));
 unsaved=signal<Decision|null>(null);
 private changed=false;
 guardExit(event:Event){if(!this.canLeave())event.preventDefault();}
 canLeave(){
   return !this.unsaved()||confirm('Your latest change could not be saved on this device. Discard it and leave?');
 }
 close(){
   if(!this.direct())this.back();
   else if(this.canLeave())this.dismiss.emit();
 }
 @HostListener('window:beforeunload',['$event'])
 beforeUnload(event:BeforeUnloadEvent){
   if(this.unsaved()){event.preventDefault();event.returnValue=true;}
 }
 edit(note:string){
   const pair=this.viewing()?.pair;
   if(!pair||!this.ready())return;
   this.mark(pair,this.unsaved()?.choice??this.choices()[pair.digest]?.choice??'Needs attention',note,true);
 }
 retry(){
   const pair=this.viewing()?.pair,change=this.unsaved();
   if(pair&&change)this.mark(pair,change.choice,change.note);
 }
 revealTiming(event:Event,route:HTMLInputElement){
   if((event.target as HTMLDetailsElement).open){
     route.focus({preventScroll:true});route.closest('details')?.scrollIntoView({block:'nearest'});
   }
 }
 addTiming(note:HTMLTextAreaElement,route:HTMLInputElement,a:HTMLInputElement,b:HTMLInputElement){
   if(!route.value.trim()||![a,b].every(f=>f.validity.valid&&Number.isFinite(f.valueAsNumber)&&f.valueAsNumber>0)){
     this.message.set('Enter a route and positive frame times for both versions.');return;
   }
   const row=route.value.trim()+' · A '+a.valueAsNumber+' ms/frame · B '+b.valueAsNumber+' ms/frame';
   const text=[note.value,row].filter(Boolean).join('\n');
   if(text.length>note.maxLength){this.message.set('Shorten the note to fit these results.');return;}
   this.showNotes.set(true);note.value=text;this.edit(text);note.focus();
 }
 mark(pair:Pair,choice:Choice,note:string,writing=false){
   const active=this.viewing();
   if(!this.ready()||active?.pair!==pair)return;
   const next={choice,note,copy:active.copy??pair.name,bytes:pair.bytes,updated:Date.now()};
   try{
     localStorage.setItem(this.key(pair),JSON.stringify(next));
     this.choices.update(m=>({...m,[pair.digest]:next}));
     this.changed=true;
     this.unsaved.set(null);
     this.message.set(writing?'Note saved on this device.':'Saved on this device. Game files and copies are unchanged.');
   }catch{
     this.unsaved.set(next);
     this.message.set('Storage unavailable. Latest changes are unsaved. Retry or copy the note before leaving.');
   }
 }
 previewExport(){
   this.message.set('');this.includeNotes.set(false);this.full.set(false);this.preview.set(true);
 }
 async report(){
   if(this.busy()||!this.preview()||!this.exportable())return;
   const selected=this.selected(),choices=this.choices(),notes=this.includeNotes();
   const workspace=this.workspace();
   const current=++this.seq;
   this.busy.set(true);this.message.set('');
   try{
     if(await this.index()!==this.indexText){
       this.clearBatch();
       throw Error('Folder changed.');
     }
     await this.verify(selected);
     if(this.stop.signal.aborted||current!==this.seq||workspace!==this.workspace())return;
     if(selected.some(p=>!this.checks()[p.digest]?.ok)){
       this.preview.set(false);this.message.set('Files changed. Nothing downloaded. Reopen the corrected folder.');return;
     }
     if(selected.some(p=>JSON.stringify(choices[p.digest])!==JSON.stringify(this.choices()[p.digest]))){
       this.includeNotes.set(false);
       this.message.set('A saved decision changed. Review the updated preview before downloading.');return;
     }
     const data=handoff(this.workspace(),this.set().game,this.items,selected,this.checks(),choices,notes);
     const a=document.createElement('a');
     a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
     a.download='optimization-decisions.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
     this.preview.set(false);this.includeNotes.set(false);
     this.message.set('Download started · '+a.download+' · '+data.items.length+' of '+data.total+' decisions · '+data.notesIncluded+' notes. Nothing sent.');
   }catch{
     this.clearBatch();
     this.message.set('Could not verify this batch. Nothing downloaded. Reopen the review folder.');
   }finally{this.progress.set('');this.busy.set(false);}
 }
 back(){
   if(!this.canLeave())return false;
   this.release();
   return true;
 }
 private release(){
   this.seq++;this.preview.set(false);this.includeNotes.set(false);this.showNotes.set(false);
   if(this.changed){comparisonRevision.update(n=>n+1);this.changed=false;}
   this.unsaved.set(null);
   const pair=this.viewing();
   if(pair?.a.startsWith("blob:")){URL.revokeObjectURL(pair.a);URL.revokeObjectURL(pair.b);}
   this.viewing.set(null);this.message.set('');
 }
 ngOnDestroy(){this.stop.abort();this.release();}
}
