import {Component,computed,effect,ElementRef,inject,input,output,signal,viewChild} from '@angular/core';
import {Icon} from './icon';
import {memberRequest} from './pilot';
import {StudioLibrary} from './studio-library';
import type {ProjectFiles} from './project-files';
import {projectLocation,studioLocation} from './asset-privacy';

type Creation={key:string;title:string};
type Section='Project assets'|'Studio'|'My Creations';
type Row={key:string;name:string;section:Section;location:string;detail:string;link?:'asset'|'sound'|'creations'};

@Component({selector:'pd-privacy',imports:[Icon],templateUrl:'./privacy-overview.html',styleUrl:'./privacy-overview.css'})
export class PrivacyOverview {
  private sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private library=inject(StudioLibrary);
  owner=input.required<string>();
  studioOwner=input.required<string>();
  private generation=0;
  project=input.required<string>();
  title=input.required<string>();
  files=input.required<ProjectFiles|null>();
  connected=input.required<boolean>();
  asset=output<string>();
  sound=output<string>();
  creations=output<void>();
  query=signal('');
  pending=signal(false);
  failed=signal(false);
  private items=signal<Creation[]>([]);
  cursor=signal('');
  private scope=computed(()=>({owner:this.owner(),studioOwner:this.studioOwner(),project:this.project(),files:this.files(),connected:this.connected()}));
  private current=signal<ReturnType<typeof this.scope>|null>(null);
  active=computed(()=>this.current()===this.scope());
  studioReady=computed(()=>{
    const scope=this.library.currentScope();
    return this.library.ready()&&!this.library.problem()&&scope?.owner===this.studioOwner()&&scope.project===this.project();
  });
  rows=computed(()=>{
    if(!this.active())return [];
    const result:Row[]=[],store=this.files();
    if(store?.owner===this.owner())for(const row of store.rows().values()){
      const {entry}=row;
      result.push({key:entry.id,name:entry.name,section:'Project assets',link:'asset',
        location:projectLocation(row,store.cloud),
        detail:/\.pd(sound|animation)$/i.test(entry.name)?'Separate Studio copy · No reuse granted':
          entry.source==='import'?'Import · No reuse granted by importing':'Saving to the project grants no reuse'});
    }
    if(this.studioReady())for(const item of this.library.items()){
      if(item.project!==this.project()||!item.blob||!['animation','sound'].includes(item.kind))continue;
      result.push({key:item.id,name:item.title,section:'Studio',location:studioLocation({id:item.id,cloudAttachment:this.library.isAttachment(item)}),
        detail:(item.kind==='sound'?'Sound':'Video')+' · Saving grants no reuse',
        link:item.kind==='sound'&&!item.modelId?'sound':undefined});
    }
    for(const item of this.items())result.push({key:item.key,name:item.title,section:'My Creations',
      location:'Private Cloud · Account library',detail:'Across projects · Saving grants no reuse',link:'creations'});
    return result;
  });
  filtered=computed(()=>{
    const q=this.query().trim().toLowerCase();
    return this.rows().filter(row=>!q||[row.name,row.section,row.location].some(s=>s.toLowerCase().includes(q)));
  });
  constructor(){
    effect(()=>{if(this.current()&&!this.active())this.close();});
  }
  show(){
    this.reset();
    this.current.set(this.scope());
    this.sheet().nativeElement.showModal();
    if(this.connected())void this.load();
  }
  private reset(){
    this.generation++;
    this.current.set(null);this.items.set([]);this.query.set('');
    this.pending.set(false);this.failed.set(false);this.cursor.set('');
  }
  close(){
    this.sheet().nativeElement.close();
    this.reset();
  }
  async load(){
    if(!this.active()||!this.connected()||this.pending())return;
    const generation=this.generation;
    this.pending.set(true);this.failed.set(false);
    try{
      const result=await memberRequest(this.cursor()?{op:'library',cursor:this.cursor()}:{op:'library'});
      if(generation!==this.generation||!this.active())return;
      this.items.update(items=>[...items,...result.items]);
      this.cursor.set(result.cursor||'');
    }catch{if(generation===this.generation)this.failed.set(true);}
    finally{if(generation===this.generation)this.pending.set(false);}
  }
  visit(row:Row){
    if(!this.active())return;
    this.close();
    if(row.link==='asset')this.asset.emit(row.key);
    if(row.link==='sound')this.sound.emit(row.key);
    if(row.link==='creations')this.creations.emit();
  }
}
