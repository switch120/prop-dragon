import {Component,computed,input,output,signal} from '@angular/core';
import {zipSync} from 'three/examples/jsm/libs/fflate.module.js';
import collection from '../shared/wildlife.json';
import {wildlifePictures} from './wildlife-pictures';
import {Icon} from './icon';
import {FeedbackModel} from './feedback-model';
import {from64} from './collection';
import {fingerprint} from './reuse';
import {memberRequest} from './pilot';

type Animal=typeof collection[number];
export type Downloads={month:string;limit:number|null;remaining:number|null;received:string[]};
type Copy={file:File;url:string;at:number;terms:string};
const terms='community-beta-1';
export const wildlifeMatches=(query:string)=>collection.filter(row=>
  [row.name,row.group,...row.clips].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
const receipt=(row:Animal)=>row.id+'#'+row.version;

@Component({selector:'pd-wildlife',imports:[Icon,FeedbackModel],templateUrl:'./wildlife.html',
  styleUrls:['./exchange.css','./wildlife.css']})
export class Wildlife{
 reviewOnly=input(false);
 usage=(license:string)=>this.reviewOnly()?'Private beta review only. Clearance pending. Do not distribute or publish.':license;
  downloads=input<Downloads>();online=input(false);project=input('');initial=input('');
  top=output<void>();openCopy=output<File>();refresh=output<void>();
  pictures=wildlifePictures;
  groups=Array.from(new Set(collection.map(row=>row.group)));
  query=signal('');group=signal('');ownedOnly=signal(false);
  filtered=computed(()=>wildlifeMatches(this.query()).filter(row=>
    (!this.group()||this.group()===row.group)&&(!this.ownedOnly()||this.received(row))));
  current=signal<Animal|undefined>(undefined);copy=signal<Copy|undefined>(undefined);
  pending=signal(false);notice=signal('');
  private closed=false;
  ngOnInit(){this.query.set(this.initial());}
  ngOnDestroy(){this.closed=true;this.release();}
  received(row:Animal){return !!this.downloads()?.received.includes(receipt(row));}
  exhausted(row:Animal){
    const d=this.downloads();
    return !this.received(row)&&d?.remaining===0&&d.month===new Date().toISOString().slice(0,7);
  }
  release(){
    const copy=this.copy();if(copy)URL.revokeObjectURL(copy.url);
    this.copy.set(undefined);
  }
  select(row?:Animal){
    this.release();this.current.set(row);this.notice.set('');this.top.emit();
  }
  async get(row:Animal){
    if(this.pending()||row!==this.current()||!this.online())return;
    this.pending.set(true);this.notice.set('');
    try{
      const response=await memberRequest({op:'community',action:'wildlife',id:row.id,version:row.version,consent:terms});
      if(this.closed)return;
      const bytes=from64(response.bytes);
      if(response.id!==row.id||response.version!==row.version||response.terms!==terms||
        bytes.length!==row.bytes||await fingerprint(bytes)!==row.version)
        throw Error('This file does not match the published version. Refresh before trying again.');
      if(this.closed||row!==this.current())return;
      const file=new File([bytes],row.original,{type:'model/gltf-binary'});
      this.copy.set({file,url:URL.createObjectURL(file),at:response.at,terms});
    }catch(e){this.notice.set(e instanceof Error?e.message:'Could not retrieve this model. Please try again.');}
    finally{
      this.pending.set(false);
      if(!this.closed)this.refresh.emit();
    }
  }
  async download(row:Animal,copy:Copy){
    try{
      const bytes=new Uint8Array(await copy.file.arrayBuffer());
      if(this.closed||copy!==this.copy())return;
      const provenance={format:'pd-wildlife/1',...row,license:this.usage(row.license),sha256:row.version,terms:copy.terms,
        receivedAt:new Date(copy.at).toISOString()};
      const encode=(s:string)=>new TextEncoder().encode(s);
      const archive=zipSync({[row.original]:bytes,
        'PROVENANCE.json':encode(JSON.stringify(provenance,null,2)),
        'CREDITS.txt':encode([row.name+' — '+row.byline,row.origin,this.usage(row.license),
          'Model SHA-256 '+row.version,'Source scene '+row.scene,'Source SHA-256 '+row.sourceHash,
          'Animations · '+row.clips.join(', ')].join('\n')+'\n')},{level:1});
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([new Uint8Array(archive)],{type:'application/zip'}));
      a.download=row.id+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      this.notice.set('Prepared '+a.download+' with the original GLB, rig, animations and credits.');
    }catch{this.notice.set('Could not prepare the archive. Try again.');}
  }
}
