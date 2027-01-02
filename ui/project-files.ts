import {NoteDrafts} from './note-drafts';
import {computed,signal} from '@angular/core';
import {memberRequest,liveConnected} from './pilot';
import {category,uploadFile,validateFile} from './asset-transfer';
import {checkEdit} from './continuity';
import {fingerprint} from './reuse';
import type {Asset} from './findings';

type Content={name:string;size:number;parts:string[]};
export type Entry={
  id:string;name:string;kind:'model'|'sound'|'animation'|'rig'|'image'|'source';
  tags:string[];collections?:string[];note:string;review:''|'review'|'keep'|'replace';source:'studio'|'game'|'foundation'|'import';
  uses:number;size:number;facts?:Asset['facts'];preview?:string;file?:Content;model?:string;stamp?:string;
};
export type Saved=Entry&{version:number;updated:number;nonce:string};
type Change={base:number;nonce:string;entry:Entry};
export type Cached={savedAt?:number;deviceFile?:File;paused?:boolean;entry:Entry;version:number;pending?:Change;send?:boolean;conflict?:Saved;binding?:string;studio?:string;file?:File;token:string};
type Totals={stored:number;capacity:number;upload:number;download:number;transfer:number};
const block=2097152;
function base64(data:Uint8Array){
  let raw='';
  for(let i=0;i<data.length;i+=8192)raw+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(raw);
}
export async function content(file:File):Promise<Content>{
  const parts=[];
  for(let i=0;i<file.size;i+=block){
    parts.push(await fingerprint(new Uint8Array(await file.slice(i,i+block).arrayBuffer())));
  }
  return {name:file.name,size:file.size,parts};
}
export const identifier=(value:string)=>fingerprint(new TextEncoder().encode(value));
export const clean=(name:string,max=160)=>name.replace(/[\p{Cc}\p{Cs}]/gu,' ').trim().slice(0,max);
export async function prepare(file:File){
  file=await uploadFileOrSource(file);
  if(!file.size||file.size>32*block||file.name.length>160||/[\\/\p{Cc}\p{Cs}]/u.test(file.name))
    throw Error('Choose an asset up to 64 MiB with a short filename.');
  // A file picker may give us a mutable disk-backed file. Freeze the
  // selected bytes before persisting, validating or retrying an upload.
  file=new File([await file.arrayBuffer()],file.name,{type:file.type,lastModified:file.lastModified});
  if(/\.blend$/i.test(file.name))await checkEdit(file);
  else await validateFile(file);
  return file;
}
const uploadFileOrSource=(file:File)=>/\.blend$/i.test(file.name)?file:uploadFile(file);
export function fromFile(file:File,id=crypto.randomUUID() as string):Entry{
  const kind=category(file.name);
  return {id,name:file.name,kind:/\.blend$/i.test(file.name)?'source':/\.(png|jpe?g|webp)$/i.test(file.name)?'image':
    kind==='plan'?'rig':kind,tags:[],note:'',review:'',source:'import',uses:0,size:file.size};
}
function unpack(saved:Saved){
  const {version,nonce,updated,...entry}=saved;
  return entry;
}
const equalFile=(a?:Content,b?:Content)=>!!a&&!!b&&a.size===b.size&&a.name===b.name&&a.parts.join()===b.parts.join();
function result<T>(req:IDBRequest<T>){
  return new Promise<T>((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
}
let database:Promise<IDBDatabase>|undefined;
function db(){
  if(!database){
    const request=indexedDB.open('pd-project-files-v1',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('assets');
    database=result(request).catch(error=>{database=undefined;throw error;});
  }
  return database;
}

// Read cached labels for Home without instantiating a sync client, migrating
// rows, reading file contents or opening an inactive project.
export async function homeFiles(owner:string,key:string){
  const scope=[owner,key];
  const range=IDBKeyRange.bound(scope,[...scope,[]]);
  const store=(await db()).transaction('assets','readonly').objectStore('assets');
  const rows:Cached[]=await result(store.getAll(range));
  const pending=rows.filter(row=>row.pending);
  const conflict=pending.find(row=>row.conflict);
  const items=rows.filter(r=>r.entry.source!=='foundation')
    .sort((a,b)=>(b.savedAt||0)-(a.savedAt||0)).slice(0,4)
    .map(({entry,savedAt})=>({id:entry.id,name:entry.name,kind:entry.kind,at:savedAt||0}));
  return {key,items,pending:pending.length,conflict:conflict?.entry.id,first:pending[0]?.entry.id};
}

// Owned by one verified account and one stable project. Bindings stay in
// IndexedDB. Only the allowlisted Entry crosses the workspace boundary.
export class ProjectFiles{
  readonly notes:NoteDrafts;
  rows=signal(new Map<string,Cached>());
  recoverableNote=computed(()=>{
    for(const id of this.notes.records().keys()){
      const row=this.rows().get(id);
      if(row)return row;
    }
    return undefined;
  });
  ready=signal(false);
  problem=signal('');
  progress=signal('');
  totals=signal<Totals|null>(null);
  pending=computed(()=>[...this.rows().values()].filter(x=>x.pending));
  conflicts=computed(()=>this.pending().filter(x=>x.conflict));
  offline=signal(false);
  transferStatus=computed(()=>{
    const pending=this.pending(),paused=pending.filter(r=>r.paused).length;
    if(this.conflicts().length)return 'Resolve changes before syncing';
    if(this.offline())return pending.length?'Offline · Saved here · '+pending.length+' pending':'Offline · Cloud unavailable';
    if(this.problem())return 'Sync paused · Check changes';
    if(this.progress())return this.progress();
    if(paused)return paused+' paused · Saved on this device';
    if(pending.length)return pending.length+' pending · Saved on this device';
    if(!this.ready()||!this.lastChecked())return 'Checking asset sync…';
    if(this.notes.records().size)return 'Unsaved review · Check drafts';
    return 'Asset changes saved · Safe to close library';
  });
  status=computed(()=>this.offline()?'Offline':this.progress()||(this.conflicts().length?'Resolve changes':this.problem()?'Sync paused':
    !this.cloud?'Local':this.pending().length?this.pending().length+' pending':this.revision?(liveConnected()?'Live':'Synced'):'Connecting'));
  lastChecked=signal('');
  displayStatus=computed(()=>this.status()==='Synced'&&this.lastChecked()?'Checked '+this.lastChecked():this.status());
  private revision='';
  private scope:string[];
  private stopped=false;
  private work:Promise<unknown>=Promise.resolve();
  private clock?:number;
  private lastRead=0;
  private again=false;
  changed(){
    if(this.refreshing)this.again=true;
    else this.refresh();
  }
  private delay=0;
  private refreshing=false;
  private next=0;
  constructor(readonly owner:string,readonly key:string,readonly cloud:boolean,
    private request=memberRequest){
    this.scope=[owner,key];
    this.notes=new NoteDrafts(owner,key);
  }
  private enqueue<T>(job:()=>Promise<T>){
    const run=this.work.then(job);
    this.work=run.catch(()=>{});
    return run;
  }
  private stored=async()=>{
    const range=IDBKeyRange.bound(this.scope,[...this.scope,[]]);
    const list:Cached[]=await result((await db()).transaction('assets').objectStore('assets').getAll(range));
    this.rows.set(new Map(list.map(r=>[r.entry.id,r])));
    // Old clients queued even subsequently removed recordings. Retire those
    // project transfers on both foreground and background resume. Leave the
    // original Studio library and any previously committed cloud version alone.
    if(this.cloud){
      const stale=list.filter(r=>r.studio&&r.pending&&r.send&&r.pending.entry.source==='studio'&&
        ['sound','animation'].includes(r.pending.entry.kind));
      if(stale.length){
        const tx=(await db()).transaction('assets','readwrite'),store=tx.objectStore('assets');
        await new Promise<void>((ok,no)=>{
          tx.oncomplete=()=>ok();tx.onabort=()=>no(Error('Reopen this project to check pending work.'));
          for(const row of stale){
            const key=[...this.scope,row.entry.id],check=store.get(key);
            check.onsuccess=()=>{
              if(check.result?.token!==row.token){tx.abort();return;}
              store.delete(key);
            };
          }
        });
        this.revision='';
        this.rows.update(current=>{
          const next=new Map(current);
          for(const row of stale)next.delete(row.entry.id);
          return next;
        });
      }
    }
  };
  private write=async(changes:Cached[])=>{
    if(!changes.length)return;
    const tx=(await db()).transaction('assets','readwrite'),store=tx.objectStore('assets');
    await new Promise<void>((ok,no)=>{
      tx.oncomplete=()=>ok();
      tx.onabort=()=>no(Error('This project changed in another window or storage is full. Refresh before retrying.'));
      for(const row of changes){
        const key=[...this.scope,row.entry.id],check=store.get(key);
        check.onsuccess=()=>{
          if(check.result?.token!==this.rows().get(row.entry.id)?.token){tx.abort();return;}
          store.put(row,key);
        };
      }
    });
    this.rows.update(current=>{
      const map=new Map(current);
      for(const row of changes)map.set(row.entry.id,row);
      return map;
    });
  };
  private call=async(action:string,payload:object)=>{
    // Stay below the hosted API's two requests/sec sustained rate.
    const pause=this.next-Date.now();
    if(pause>0)await new Promise(resolve=>setTimeout(resolve,pause));
    if(this.stopped)throw Error('Project closed. Pending work will resume when reopened.');
    for(let attempt=0;;attempt++){
      this.next=Date.now()+550;
      try{return await this.request({op:'projectSync',action,key:this.key,...payload});}
      catch(error){
        // Retry just the throttled block, never a provider or billing operation.
        if(!(error instanceof Error)||error.message!=='Project transfer throttled.'||attempt>=4)throw error;
        await new Promise(resolve=>setTimeout(resolve,700*2**attempt+Math.random()*500));
        if(this.stopped||!navigator.onLine)throw Error('Transfer paused. Open this project online to resume.');
      }
    }
  };
  // Cloud downloads can be evicted without losing local drafts or originals.
  downloads=computed(()=>{
    const rows=[...this.rows().values()].filter(r=>this.cloud&&r.version&&!r.pending&&r.file);
    return {rows,bytes:rows.reduce((sum,r)=>sum+r.file!.size,0)};
  });
  async clearDownloads(){
    return (await this.clearCachedFiles()).rows.length;
  }
  clearCachedFiles(preview=this.downloads()){
    return this.enqueue(async()=>{
      // A refresh can rehydrate unchanged rows while this operation waits.
      const current=this.downloads(),tokens=new Map(preview.rows.map(r=>[r.entry.id,r.token]));
      if(current.rows.length!==tokens.size||current.bytes!==preview.bytes||
         current.rows.some(r=>tokens.get(r.entry.id)!==r.token)){
        throw Error('Downloads changed. Check the list and try again.');
      }
      if(current.rows.length)await this.write(current.rows.map(r=>({...r,file:undefined})));
      return preview;
    });
  }
  pause(row:Cached){
    return this.enqueue(async()=>{
      const current=this.rows().get(row.entry.id);
      if(!current?.pending||row.token!==current.token)throw Error('Refresh to check the latest changes.');
      await this.write([{...current,paused:!current.paused,token:crypto.randomUUID()}]);this.schedule();
    });
  }
  // The device artwork shelf is separate from every project, including local
  // projects. A stale confirmation cannot delete a replacement from another tab.
  static readonly artworkShelf='@foundation-library';
  static async removeArtwork(owner:string,id:string,token:string){
    const tx=(await db()).transaction('assets','readwrite'),store=tx.objectStore('assets');
    const key=[owner,ProjectFiles.artworkShelf,id];
    await new Promise<void>((ok,no)=>{
      tx.oncomplete=()=>ok();
      tx.onabort=()=>no(Error('This copy changed or could not be removed. Reopen the library and try again.'));
      const check=store.get(key);
      check.onsuccess=()=>{
        const row:Cached|undefined=check.result;
        if(!row||!token||row.token!==token||row.entry.id!==id||row.entry.kind!=='image'||row.pending){tx.abort();return;}
        store.delete(key);
      };
    });
  }
  static async remove(owner:string,keys:string[]){
    if(!keys.length)return;
    const tx=(await db()).transaction('assets','readwrite'),store=tx.objectStore('assets');
    await new Promise<void>((ok,no)=>{
      tx.oncomplete=()=>ok();tx.onabort=()=>no(tx.error);
      for(const key of keys){
        const cursor=store.openCursor(IDBKeyRange.bound([owner,key],[owner,key,[]]));
        cursor.onsuccess=()=>{
          const c=cursor.result;
          if(!c)return;
          const row=c.value as Cached;
          // A deletion from a different device cannot discard unsent work.
          if(row.version&&!row.pending&&!row.deviceFile)c.delete();
          c.continue();
        };
      }
    });
    for(const key of keys)new NoteDrafts(owner,key).clear();
  }
  // A fast project switch or restart can interrupt a queued upload. Only
  // resume for the verified owner's still-available Cloud project IDs.
  // Read the existing device cache without subscribing or starting background uploads.
  async cached(){
    await this.enqueue(this.stored);
    return [...this.rows().values()];
  }
  // A viewer can open alongside project sync. Fetch a snapshot without
  // starting a second sync writer or pushing pending edits as a side effect.
  async browse(){
    const rows=new Map(this.rows());
    if(!this.cloud)return rows;
    let after='';
    do{
      const page=await this.call('list',{after,since:''});
      for(const entry of page.entries as Saved[]){
        const old=rows.get(entry.id);
        if(!old||(!old.pending&&old.version<entry.version))
          rows.set(entry.id,{...this.received(entry,old),token:''});
      }
      after=page.after;
    }while(after);
    return rows;
  }
  async resumePending(allowed:()=>boolean){
    try{
      await this.stored();
      if(allowed()&&this.pending().some(r=>!r.paused&&!r.conflict)){
        this.ready.set(true);
        await this.flush();
      }
    }finally{this.close();}
  }
  async open(){
    await this.enqueue(this.stored);
    if(this.stopped)return;
    this.notes.load();
    this.ready.set(true);
    if(this.cloud){
      this.clock=window.setInterval(()=>{
        if(!document.hidden&&(!liveConnected()||this.problem()||Date.now()-this.lastRead>=600000))this.refresh();
      },45000);
      this.offline.set(!navigator.onLine);
      window.addEventListener('online',this.connection);
      window.addEventListener('offline',this.connection);
      document.addEventListener('visibilitychange',this.visible);
      window.addEventListener('focus',this.refocus);
      this.refresh();
    }
  }
  private connection=()=>{
    this.offline.set(!navigator.onLine);
    if(!this.offline())this.changed();
  };
  private visible=()=>{if(!document.hidden)this.refresh();};
  private refocus=()=>{
    if(!document.hidden&&!liveConnected()&&Date.now()-this.lastRead>2500)this.refresh();
  };
  close(){
    this.stopped=true;clearTimeout(this.delay);clearInterval(this.clock);
    window.removeEventListener('focus',this.refocus);
    window.removeEventListener('online',this.connection);window.removeEventListener('offline',this.connection);
    document.removeEventListener('visibilitychange',this.visible);
  }
  private schedule(){
    if(!this.cloud||this.stopped)return;
    clearTimeout(this.delay);this.delay=window.setTimeout(()=>this.changed(),550);
  }
  save(entry:Entry,file?:File,binding?:string,expected?:string,studio?:string){
    return this.enqueue(async()=>{
      const old=this.rows().get(entry.id);
      if(expected&&old?.token!==expected)throw Error('The asset changed. Reopen it before editing.');
      if(old?.conflict)throw Error('Resolve the existing conflict first.');
      if(file){
        file=await prepare(file);
        entry={...entry,file:await content(file),size:file.size};
      }
      const nonce=crypto.randomUUID(),version=old?.version||0;
      // Changing tags after promotion cannot opt a pre-existing Local file
      // into upload. Keep its bytes separate until an explicit file save.
      const privateCopy=this.cloud&&!file&&!version&&!old?.pending&&old?.file;
      if(privateCopy)entry={...entry,file:undefined};
      const row:Cached={entry,version,savedAt:Date.now(),binding:binding??old?.binding,token:nonce,
        deviceFile:file?undefined:privateCopy||old?.deviceFile,
        studio:studio??(equalFile(entry.file,old?.entry.file)?old?.studio:undefined),
        send:!!file||!!(entry.file&&old?.send),file:file??(equalFile(entry.file,old?.entry.file)?old?.file:undefined),
        pending:this.cloud?{base:version,nonce,entry}:undefined};
      await this.write([row]);this.schedule();
      return row;
    });
  }
  async import(file:File,duplicate?:(existing:Cached,copy:File)=>void){
    file=await uploadFileOrSource(file);
    if(!this.cloud&&duplicate){
      const candidates=[...this.rows().values()].filter(r=>r.file&&r.entry.file?.size===file.size);
      if(candidates.length){
        file=await prepare(file);
        const {parts}=await content(file);
        const match=candidates.find(r=>r.entry.file!.parts.join()===parts.join()&&this.rows().get(r.entry.id)===r);
        if(match){duplicate(match,file);return match;}
      }
    }
    return this.save(fromFile(file),file);
  }
  async file(row:Cached){
    if(row.file)return row.file;
    return this.enqueue(async()=>{
      const file=row.entry.file;
      if(!file)throw Error('Use the device with the original file to keep a cloud copy.');
      const buffers:BlobPart[]=[];
      try{
        for(const [i,hash] of file.parts.entries()){
          this.progress.set('Downloading '+(i+1)+'/'+file.parts.length);
          const data=await this.call('get',{hash});
          const bytes=Uint8Array.from(atob(data.bytes),c=>c.charCodeAt(0));
          if(await fingerprint(bytes)!==hash)throw Error('File integrity check failed.');
          buffers.push(bytes);
        }
        const copy=await prepare(new File(buffers,file.name));
        if(copy.size!==file.size)throw Error('Incomplete file.');
        if(row.token&&this.rows().get(row.entry.id)?.token===row.token)
          await this.write([{...row,file:copy}]);
        return copy;
      }finally{this.progress.set('');}
    });
  }
  history(id:string,before=0):Promise<{entries:Saved[];after:number|null}>{
    return this.enqueue(()=>this.call('history',{id,before}));
  }
  restore(row:Cached,saved:Saved){
    if(saved.id!==row.entry.id)throw Error('Choose a version of this asset.');
    return this.save(unpack(saved),undefined,row.binding,row.token);
  }
  resolve(row:Cached,keep:boolean){
    return this.enqueue(async()=>{
      if(!row.conflict||row.token!==this.rows().get(row.entry.id)?.token)throw Error('Reopen the latest conflict.');
      const version=row.conflict.version,nonce=crypto.randomUUID();
      // Both choices retain the remote revision in history. Keep an independent
      // local draft too when the member chooses the other device's changes.
      const next:Cached=keep?{...row,version,token:nonce,conflict:undefined,pending:{nonce,base:version,entry:row.entry}}:
        this.received(row.conflict,row);
      const copies:Cached[]=[next];
      if(!keep){
        const id=crypto.randomUUID();
        copies.push({entry:{...row.entry,id,name:clean('Recovered · '+row.entry.name)},version:0,
          file:row.file,token:crypto.randomUUID()});
      }
      await this.write(copies);this.schedule();
      return copies[1]?.entry;
    });
  }
  private received(saved:Saved,old?:Cached):Cached{
    return {entry:unpack(saved),version:saved.version,savedAt:saved.updated,token:crypto.randomUUID(),binding:old?.binding,deviceFile:old?.deviceFile,
      studio:equalFile(saved.file,old?.entry.file)?old?.studio:undefined,
      file:equalFile(saved.file,old?.entry.file)?old?.file:undefined};
  }
  private async push(){
    while(!this.stopped){
      const batch:Cached[]=[];
      let size=256;
      for(const row of this.pending()){
        if(row.conflict||row.paused)continue;
        size+=new TextEncoder().encode(JSON.stringify(row.pending)).length+1;
        if(size>97500||batch.length===8)break;
        batch.push(row);
      }
      if(!batch.length)return;
      for(const row of batch){
        const file=row.file,parts=row.entry.file?.parts;
        if(!file||!parts||!row.pending||!row.send)continue;
        for(const [i,hash] of parts.entries()){
          this.progress.set('Saving '+row.entry.name+' · '+(i+1)+'/'+parts.length);
          const bytes=new Uint8Array(await file.slice(i*block,(i+1)*block).arrayBuffer());
          if(await fingerprint(bytes)!==hash)throw Error('Local file changed. Choose it again.');
          await this.call('put',{hash,bytes:base64(bytes)});
        }
      }
      this.progress.set('Syncing '+this.pending().length+' changes');
      const reply=await this.call('commit',{changes:batch.map(r=>r.pending)});
      if(reply.conflict){
        const old=this.rows().get(reply.id)!;
        await this.write([{...old,token:crypto.randomUUID(),conflict:reply.conflict}]);
      }else{
        if(!reply.entries?.length)throw Error('Could not confirm sync.');
        await this.write(reply.entries.map((saved:Saved)=>this.received(saved,this.rows().get(saved.id))));
      }
    }
  }
  async flush(){
    await this.work;
    this.refresh();
    await this.work;
    if(this.problem()||this.pending().some(r=>!r.paused))throw Error(this.problem()||'Sync pending. Open this project to resume.');
  }
  refresh=()=>{
    if(!this.ready()||this.refreshing||this.stopped)return;
    this.refreshing=true;this.lastRead=Date.now();
    void this.enqueue(async()=>{
      this.problem.set('');
      await this.stored();
      if(!this.cloud)return;
      if(!navigator.onLine)throw Error('Offline. Work saved here will sync when you reconnect.');
      try{await this.push();}
      catch(error){
        if(this.stopped)throw error;
        this.problem.set((error as Error).message||'Upload paused. Retry when connected.');
      }
      let after='',first='';
      do{
        this.progress.set('Checking for changes');
        const page=await this.call('list',{after,since:this.revision});
        this.totals.set(page.totals);
        if(page.unchanged)break;
        if(!first)first=page.revision;
        const changes:Cached[]=[];
        for(const saved of page.entries as Saved[]){
          const old=this.rows().get(saved.id);
          if(!old||old.version<saved.version&&(!old.pending||old.pending.nonce===saved.nonce))changes.push(this.received(saved,old));
          else if(old.pending&&old.version<saved.version&&old.conflict?.version!==saved.version)changes.push({...old,conflict:saved,token:crypto.randomUUID()});
        }
        await this.write(changes);
        after=page.after;
      }while(after);
      if(first)this.revision=first;
      this.lastChecked.set(new Date().toLocaleTimeString());
    }).catch(error=>this.problem.set(error.message||'Could not sync. Retry when connected.'))
      .finally(()=>{
        this.refreshing=false;this.progress.set('');
        if(this.again){this.again=false;this.refresh();}
      });
  };
}
