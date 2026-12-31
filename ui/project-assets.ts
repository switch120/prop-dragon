import {Component,computed,ElementRef,inject,input,output,signal,viewChild} from '@angular/core';
import {ListPlayer} from './list-player';
import {WorkspaceFrame} from './frame';
import {clean,identifier,ProjectFiles,type Cached,type Entry,type Saved} from './project-files';
import {accept,packStudio} from './asset-transfer';
import {displayName,reason} from './feedback';
import {StudioLibrary} from './studio-library';
import type {Asset} from './findings';
import {downloadFile} from './foundation-vault';
import {Icon} from './icon';
import {DatePipe} from '@angular/common';

export function binding(project:string,id:string){return JSON.stringify([project,id]);}
export function availability(row:Cached,store:ProjectFiles){
  if(row.conflict)return 'Conflict';
  if(row.paused)return 'Paused';
  if(row.pending)return 'Pending';
  if(row.deviceFile&&!row.entry.file)return 'Local copy';
  if(!row.entry.file)return 'Catalog only';
  return store.cloud&&row.version?'Synced':'Local copy';
}
export const fileSize=(n:number)=>n>=2**30?(n/2**30).toFixed(1)+' GiB':n>=2**20?(n/2**20).toFixed(1)+' MiB':Math.ceil(n/1024)+' KiB';
export async function thumbnail(url:string){
  try{
    const response=await fetch(url);
    if(!response.ok)return;
    const bitmap=await createImageBitmap(await response.blob());
    const c=document.createElement('canvas');c.width=96;c.height=96;
    const g=c.getContext('2d')!;
    g.fillStyle='#323c47';g.fillRect(0,0,96,96);g.drawImage(bitmap,0,0,96,96);bitmap.close();
    const preview=c.toDataURL('image/jpeg',.77);
    if(preview.length<8500)return preview;
  }catch{/* A missing preview never prevents indexing metadata. */}
}
type Candidate={scope:ProjectFiles;project:string;asset:Asset;entry:Entry;binding:string;token?:string;chosen:boolean};
@Component({selector:'pd-project-assets',imports:[Icon,DatePipe],templateUrl:'./project-assets.html',styleUrl:'./project-assets.css'})
export class ProjectAssets{
  frame=inject(WorkspaceFrame);
  library=inject(StudioLibrary);
  store=input.required<ProjectFiles>();
  title=input.required<string>();
  project=input.required<string>();
  assets=input.required<Asset[]>();
  portable=input.required<boolean>();
  resolve=input.required<(id:string,v:string)=>string>();
  opened=output<{row:Cached;file:File}>();
  ask=output<Entry>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  query=signal('');selection=signal('');problem=signal('');activity=signal('');notice=signal('');
  candidates=signal<Candidate[]|null>(null);
  editing=signal<Cached|null>(null);
  history=signal<Saved[]>([]);before=signal<number|null>(null);
  fileSize=fileSize;accept=accept+',.blend';availability=availability;
  collection=signal('');
  collections=computed(()=>[...new Set([...this.store().rows().values()].flatMap(r=>r.entry.collections||[]))].sort());
  rows=computed(()=>[...this.store().rows().values()].filter(r=>
    (!this.collection()||r.entry.collections?.includes(this.collection()))&&
    [r.entry.name,r.entry.kind,...r.entry.tags,...r.entry.collections||[]].join(' ').toLowerCase().includes(this.query().trim().toLowerCase()))
    .sort((a,b)=>Number(!!b.conflict)-Number(!!a.conflict)||a.entry.name.localeCompare(b.entry.name)));
  current=computed(()=>this.store().rows().get(this.selection()));
  local=computed(()=>this.assets().filter(a=>(a.kind==='model'||a.kind==='sound')&&!a.id.startsWith('project:')&&!a.creation));
  picker=viewChild<ElementRef<HTMLInputElement>>('picker');
  importLocal(){
    if(this.store().cloud||this.activity())return;
    this.show();
    this.picker()?.nativeElement.click();
  }
  duplicates=signal<{store:ProjectFiles;existing:Cached;copy:File}[]>([]);
  private player=inject(ListPlayer);
  playback=computed(()=>{
    const state=this.player.state();
    return state?.key==='project:'+this.selection()?state:null;
  });
  audition(row:Cached){
    if(this.store().cloud||!row.file||row.entry.kind!=='sound')return;
    this.player.toggleFile('project:'+row.entry.id,row.file);
  }
  closed(){if(this.playback())this.player.transport.clear();this.duplicates.set([]);}
  ngOnDestroy(){this.closed();}
  show(id=''){
    this.problem.set('');this.notice.set('');this.query.set('');this.collection.set('');this.candidates.set(null);
    this.pick(id||this.rows()[0]?.entry.id||'');
    this.frame.open('Assets',this.sheet().nativeElement);
  }
  pick(id:string){this.player.transport.stop();this.editing.set(null);this.selection.set(id);this.history.set([]);this.before.set(null);}
  private async run(message:string,job:(store:ProjectFiles)=>Promise<void>){
    if(this.activity())return;
    this.activity.set(message);this.problem.set('');this.notice.set('');
    try{await job(this.store());}catch(e){this.problem.set(e instanceof Error?e.message:'Please retry.');}
    finally{this.activity.set('');}
  }
  review(assets=this.local()){
    this.show();
    void this.run('Preparing a local review…',async store=>{
      const list:Candidate[]=[],project=this.project(),portable=this.portable();
      const bindings=new Map([...store.rows().values()].map(r=>[r.binding,r]));
      for(const a of assets){
        const key=binding(project,a.id),old=bindings.get(key);
        const name=clean(displayName(a).replace(/[\\/]/g,' '));
        const tags=[...new Set(a.tags||[])].filter(t=>!/[\\/]/.test(t)).slice(0,40).map(t=>clean(t,80));
        const entry:Entry={id:old?.entry.id??crypto.randomUUID(),name,kind:a.kind==='sound'?'sound':'model',
          source:'game',tags,review:reason(a)?'review':'',note:'',size:a.bytes,uses:a.uses.length,...old?.entry,
          stamp:await identifier(String(a.version??a.mtime))};
        entry.uses=a.uses.length;
        if(!entry.file)entry.size=a.bytes;
        if(a.facts){
          const {triangles,instances,textures,bones,clips}=a.facts;
          entry.facts={triangles,instances,textures,bones,clips:clips.filter(c=>!/[\\/]/.test(c)).slice(0,40).map(t=>clean(t,80))};
        }
        if(!portable&&entry.kind==='model'&&(!old?.entry.preview||old.entry.stamp!==entry.stamp))
          entry.preview=await thumbnail('/api/projects/'+encodeURIComponent(project)+'/assets/'+encodeURIComponent(a.id)+'/thumbnail?v='+encodeURIComponent(String(a.version??a.mtime)));
        list.push({scope:store,project,asset:a,entry,binding:key,token:old?.token,chosen:true});
        if(store!==this.store()||project!==this.project())throw Error('Project changed. Review again.');
        this.activity.set('Preparing '+list.length+' / '+assets.length);
      }
      this.candidates.set(list);
    });
  }
  selectAll(checked:boolean){this.candidates.update(all=>all?.map(c=>({...c,chosen:checked}))??null);}
  toggle(id:string){this.candidates.update(all=>all?.map(c=>c.entry.id===id?{...c,chosen:!c.chosen}:c)??null);}
  chosen=computed(()=>this.candidates()?.filter(c=>c.chosen)??[]);
  bytes=computed(()=>this.chosen().reduce((n,c)=>n+c.asset.bytes,0));
  commit(includeFiles:boolean){
    const selected=this.chosen(),project=this.project();
    void this.run('Saving…',async store=>{
      const failed:string[]=[];
      for(const [i,c] of selected.entries()){
        if(c.scope!==store||c.project!==project||this.project()!==project||store!==this.store())throw Error('Project changed. Review again.');
        this.activity.set('Saving '+(i+1)+' / '+selected.length);
        try{
          let file:File|undefined;
          if(includeFiles){
            if(c.asset.bytes>64*1024*1024)throw Error('Exceeds 64 MiB. Save the catalog entry instead.');
            const response=await fetch(this.resolve()(c.asset.id,String(c.asset.version??c.asset.mtime)));
            if(!response.ok)throw Error('File unavailable.');
            file=new File([await response.blob()],c.asset.path.split('/').pop()!);
            if(file.size!==c.asset.bytes)throw Error('File changed. Refresh before retrying.');
          }
          await store.save(c.entry,file,c.binding,c.token);
          this.pick(c.entry.id);
        }catch(e){failed.push(c.entry.name+' · '+(e as Error).message);}
      }
      this.candidates.set(null);
      this.problem.set(failed.join(' · '));
      this.notice.set((selected.length-failed.length)+' saved on this device.'+(store.cloud?' Sync runs in the background.':''));
    });
  }
  import(input:HTMLInputElement){
    const files=Array.from(input.files||[]);input.value='';
    void this.run('Adding files…',async store=>{
      const failed:string[]=[];
      for(const file of files){
        if(store!==this.store()||!this.sheet().nativeElement.open)break;
        try{
          const row=await store.import(file,(existing,copy)=>{
            if(store===this.store()&&this.sheet().nativeElement.open)
              this.duplicates.update(list=>[...list,{store,existing,copy}]);
          });
          if(store===this.store())this.pick(row.entry.id);
        }
        catch(e){failed.push(file.name+' · '+(e as Error).message);}
      }
      this.query.set('');this.collection.set('');this.problem.set(failed.join(' · '));
    });
  }
  resolveDuplicate(another:boolean){
    const item=this.duplicates()[0];
    if(!item||this.activity())return;
    void this.run('Checking copy…',async store=>{
      if(item.store!==store||store.cloud||store.rows().get(item.existing.entry.id)?.token!==item.existing.token){
        this.duplicates.set([]);throw Error('Project assets changed. Choose the file again.');
      }
      const row=another?await store.import(item.copy):item.existing;
      if(store!==this.store())return;
      this.duplicates.update(list=>list.slice(1));
      this.pick(row.entry.id);
      this.notice.set(another?'Added a separate local copy.':'Kept the existing copy and its tags.');
    });
  }
  studio(id:string){
    const item=this.library.items().find(i=>i.id===id);
    if(!item)return;
    if(this.store().cloud&&!window.confirm('Copy “'+item.title+'” to the private Cloud project “'+this.title()+'”?\n\nThis includes any recording, video, microphone audio and notes. A separate version will upload now or when you reconnect. Removing the Studio take will not remove the Cloud copy.'))return;
    void this.run('Saving a copy…',async store=>this.pick((await store.import(packStudio(item))).entry.id));
  }
  edit(row:Cached,tags:string,groups:string,review:string,note:string){
    void this.run('Saving details…',async store=>{
      const labels=[...new Set(tags.split(',').map(t=>clean(t,80)).filter(Boolean))];
      const collections=[...new Set(groups.split(',').map(t=>clean(t,80)).filter(Boolean))];
      if(labels.length>40||collections.length>40)throw Error('Choose up to 40 tags and 40 collections.');
      await store.save({...row.entry,tags:labels,collections,review:review as Entry['review'],note:clean(note,600)},undefined,row.binding,row.token);
      this.editing.set(null);this.notice.set('Details saved.');this.history.set([]);
    });
  }
  evict(){
    void this.run('Clearing downloads…',async store=>{
      this.notice.set(await store.clearDownloads()+' cached files cleared. Open them again to download.');
    });
  }
  pause(row:Cached){
    void this.run('Updating queue…',async store=>store.pause(row));
  }
  keep(row:Cached){
    void this.run('Preparing file…',async store=>{await store.save(row.entry,row.file??row.deviceFile,row.binding,row.token);});
  }
  replace(row:Cached,input:HTMLInputElement){
    const file=input.files?.[0];input.value='';
    if(!file)return;
    void this.run('Saving a new version…',async store=>{
      if(file.name.split('.').pop()?.toLowerCase()!==row.entry.file?.name.split('.').pop()?.toLowerCase())
        throw Error('Choose the same file type.');
      await store.save({...row.entry,preview:undefined,facts:undefined},file,row.binding,row.token);this.history.set([]);
    });
  }
  resolveConflict(row:Cached,keep:boolean){
    void this.run('Resolving…',async store=>store.resolve(row,keep));
  }
  versions(row:Cached,before=0){
    void this.run('Reading history…',async store=>{
      const page=await store.history(row.entry.id,before);
      if(this.selection()!==row.entry.id)return;
      this.history.set([...(before?this.history():[]),...page.entries]);this.before.set(page.after);
    });
  }
  restore(row:Cached,version:Saved){
    void this.run('Restoring…',async store=>{await store.restore(row,version);this.history.set([]);});
  }
  open(row:Cached,download=false){
    this.player.transport.stop();
    void this.run('Opening…',async store=>{
      const file=row.entry.file?await store.file(row):row.deviceFile!;
      if(download)downloadFile(file,file.name);
      else if(store===this.store())this.opened.emit({row,file});
    });
  }
}
