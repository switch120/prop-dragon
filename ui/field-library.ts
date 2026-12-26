import {Component,computed,input,output,signal} from '@angular/core';
import {zipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {memberRequest} from './pilot';
import {from64} from './collection';
import {fingerprint} from './reuse';
import {FeedbackModel} from './feedback-model';
import {Icon} from './icon';
import type {Downloads} from './wildlife';
import {fieldPictures} from './field-pictures';
import field from '../shared/field.json';
import {scenes,projectFiles,type Entry,type Scene} from './field-scenes';

const terms='community-beta-1';
const match=(x:Entry,q:string)=>[x.name,x.kind,x.group,x.game,x.original,...x.clips??[]].join(' ').toLowerCase().includes(q.trim().toLowerCase());
export function matchesField(q:string){return field.filter(r=>match(r,q)).length;}
const mime={model:'model/gltf-binary',texture:'image/png',sound:'audio/wav'};
function fileOf(row:Entry,bytes:Uint8Array){
 return new File([new Uint8Array(bytes)],row.original,{type:mime[row.kind as keyof typeof mime]});
}

@Component({selector:'pd-field-library',imports:[FeedbackModel,Icon],templateUrl:'./field-library.html',
 styleUrls:['./exchange.css','./wildlife.css','./field-library.css']})
export class FieldLibrary{
 reviewOnly=input(false);
 usage=(license:string)=>this.reviewOnly()?'Private beta review only. Clearance pending. Do not distribute or publish.':license;
 downloads=input<Downloads>();online=input(false);initial=input('');
 top=output<void>();openCopy=output<File>();refresh=output<void>();
 pictures=fieldPictures;
 kinds=[['','All assets · 103'],['model','Models · 8'],['sound','Sounds · 85'],['texture','Textures · 10'],['scene','Godot scenes · 18']];
 kind=signal('');game=signal('');query=signal('');current=signal<Entry|undefined>(undefined);pending=signal('');notice=signal('');
 rows=computed(()=>field.filter(x=>(!this.kind()||this.kind()===x.kind)&&(!this.game()||x.game===this.game())&&match(x,this.query())));
 projects=computed(()=>scenes.filter(s=>s.assets.some(x=>!this.game()||x.game===this.game())&&
   ([s.title,s.summary,s.origin].join(' ').toLowerCase().includes(this.query().trim().toLowerCase())||s.assets.some(x=>match(x,this.query())))));
 playing=signal('');position=signal(0);preview=signal('');model=signal<File|undefined>(undefined);private stopped=false;
 private cache=new Map<string,Uint8Array>();private audio?:HTMLAudioElement;
 ngOnInit(){this.query.set(this.initial());}
 ngOnDestroy(){this.stopped=true;this.stop();this.release();this.cache.clear();}
 stop(){
  if(this.audio){this.audio.pause();URL.revokeObjectURL(this.audio.src);this.audio=undefined;}
  this.playing.set('');this.position.set(0);
 }
 release(){
  this.stop();if(this.preview())URL.revokeObjectURL(this.preview());
  this.preview.set('');this.model.set(undefined);this.notice.set('');
 }
 select(row?:Entry){
  this.release();this.current.set(row);this.top.emit();
  if(row?.kind==='model'&&this.cache.has(row.version))this.show(row,this.cache.get(row.version)!);
 }
 show(row:Entry,data:Uint8Array){
   const file=fileOf(row,data);this.model.set(file);this.preview.set(URL.createObjectURL(file));
 }
 filter(value:string){this.release();this.kind.set(value);this.game.set('');this.query.set('');}
 sceneModel(scene:Scene){return scene.assets.find(x=>x.kind==='model');}
 art(scene:Scene){return this.pictures[scene.key]||this.pictures[scene.assets[0].id];}
 owned(row:Entry){return this.cache.has(row.version)||this.downloads()?.received.includes(row.id+'#'+row.version);}
 blocked(row?:Entry){
   const d=this.downloads();
   return !!this.pending()||!this.online()||!!(row?.kind==='model'&&!this.owned(row)&&
     (!d||(d.remaining===0&&d.month===new Date().toISOString().slice(0,7))));
 }
 allowance(row:Entry){
   const d=this.downloads();
   if(this.owned(row))return 'Already received · No slot needed';
   if(!d)return 'Check download allowance';
   if(d.limit===null)return 'Unlimited · No credits needed';
   return d.remaining?'Uses one of '+d.remaining+' remaining model slots':'Monthly model limit reached';
 }
 async fetch(row:Entry){
  const cached=this.cache.get(row.version);if(cached)return cached;
  const data=new Uint8Array(row.bytes);
  let offset=0;
  const model=row.kind==='model';
  for(const part of model?[row]:row.parts){
    if(this.stopped)throw Error('Closed');
    const reply=await memberRequest({op:'community',action:model?'wildlife':'resource',
      ...(model?{id:row.id}:{}),version:part.version,consent:terms});
    const bytes=from64(reply.bytes);
    if(reply.version!==part.version||reply.terms!==terms||(model&&reply.id!==row.id)||
       bytes.length!==part.bytes||await fingerprint(bytes)!==part.version)throw Error('Part verification failed.');
    data.set(bytes,offset);offset+=bytes.length;
  }
  if(offset!==row.bytes||await fingerprint(data)!==row.version)throw Error('Original failed verification.');
  if(!this.stopped)this.cache.set(row.version,data);
  return data;
 }
 async run(label:string,job:()=>Promise<void>,model=false){
   if(this.pending()||!this.online())return;
   this.stop();this.pending.set(label);this.notice.set('');
   try{await job();}
   catch(e){this.stop();this.notice.set(e instanceof Error?e.message:'Could not retrieve this item. Try again.');}
   finally{this.pending.set('');if(model&&!this.stopped)this.refresh.emit();}
 }
 play(row:Entry){
   if(row.id===this.playing()){this.stop();return;}
   void this.run(row.name,async()=>{
     const data=await this.fetch(row);
     if(this.stopped)return;
     const a=this.audio=new Audio(URL.createObjectURL(fileOf(row,data)));
     a.ontimeupdate=()=>{if(this.audio===a)this.position.set(a.currentTime/a.duration||0);};
     a.onended=()=>{if(this.audio===a)this.stop();};
     this.playing.set(row.id);await a.play();
   });
 }
 get(row:Entry){
  void this.run(row.name,async()=>{
   const data=await this.fetch(row);
   if(this.stopped||this.current()!==row)return;
   if(row.kind==='model')this.show(row,data);
   else this.preview.set(URL.createObjectURL(fileOf(row,data)));
  },row.kind==='model');
 }
 sceneFor(row:Entry){return scenes.find(s=>s.key===row.id);}
 save(rows:Entry[],scene?:Scene){
   const name=scene?.key??rows[0].id;
   void this.run(scene?.title??rows[0].name,async()=>{
    const files:Record<string,Uint8Array>={};
    const encode=(s:string)=>new TextEncoder().encode(s);
    const scripts:Record<string,string>={};
    if(scene)for(const [key,val] of Object.entries(projectFiles(scene))){
      files[key]=encode(val);scripts[key]=await fingerprint(files[key]);
    }
    // Resolve free dependencies first so a failed request cannot waste a model slot.
    for(const row of [...rows].sort((a,b)=>Number(a.kind==='model')-Number(b.kind==='model'))){
      files[(scene?'assets/':'')+row.original]=await this.fetch(row);
    }
    if(this.stopped)return;
    const assets=rows.map(({peaks,parts,...r})=>({...r,license:this.usage(r.license),sha256:r.version}));
    files['PROVENANCE.json']=encode(JSON.stringify({format:'pd-field/1',terms,assets,
      ...(scene?{scene:{name:scene.title,origin:scene.origin,scripts}}:{})},null,2));
    files['CREDITS.txt']=encode([this.usage(rows[0].license),scene?'Aethercode · '+scene.title+' · '+scene.origin:'',
      ...rows.map(r=>[r.original+' — '+r.byline,r.origin,r.ref,'SHA-256 '+r.version].join('\n'))].join('\n\n')+'\n');
    const archive=zipSync(files,{level:1});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([new Uint8Array(archive)],{type:'application/zip'}));
    link.download=name+(scene?'-godot':'')+'.zip';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    this.notice.set('Prepared '+link.download+' with credits and provenance.');
   },rows.some(x=>x.kind==='model'));
 }
}
