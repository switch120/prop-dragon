import {projectLocation} from './asset-privacy';
import {ChangeDetectorRef,Component,computed,ElementRef,inject,input,linkedSignal,output,signal,viewChild} from '@angular/core';
import type {NoteDraft} from './note-drafts';
import {ListPlayer} from './list-player';
import {WorkspaceFrame} from './frame';
import {clean,identifier,ProjectFiles,type Cached,type Entry,type Saved} from './project-files';
import {accept,formats,packStudio} from './asset-transfer';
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
  if(!row.entry.file)return 'Details only';
  return store.cloud&&row.version?'Cloud copy':'Local copy';
}
export const fileSize=(n:number)=>n>=2**30?(n/2**30).toFixed(1)+' GiB':n>=2**20?(n/2**20).toFixed(1)+' MiB':Math.ceil(n/1024)+' KiB';
type ImportResult={id:number;name:string;state:'Saved'|'Duplicate'|'Failed'|'Kept existing';detail?:string};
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
export type LibraryItem={key:string;name:string;source?:Asset;saved?:Cached};
// A saved file can have the same name as a completely unrelated original.
// Only a project binding or a previously opened record identifies the same item.
export function libraryItems(project:string,assets:Asset[],saved:Map<string,Cached>){
  const remaining=new Map(saved);
  const bindings=new Map([...saved.values()].filter(r=>r.binding).map(r=>[r.binding,r]));
  const items:LibraryItem[]=[];
  for(const a of assets){
    if(!['model','sound'].includes(a.kind)||a.creation||a.id.startsWith('trial:')||a.id.startsWith('project:'))continue;
    const key=binding(project,a.id),row=bindings.get(key);
    if(row)remaining.delete(row.entry.id);
    items.push({key,name:displayName(a),source:a,saved:row});
  }
  for(const row of remaining.values())items.push({key:row.entry.id,name:row.entry.name,saved:row});
  return items;
}
type Candidate={scope:ProjectFiles;project:string;asset:Asset;old?:Cached;chosen:boolean};
@Component({selector:'pd-project-assets',imports:[Icon,DatePipe],templateUrl:'./project-assets.html',styleUrl:'./project-assets.css'})
export class ProjectAssets{
  privacy=output<void>();
  location=projectLocation;
  frame=inject(WorkspaceFrame);
  library=inject(StudioLibrary);
  store=input.required<ProjectFiles>();
  title=input.required<string>();
  project=input.required<string>();
  items=input.required<LibraryItem[]>();
  origin=input.required<string>();
  portable=input.required<boolean>();
  resolve=input.required<(id:string,v:string)=>string>();
  hasHistory=input(false);
  openHistory=output<string|undefined>();
  viewSource=output<Asset>();
  opened=output<{row:Cached;file:File}>();
  ask=output<Entry>();
  canImport=input(false);
  place=output<import('./creation-import').Transfer>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  query=signal('');selection=signal('');problem=signal('');activity=signal('');notice=signal('');
  candidates=signal<Candidate[]|null>(null);
  editing=signal<Cached|null>(null);
  resolution=signal<{mine:Entry;other:Saved;copy?:Entry}|null>(null);
  beginEdit(row:Cached){
    this.notice.set('');this.resolution.set(null);this.editing.set(row);
  }
  private render=inject(ChangeDetectorRef);
  private noteField=viewChild<ElementRef<HTMLTextAreaElement>>('note');
  discardNote=signal(false);
  private restored?:NoteDraft;
  showNote(id:string){
    this.show(id);
    this.render.detectChanges();
    const panel=this.sheet().nativeElement;
    const target=panel.querySelector<HTMLElement>('.recover-note button')||this.noteField()?.nativeElement;
    target?.focus();
    if(!target)panel.querySelector<HTMLElement>('[role=alert]')?.scrollIntoView({block:'nearest'});
  }
  useDraft(row:Cached,draft:NoteDraft){
    const field=this.noteField()?.nativeElement;
    if(!field)return;
    if(field.value!==row.entry.note&&field.value!==draft.text&&!confirm('Replace the text in this field with the draft? Your saved note will stay unchanged until you save.'))return;
    this.restored=draft;
    field.value=draft.text;this.editing.set(row);field.focus();
  }
  async copyDraft(draft:NoteDraft){
    try{await navigator.clipboard.writeText(draft.text);this.notice.set('Draft copied.');}
    catch{
      const el=this.sheet().nativeElement.querySelector<HTMLElement>('.draft-text');
      if(el){window.getSelection()?.selectAllChildren(el);this.notice.set('Text selected. Use your keyboard to copy it.');}
    }
  }
  confirmDiscard(show:boolean){
    this.discardNote.set(show);
    this.render.detectChanges();
    this.sheet().nativeElement.querySelector<HTMLElement>('.recover-note button')?.focus();
  }
  forgetNote(row:Cached,draft:NoteDraft){
    this.store().notes.forget(row.entry.id,draft);
    this.discardNote.set(false);
    if(this.store().notes.records().get(row.entry.id)===draft){
      this.problem.set('Could not remove this draft from device storage.');return;
    }
    const field=this.noteField()?.nativeElement;
    if(field?.value===draft.text)field.value=row.entry.note;
    this.restored=undefined;this.problem.set('');this.notice.set('Draft discarded.');field?.focus();
  }
  history=signal<Saved[]>([]);before=signal<number|null>(null);
  fileSize=fileSize;accept=accept+',.blend';availability=availability;
  collection=signal('');
  filter=signal('');
  collections=computed(()=>[...new Set([...this.store().rows().values()].flatMap(r=>r.entry.collections||[]))].sort());
  rows=computed(()=>this.items().filter(({source,saved,name})=>{
    const entry=saved?.entry;
    const filter=this.filter();
    const file=!!(entry?.file||saved?.deviceFile);
    if(filter==='files'&&!file||filter==='details'&&(!entry||file))return false;
    if((filter==='model'||filter==='sound')&&filter!==(source?.kind??entry?.kind))return false;
    return (!this.collection()||entry?.collections?.includes(this.collection()))&&
      [name,source?.path,entry?.name,source?.kind??entry?.kind,...entry?.tags??source?.tags??[],...entry?.collections??[]]
        .join(' ').toLowerCase().includes(this.query().trim().toLowerCase());
  }).sort((a,b)=>Number(!!b.saved?.conflict)-Number(!!a.saved?.conflict)||a.name.localeCompare(b.name)));
  current=computed(()=>this.rows().find(i=>i.key===this.selection()||i.saved?.entry.id===this.selection())??this.rows()[0]);
  sources=computed(()=>this.rows().filter(i=>i.source));
  displayName=displayName;
  picker=viewChild<ElementRef<HTMLInputElement>>('picker');
  importLocal(){
    if(this.store().cloud||this.activity())return;
    this.show();
    this.picker()?.nativeElement.click();
  }
  duplicates=signal<{id:number;store:ProjectFiles;existing:Cached;copy:File}[]>([]);
  private player=inject(ListPlayer);
  playback=computed(()=>{
    const state=this.player.state();
    return state?.key==='project:'+this.current()?.saved?.entry.id?state:null;
  });
  completedPreview=computed(()=>{
    const clip=this.player.finished();
    if(clip?.key==='project:'+this.current()?.saved?.entry.id)return clip.duration.toFixed(2);
    return null;
  });
  audition(row:Cached){
    if(this.store().cloud||!row.file||row.entry.kind!=='sound')return;
    this.player.toggleFile('project:'+row.entry.id,row.file);
  }
  closed(){
    if(this.playback()||this.completedPreview())this.player.transport.clear();
    this.importRows.update(rows=>rows.filter(row=>row.state==='Failed'));
    this.duplicates.set([]);
  }
  ngOnDestroy(){this.closed();}
  showStorage(){
    this.show();
    this.render.detectChanges();
    const storage=this.sheet().nativeElement.querySelector<HTMLDetailsElement>('.storage');
    if(storage){
      storage.open=true;
      storage.querySelector('summary')?.focus();
    }
  }
  show(id=''){
    this.sheet().nativeElement.querySelector('.storage')?.removeAttribute('open');
    this.problem.set('');this.notice.set('');this.query.set('');this.collection.set('');this.filter.set('');this.candidates.set(null);
    this.pick(id||this.rows()[0]?.key||'');
    this.frame.open('Assets',this.sheet().nativeElement);
  }
  pick(id:string){this.resolution.set(null);this.discardNote.set(false);this.restored=undefined;this.player.transport.stop();this.editing.set(null);this.selection.set(id);this.history.set([]);this.before.set(null);}
  private async run(message:string,job:(store:ProjectFiles)=>Promise<void>){
    if(this.activity())return;
    this.resolution.set(null);this.activity.set(message);this.problem.set('');this.notice.set('');
    try{await job(this.store());}catch(e){this.problem.set(e instanceof Error?e.message:'Please retry.');}
    finally{this.activity.set('');}
  }
  review(single?:Asset){
    if(this.activity()||!this.store().ready())return;
    if(single)this.show(binding(this.project(),single.id));
    const rows=this.sources().filter(i=>!single||i.source?.id===single.id);
    if(!rows.length)return;
    this.notice.set('');this.problem.set('');
    this.candidates.set(rows.map(i=>({scope:this.store(),project:this.project(),asset:i.source!,old:i.saved,chosen:false})));
    this.sheet().nativeElement.querySelector('.body')?.scrollTo(0,0);
  }
  private check(c:Candidate){
    const item=this.items().find(i=>i.key===binding(c.project,c.asset.id));
    if(c.scope!==this.store()||c.project!==this.project()||!item?.source||
       (item.source.version??item.source.mtime)!==(c.asset.version??c.asset.mtime)||
       item.saved?.token!==c.old?.token)throw Error('Asset or project changed. Select it again.');
  }
  private async details({asset:a,old,project}:Candidate){
    const name=clean(displayName(a).replace(/[\/]/g,' '));
    const tags=[...new Set(a.tags||[])].filter(t=>!/[\/]/.test(t)).slice(0,40).map(t=>clean(t,80));
    const entry:Entry={id:old?.entry.id??crypto.randomUUID(),name,kind:a.kind==='sound'?'sound':'model',
      source:'game',tags,review:reason(a)?'review':'',note:'',size:a.bytes,...old?.entry,uses:a.uses.length,
      stamp:await identifier(String(a.version??a.mtime))};
    if(!entry.file)entry.size=a.bytes;
    if(a.facts){
      const {triangles,instances,textures,bones,clips}=a.facts;
      entry.facts={triangles,instances,textures,bones,clips:clips.filter(c=>!/[\/]/.test(c)).slice(0,40).map(t=>clean(t,80))};
    }
    if(!this.portable()&&entry.kind==='model'&&(!old?.entry.preview||old.entry.stamp!==entry.stamp))
      entry.preview=await thumbnail('/api/projects/'+encodeURIComponent(project)+'/assets/'+encodeURIComponent(a.id)+'/thumbnail?v='+encodeURIComponent(String(a.version??a.mtime)));
    return entry;
  }
  selectAll(checked:boolean){this.candidates.update(all=>all?.map(c=>({...c,chosen:checked}))??null);}
  toggle(id:string){this.candidates.update(all=>all?.map(c=>c.asset.id===id?{...c,chosen:!c.chosen}:c)??null);}
  chosen=computed(()=>this.candidates()?.filter(c=>c.chosen)??[]);
  bytes=computed(()=>this.chosen().reduce((n,c)=>n+c.asset.bytes,0));
  restriction(a:Asset){
    const limit=formats.limit(a.path);
    return !limit?'Unsupported file type':a.bytes>limit?'Over '+fileSize(limit):'';
  }
  restricted=computed(()=>this.chosen().some(c=>this.restriction(c.asset)));
  replacements=computed(()=>this.chosen().filter(c=>c.old?.entry.file||c.old?.deviceFile).length);
  commit(includeFiles:boolean){
    const selected=this.chosen(),project=this.project();
    if(!selected.length||includeFiles&&this.restricted())return;
    if(includeFiles&&this.replacements()&&!window.confirm('Replace '+this.replacements()+' saved copies in “'+this.title()+'” with the current files? Your originals stay in place.'))return;
    void this.run('Saving…',async store=>{
      const failed:string[]=[];
      for(const [i,c] of selected.entries()){
        if(c.scope!==store||c.project!==project||this.project()!==project||store!==this.store())throw Error('Project changed. Review again.');
        this.activity.set('Saving '+(i+1)+' / '+selected.length);
        try{
          this.check(c);
          const entry=await this.details(c);
          this.check(c);
          let file:File|undefined;
          if(includeFiles){
            const response=await fetch(this.resolve()(c.asset.id,String(c.asset.version??c.asset.mtime)));
            if(!response.ok)throw Error('File unavailable.');
            file=new File([await response.blob()],c.asset.path.split('/').pop()!);
            if(file.size!==c.asset.bytes)throw Error('File changed. Refresh before retrying.');
          }
          this.check(c);
          await store.save(entry,file,binding(project,c.asset.id),c.old?.token);
          this.pick(entry.id);
        }catch(e){failed.push(displayName(c.asset)+' · '+(e as Error).message);}
      }
      this.candidates.set(null);
      this.problem.set(failed.join(' · '));
      this.notice.set((selected.length-failed.length)+(includeFiles?' copied':' saved as details only')+(store.cloud?'. Private Cloud sync runs in the background.':' on this device.'));
    });
  }
  private nextImport=0;
  importRows=linkedSignal(()=>{this.store();return [] as ImportResult[];});
  importSummary=computed(()=>{
    const rows=this.importRows(),counts=new Map<ImportResult['state'],number>();
    for(const row of rows)counts.set(row.state,(counts.get(row.state)??0)+1);
    return [...counts].map(([state,n])=>n+' '+state.toLowerCase()).join(' · ');
  });
  cancelled(){this.notice.set('Import canceled. No files copied.');}
  private record(result:ImportResult){
    this.importRows.update(rows=>rows.some(row=>row.id===result.id)?
      rows.map(row=>row.id===result.id?result:row):[...rows,result]);
  }
  import(input:HTMLInputElement,retry?:ImportResult){
    const files=Array.from(input.files||[]);input.value='';
    if(this.activity())return;
    if(!files.length||!window.confirm('Copy '+files.length+' '+(files.length===1?'file':'files')+' ('+fileSize(files.reduce((n,f)=>n+f.size,0))+') to '+(this.store().cloud?'private Cloud storage':'this device')+' for “'+this.title()+'”? Originals stay in place.')){
      this.cancelled();return;
    }
    // Keep unresolved rows when importing more files. Retrying never overwrites a saved asset.
    const pending=this.importRows().filter(row=>row.state==='Failed'||row.state==='Duplicate');
    if(!retry)this.importRows.set(pending);
    void this.run('Adding files…',async store=>{
      for(const file of files){
        if(store!==this.store()||!this.sheet().nativeElement.open)break;
        const matches=this.importRows().filter(row=>row.name===file.name&&row.state==='Failed');
        const id=retry?.id??(matches.length===1?matches[0].id:++this.nextImport);
        const name=file.name;
        try{
          let duplicate=false;
          const row=await store.import(file,(existing,copy)=>{
            if(store!==this.store()||!this.sheet().nativeElement.open)return;
            duplicate=true;
            this.duplicates.update(list=>[...list,{store,existing,copy,id}]);
            this.record({id,name,state:'Duplicate',detail:'Matches '+existing.entry.name});
          });
          if(store!==this.store())return;
          if(!duplicate)this.record({id,name,state:'Saved',detail:retry&&retry.name!==name?'Instead of '+retry.name:undefined});
          this.pick(row.entry.id);
        }catch(e){
          if(store!==this.store())return;
          this.record({id,name,state:'Failed',detail:(e as Error).message});
        }
      }
      if(store!==this.store())return;
      if(!retry&&!pending.length&&this.importRows().length===files.length&&this.importRows().every(row=>row.state==='Saved')){
        this.notice.set(this.importSummary()+(store.cloud?'':' on this device.'));
        this.importRows.set([]);
      }
      this.query.set('');this.collection.set('');this.filter.set('');
    });
  }
  resolveDuplicate(another:boolean){
    const item=this.duplicates()[0];
    if(!item||this.activity())return;
    void this.run('Checking copy…',async store=>{
      if(item.store!==store||store.cloud||store.rows().get(item.existing.entry.id)?.token!==item.existing.token){
        this.duplicates.set([]);
        this.importRows.update(rows=>rows.filter(row=>row.state!=='Duplicate'));
        throw Error('Project assets changed. Choose the file again.');
      }
      const row=another?await store.import(item.copy):item.existing;
      if(store!==this.store())return;
      this.record({id:item.id,name:item.copy.name,state:another?'Saved':'Kept existing',detail:another?'Separate copy':item.existing.entry.name});
      this.duplicates.update(list=>list.slice(1));
      this.pick(row.entry.id);
      this.notice.set(another?'Added a separate local copy.':'Kept the existing copy and its tags.');
    });
  }
  studio(id:string){
    const item=this.library.items().find(i=>i.id===id);
    if(!item)return;
    if(!this.store().cloud&&!window.confirm('Copy “'+item.title+'” into “'+this.title()+'” on this device? The Studio original will stay in place.'))return;
    if(this.store().cloud&&!window.confirm('Copy “'+item.title+'” to the private Cloud project “'+this.title()+'”?\n\nThis includes any recording, video, microphone audio and notes. A separate version will upload now or when you reconnect. Removing the Studio take will not remove the Cloud copy.'))return;
    void this.run('Saving a copy…',async store=>{
      const row=await store.import(packStudio(item));
      this.query.set('');this.collection.set('');this.filter.set('');this.pick(row.entry.id);
    });
  }
  edit(row:Cached,tags:string,groups:string,review:string,note:string){
    void this.run('Saving details…',async store=>{
      const labels=[...new Set(tags.split(',').map(t=>clean(t,80)).filter(Boolean))];
      const collections=[...new Set(groups.split(',').map(t=>clean(t,80)).filter(Boolean))];
      if(labels.length>40||collections.length>40)throw Error('Choose up to 40 tags and 40 collections.');
      const id=row.entry.id,text=clean(note,600),draft=store.notes.records().get(id);
      const replaced=this.restored===draft;
      try{
        await store.save({...row.entry,tags:labels,collections,review:review as Entry['review'],note:text},undefined,row.binding,row.token);
      }catch(error){
        if(text!==row.entry.note)store.notes.remember(id,row.token,note);
        throw error;
      }
      if(draft&&(replaced||text===clean(draft.text,600)))store.notes.forget(id,draft);
      if(store!==this.store())return;
      // A filtered result can be active without being the last explicitly selected row.
      if(this.editing()===row)this.editing.set(null);
      if(id!==this.current()?.saved?.entry.id)return;
      this.restored=undefined;this.discardNote.set(false);
      this.notice.set('Details saved.');this.history.set([]);
    });
  }
  evict(preview:ReturnType<ProjectFiles['downloads']>){
    void this.run('Clearing downloads…',async store=>{
      const {rows,bytes}=await store.clearCachedFiles(preview);
      const names=rows.slice(0,3).map(r=>r.entry.name).join(', ')+(rows.length>3?' and '+(rows.length-3)+' more':'');
      this.notice.set('Cleared '+rows.length+' download'+(rows.length===1?'':'s')+' · '+fileSize(bytes)+' · '+names+
        '. Cloud files and pending edits kept. Open online to download again.');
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
    const other=row.conflict,selection=this.selection();
    if(!other)return;
    void this.run('Resolving…',async store=>{
      const copy=await store.resolve(row,keep);
      if(store!==this.store())return;
      if(this.editing()?.entry.id===row.entry.id)this.editing.set(null);
      if(!this.sheet().nativeElement.open||selection!==this.selection())return;
      if(!this.rows().some(item=>item.saved?.entry.id===row.entry.id)){
        this.query.set('');this.collection.set('');this.filter.set('');
      }
      this.pick(row.entry.id);
      this.resolution.set({mine:row.entry,other,copy});
    });
  }
  versions(row:Cached,before=0){
    void this.run('Reading history…',async store=>{
      const page=await store.history(row.entry.id,before);
      if(store!==this.store()||this.current()?.saved?.entry.id!==row.entry.id)return;
      this.history.set([...(before?this.history():[]),...page.entries]);this.before.set(page.after);
    });
  }
  restore(row:Cached,version:Saved){
    void this.run('Restoring…',async store=>{await store.restore(row,version);this.history.set([]);});
  }
  open(row:Cached,download=false,place=false){
    this.player.transport.stop();
    void this.run('Opening…',async store=>{
      const file=row.entry.file?await store.file(row):row.deviceFile!;
      if(place){
        if(store===this.store()&&this.canImport()&&store.rows().get(row.entry.id)?.token===row.token)
          this.place.emit({action:'import',title:file.name.replace(/\.glb$/i,''),key:'library:'+row.entry.id,version:row.version||1,file});
      }else if(download)downloadFile(file,file.name);
      else if(store===this.store())this.opened.emit({row,file});
    });
  }
}
