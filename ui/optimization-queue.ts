import {Component,computed,input,signal} from '@angular/core';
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
 async ngOnInit(){
   if(!this.native())return;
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
     const value=JSON.parse(localStorage.getItem(this.key(pair))||'null');
     if(value&&['Prefer A','Prefer B','Needs attention'].includes(value.choice)&&typeof value.note==='string')saved[pair.digest]=value;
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
 ngOnDestroy(){this.back();}
}
