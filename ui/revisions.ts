import {Component,computed,DestroyRef,effect,inject,input,linkedSignal,signal} from '@angular/core';
import {DatePipe} from '@angular/common';
import type {Viewer} from './art-tools';
import {memberRequest} from './pilot';
import {CreationSync} from './model-sync';
import {StudioLibrary} from './studio-library';
import {renderAsset} from './viewport';
import {counts,describe,type Manifest} from './continuity';
import {Icon} from './icon';
import {DuplicateCreation} from './duplicate-creation';

export type Part=[string,string,number,number,number,number,number,number];
export type Revision={version:number;parts:Part[];surface?:string;note?:string;at?:number;restored?:number;checkpoint?:boolean;work?:Manifest};
export type CreationRef={key:string;revision:Revision};
export type CloudFile=File&{creation?:CreationRef};
export function cloudFile(r:{name:string;bytes:string;key?:string;revision?:Revision}):CloudFile{
  const data=Uint8Array.from(atob(r.bytes),c=>c.charCodeAt(0));
  const file:CloudFile=new File([data],r.name,{type:'model/gltf-binary'});
  if(r.key&&r.revision)file.creation={key:r.key,revision:r.revision};
  return file;
}

@Component({selector:'pd-revisions',imports:[DatePipe,Icon,DuplicateCreation],templateUrl:'./revisions.html',styleUrl:'./revisions.css'})
export class Revisions{
  modelId=input.required<string>();
  name=input.required<string>();
  modelUrl=input.required<string>();
  library=inject(StudioLibrary);
  state=computed(()=>this.library.session(this.modelId()));
  issue=computed(()=>this.library.errors().get(this.modelId())||this.library.problem());
  loading=computed(()=>!this.library.ready()||this.library.loading().has(this.modelId())||!this.state());
  summary=computed(()=>this.state()?describe(counts(this.library.linked(this.modelId()),this.state()!.extras)):'');
  describe=describe;
  private controller?:AbortController;
  caption=signal('');
  async view(file:File,dialog:HTMLDialogElement,host:HTMLElement){
    this.close();
    const abort=this.controller=new AbortController(),url=URL.createObjectURL(file);
    this.caption.set('Opening Blender export…');
    dialog.showModal();
    try{
      const view=await renderAsset(host,url,abort.signal);
      const {bones,clips}=view.stats;
      if(clips.length)view.play(0,true);
      this.caption.set([file.name,bones+' bones',clips[0]].filter(Boolean).join(' · '));
    }catch{if(!abort.signal.aborted)this.caption.set('Could not preview this file. Download the export to inspect it.');}
    finally{URL.revokeObjectURL(url);}
  }
  close(){this.controller?.abort();}
  download(file:File){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);link.download=file.name;link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  async attach(input:HTMLInputElement){
    const files=Array.from(input.files||[]);input.value='';
    if(!files.length||this.pending())return;
    this.pending.set(true);this.message.set('');
    try{await this.library.attach(this.modelId(),files);}
    catch(e){this.message.set(e instanceof Error?e.message:'Could not attach files.');}
    finally{this.pending.set(false);}
  }
  native=!!window.dragon?.workspace;
  async folder(op:'editFiles'|'editFolder'){
    const id=this.modelId(),ref=this.ref();
    this.pending.set(true);this.message.set('');
    try{
      const verify=this.library.check(id);
      const result=await memberRequest({op,key:ref.key});
      if(op==='editFolder'||this.lifetime.destroyed)return;
      verify();
      const files=result.files as {bytes:Uint8Array<ArrayBuffer>;name:string}[];
      if(!files.length)throw Error('Save files in the edits folder for this model first.');
      await this.library.attach(id,files.map(f=>new File([f.bytes],f.name)));
      this.message.set('Attached locally · '+files.map(f=>f.name).join(', '));
    }catch(e){this.message.set(e instanceof Error?e.message:'Folder unavailable.');}
    finally{this.pending.set(false);}
  }
  async removeEdit(){
    try{await this.library.clearEdit(this.modelId());}
    catch(e){this.message.set(e instanceof Error?e.message:'Could not remove edit.');}
  }
  ref=input.required<CreationRef>();
  viewer=input.required<Viewer>();
  private lifetime=inject(DestroyRef);
  readonly sync=inject(CreationSync);
  job=computed(()=>this.sync.get(this.modelId()));
  start=computed(()=>this.job()?.base()??this.ref().revision);
  parts=computed(()=>this.job()?.parts()??this.start().parts);
  locked=computed(()=>this.pending()||this.job()?.applying());
  busy=computed(()=>this.pending()||this.job()?.busy());
  conflict=computed(()=>this.job()?.conflict());

  index=signal(0);
  selected=computed(()=>this.parts()[this.index()]);
  note=linkedSignal(()=>{this.modelId();return '';});
  pending=signal(false);
  show=signal(false);
  rows=signal<Revision[]>([]);
  before=signal(0);
  preview=signal<Revision|undefined>(undefined);
  message=signal('');
  palette=['#e58b52','#e0c969','#61c9b8','#79acf8','#b395ef'];
  axes=[{label:'Position',names:['X','Y','Z'],start:2,min:-10},{label:'Size',names:['Width','Height','Depth'],start:5,min:.01}];
  dirty=computed(()=>this.job()?.dirty()??false);
  fields=signal(false);
  exportVersion=computed(()=>this.preview()?.version??this.start().version);
  blocked=computed(()=>!this.job()||this.loading()||!!this.issue()||this.busy()||this.dirty()||!!this.conflict()||
    this.start().version!==this.ref().revision.version);
  async exportModel(){
    const ref=this.ref(),url=this.modelUrl(),version=this.exportVersion();
    if(this.blocked()||!url)return;
    const name=this.name().replace(/\.glb$/i,'').replace(/[\\:\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'_')+'-v'+version+'.glb';
    this.message.set('');
    if(!this.preview()){
      // The delivered blob belongs to ref, which can lag the sync job.
      if(!url.startsWith('blob:'))return;
      const link=document.createElement('a');
      link.href=url;link.download=name;link.click();
      return;
    }
    // Read exactly this immutable version without restoring or updating the model.
    const current=()=>!this.lifetime.destroyed&&this.ref().key===ref.key&&this.preview()?.version===version;
    this.pending.set(true);
    try{
      const result=await memberRequest({op:'history',key:ref.key,target:version});
      if(!current())return;
      if(result.key!==ref.key||result.revision?.version!==version||!result.bytes)throw Error();
      this.download(cloudFile({...result,name}));
    }catch{
      if(current())this.message.set('Could not download v'+version+'. Reconnect and try again.');
    }finally{this.pending.set(false);}
  }
  constructor(){
    effect(()=>{
      const version=this.start().version;
      if(this.show()&&this.rows()[0]?.version<version){this.show.set(false);this.preview.set(undefined);}
    });
    this.lifetime.onDestroy(()=>this.close());
    effect(cleanup=>{
      const job=this.job();
      job?.pause(this.pending()||!!this.preview());
      cleanup(()=>job?.pause(false));
    });
    effect(()=>{
      const view=this.viewer();
      const rows=this.preview()?.parts??this.parts();
      rows.forEach((part,i)=>view.editPart(i,part));
    });
  }
  color(value:string){this.change(1,value.slice(1).toLowerCase());}
  dimension(input:HTMLInputElement,slot:number){
    if(input.value===''||!input.validity.valid){input.value=String(this.selected()[slot]);return;}
    this.change(slot,input.valueAsNumber);
  }
  change(slot:number,value:string|number){
    const parts=structuredClone(this.parts());
    parts[this.index()][slot]=value;
    this.job()?.edit(parts);
  }
  reload(force=false){
    const job=this.job();
    if(!job)return;
    if(this.library.errors().has(this.modelId()))void this.library.hydrate(this.modelId(),this.ref(),force);
    else if(job.dirty())void job.run();
    else void job.probe(true);
  }
  async request(body:Record<string,unknown>){
    if(this.pending())return;
    this.pending.set(true);this.message.set('');
    const ref=this.ref();
    try{
      const result=await memberRequest({...body,key:ref.key});
      if(this.lifetime.destroyed||ref.key!==this.ref().key)return;
      this.rows.set(body['before']?[...this.rows(),...result.rows]:result.rows);
      this.before.set(result.before);this.show.set(true);
      if(!body['before']&&result.rows[0])await this.job()?.notice(result.rows[0]);
    }catch(e){this.message.set(e instanceof Error?e.message:'History unavailable.');}
    finally{this.pending.set(false);}
  }
  history(){
    this.preview.set(undefined);
    if(this.show()){this.show.set(false);return;}
    void this.request({op:'history'});
  }
  async save(){
    const job=this.job();
    if(!job||this.busy()||this.issue()||this.conflict()||this.preview())return;
    await job.run({checkpoint:this.note().trim()||'Manual checkpoint'});
    if(!job.problem()&&!job.conflict())this.note.set('');
  }
  async restore(){
    const target=this.preview()?.version;
    if(!target||this.conflict()||this.dirty()||this.busy())return;
    await this.job()?.run({restore:target});
    if(!this.job()?.problem()){this.preview.set(undefined);this.show.set(false);}
  }
}
