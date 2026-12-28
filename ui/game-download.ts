import {Directive,ElementRef,Injectable,OnChanges,OnDestroy,inject,input,signal} from '@angular/core';
import type {kitAssets,Recipe} from './foundation';
import {cueId,type Cue} from './reuse';
import type {StageSound} from './stage-effects';

type StarterFile='sterling-model'|'sterling'|{recipe:Recipe;title:string}|ReturnType<typeof kitAssets>[number]|Cue|{id:string;bonus:StageSound}|{id:string;base64:string};
type Ready={name:string;url:string};

async function build(item:StarterFile){
  if(item==='sterling-model'||item==='sterling'){
    const {sterlingModel,sterlingArchive}=await import('./flight/starter/zip');
    if(item==='sterling-model')return {name:'Sterling.glb',blob:new Blob([new Uint8Array(sterlingModel())],{type:'model/gltf-binary'})};
    return {name:'Sterling First Flight.zip',blob:new Blob([new Uint8Array(sterlingArchive())],{type:'application/zip'})};
  }
  if(typeof item==='string'){
    const {soundFile}=await import('./starter-preview');
    return {name:cueId(item)+'.wav',blob:soundFile(item)};
  }
  if('bonus' in item){
    const {stageCue}=await import('./stage-effects');
    return {name:item.id+'.wav',blob:new Blob([stageCue(item.bonus)],{type:'audio/wav'})};
  }
  if('base64' in item){
    const bytes=Uint8Array.from(atob(item.base64),c=>c.charCodeAt(0));
    return {name:item.id+'.glb',blob:new Blob([bytes],{type:'model/gltf-binary'})};
  }
  if('path' in item){
    const {starterFile}=await import('./foundation-art');
    const bytes=await starterFile(item.recipe,item.path);
    return {name:item.id+item.path.slice(-4),blob:new Blob([new Uint8Array(bytes)])};
  }
  const {archive}=await import('./foundation-godot');
  const bytes=await archive(item.recipe,item.title);
  return {name:item.title+'.zip',blob:new Blob([new Uint8Array(bytes)],{type:'application/zip'})};
}

// Scoped to the Community panel. A request is observable, browser delivery isn't.
@Injectable()
export class GameDownloads {
  notice=signal<{owner:GameFile;file?:Ready;message:string}|null>(null);
}

// Let the original click activate an actual download link. Generating the file
// after that click and dispatching a synthetic one can lose the browser gesture.
@Directive({selector:'a[pdGameFile]',exportAs:'gameFile',host:{
  'role':'button','tabindex':'0','class':'game-download',
  '[attr.download]':'file()?.name','[attr.href]':'file()?.url',
  '[attr.aria-disabled]':'loading() ? "true" : null',
  '(click)':'request($event)','(focus)':'prepare()','(pointerenter)':'prepare()',
  '(keydown)':'keyboard($event)'
}})
export class GameFile implements OnChanges,OnDestroy {
  pdGameFile=input.required<StarterFile>();
  lazy=input(false);
  private anchor=inject<ElementRef<HTMLAnchorElement>>(ElementRef).nativeElement;
  private downloads=inject(GameDownloads);
  private observer?:IntersectionObserver;
  private version=0;
  private requested=false;

  file=signal<Ready|null>(null);
  loading=signal(false);

  ngOnChanges(){
    this.clear();
    // A game has only a handful of parts. Prepare these together so even
    // scrolling straight to the last card works on the first tap.
    if(!this.lazy()){void this.prepare();return;}
    // Broad catalog searches can return every game. Defer offscreen rows.
    this.observer=new IntersectionObserver((entries,target)=>{
      if(target===this.observer&&entries.some(row=>row.isIntersecting))void this.prepare();
    },{rootMargin:'180px'});
    this.observer.observe(this.anchor);
  }
  async prepare(){
    if(this.file()||this.loading())return;
    this.observer?.disconnect();
    const version=this.version;
    this.loading.set(true);
    try{
      const {name,blob}=await build(this.pdGameFile());
      if(version!==this.version)return;
      const file={name,url:URL.createObjectURL(blob)};
      this.file.set(file);
      if(this.downloads.notice()?.owner===this)this.downloads.notice.set({owner:this,file,message:'Ready. Choose the file to download.'});
    }catch{
      if(version===this.version)this.downloads.notice.set({owner:this,message:'Could not prepare this file. Select it again to retry.'});
    }finally{if(version===this.version)this.loading.set(false);}
  }
  request(event:MouseEvent){
    const file=this.file();
    if(!file||this.anchor.href!==file.url){
      event.preventDefault();
      if(file)this.downloads.notice.set({owner:this,file,message:'Ready. Choose the file to download.'});
      else{
        this.downloads.notice.set({owner:this,message:'Preparing your file…'});
        void this.prepare();
      }
      return;
    }
    this.requested=true;
    this.downloads.notice.set({owner:this,file,message:'Missing the file? Select its name to retry or use Save Link As.'});
  }
  keyboard(event:KeyboardEvent){
    // Enter is native once href is present. Preserve button-style Space activation.
    if(event.key!==' '&&(event.key!=='Enter'||this.anchor.hasAttribute('href')))return;
    event.preventDefault();
    if(!event.repeat)this.anchor.click();
  }
  private clear(){
    this.version++;
    this.observer?.disconnect();this.observer=undefined;
    const file=this.file();
    const active=this.downloads.notice()?.owner===this;
    if(active)this.downloads.notice.set(null);
    if(file){
      if(this.requested||active)setTimeout(()=>URL.revokeObjectURL(file.url),30000);
      else URL.revokeObjectURL(file.url);
    }
    this.file.set(null);this.loading.set(false);this.requested=false;
  }
  ngOnDestroy(){this.clear();}
}
