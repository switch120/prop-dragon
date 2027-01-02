import {checkEdit,download,empty,linked,upload,type Extras,type Turn} from './continuity';
import {unpackStudio} from './asset-transfer';
import type {CreationRef,Revision} from './revisions';
type Session={writeId?:string;revision?:Revision;key:string;base:number;stamp:string;changed:boolean;extras:Extras;managed:string[]};
const stamp=(items:StudioItem[])=>items.map(i=>i.id+':'+i.updated).sort().join('|');
import {Injectable, signal} from '@angular/core';

export type StudioKind='animation'|'rig'|'sound'|'model';
export type StudioInput={
  cloudAttachment?:boolean;id?:string;kind:StudioKind;title:string;notes:string;modelId?:string;blob?:Blob;filename?:string;meta?:Record<string,unknown>;
};
export type StudioItem=StudioInput & {id:string;project:string;updated:number};
export interface CreditDraft {
  starterCredit?:import('./collection').StarterCredit;
  id:string; title:string; signature:string; rights:string; license:string;
  components:{title:string;kind:StudioKind;version:string}[];
  notes:string; updated:number; allowReuse:boolean;
}
type Scope={owner:string;project:string};
type Collection='items'|'drafts';

// Blobs are stored by structured clone. Never serialize recordings into preferences or send them to the project API.
@Injectable({providedIn:'root'})
export class StudioLibrary {
  private db?:Promise<IDBDatabase>;
  private scope?:Scope;
  // Only a key, never a recording. Reset on every account or project change.
  readonly soundChoice=signal('');
  private creditProject='';
  private sharedCredits=new Set<string>();
  items=signal<StudioItem[]>([]);
  drafts=signal<CreditDraft[]>([]);
  problem=signal('');
  ready=signal(false);
  private sessions=signal(new Map<string,Session>());
  private active=new Map<string,object>();
  loading=signal(new Set<string>());
  errors=signal(new Map<string,string>());
  currentScope(){return this.scope;}
  // A fresh Studio instance can retry work even before the model is selected.
  savedSessions(){return this.sessions();}
  session(id:string){return this.sessions().get(id);}
  // Model history is a second upload path independent of project files.
  // Keep explicit attachments and previously acknowledged versions. Never
  // infer consent from a model binding or an unsynced pre-beta draft.
  private included(item:StudioItem,id:string){
    if(item.kind!=='animation'&&item.kind!=='sound')return true;
    return item.cloudAttachment??!!this.session(id)?.stamp.split('|').includes(item.id+':'+item.updated);
  }
  isAttachment(item:StudioItem){return !!item.modelId&&this.included(item,item.modelId);}
  linked(id:string){return linked(this.items().filter(item=>this.included(item,id)),id);}
  private stamp(id:string){return stamp(this.linked(id));}
  dirty(id:string){
    const s=this.session(id);
    return !!s?.changed||this.stamp(id)!==(s?.stamp??'');
  }
  check(id:string){
    const s=this.session(id),scope=this.scope;
    const verify=()=>{
      if(!s||scope!==this.scope||this.session(id)?.extras!==s.extras||this.loading().has(id)||this.errors().has(id))
        throw Error('Wait for this version to finish loading, then try again.');
    };
    verify();return verify;
  }
  // Check and derive each replacement after earlier writes for this model
  // have committed to IndexedDB and updated the in-memory session.
  private writes=new Map<string,Promise<void>>();
  private async write(id:string,next:Session|(()=>Session),add:StudioItem[],remove:StudioItem[],guard:()=>void){
    const previous=this.writes.get(id)??Promise.resolve();
    const pending=previous.catch(()=>{}).then(async()=>{
      const db=await this.database(),scope=this.scope!;
      guard();
      const prior=this.session(id),key='@work:'+id;
      const session={...(typeof next==='function'?next():next),writeId:crypto.randomUUID()};
      const gone=new Set(remove.map(i=>i.id));
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('items','readwrite'),store=tx.objectStore('items');
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(Error('Could not save locally. Check available disk space.'));
        // Another tab can write the same scope. Compare inside the transaction
        // before changing either the attachments or the session record.
        const read=store.get([scope.owner,scope.project,key]);
        read.onsuccess=()=>{
          try{
            const stored=read.result?.value;
            if(!!stored!==!!prior||stored?.writeId!==prior?.writeId)
              throw Error('This model changed in another window. Reload before editing.');
            guard();
            for(const id of gone)store.delete([scope.owner,scope.project,id]);
            for(const value of add)store.put({...scope,id:value.id,value});
            store.put({...scope,id:key,value:{...session,id:key}});
          }catch(e){tx.abort();reject(e);}
        };
      });
      if(scope!==this.scope)return;
      this.items.update(all=>[...add,...all.filter(i=>!gone.has(i.id))]);
      this.sessions.update(map=>new Map(map).set(id,session));
    });
    this.writes.set(id,pending);
    try{await pending;}
    finally{if(this.writes.get(id)===pending)this.writes.delete(id);}
  }
  private edit(id:string,update:(s:Session)=>Session,add:StudioItem[]=[]){
    const scope=this.scope,prior=this.session(id);
    return this.write(id,()=>update(this.session(id)!),add,[],()=>{
      this.check(id);
      if(this.scope!==scope||!prior||this.session(id)?.key!==prior.key||this.session(id)?.base!==prior.base)
        throw Error('Workspace changed. Reopen My Creations.');
    });
  }
  async hydrate(id:string,c:CreationRef,force=false){
    const scope=this.scope,prior=this.session(id),base=c.revision.version;
    if(!scope||!this.ready())return;
    if(!force&&prior?.key===c.key&&prior.base>=base&&!this.errors().has(id)){
      if(prior.base===base&&!prior.revision){
        // Upgrade pre-autosync sessions so a queued edit can resume on startup.
        try{
          await this.write(id,{...prior,revision:c.revision},[],[],()=>{
            if(this.scope!==scope||this.session(id)!==prior)throw Error();
          });
        }catch{if(this.scope===scope)this.problem.set('Unable to store this version locally. Reopen the model.');}
      }
      return;
    }
    const token={},before=this.stamp(id);
    this.active.set(id,token);
    this.loading.update(set=>new Set(set).add(id));
    const verify=()=>{
      if(scope!==this.scope||this.active.get(id)!==token||before!==this.stamp(id)||prior!==this.session(id))
        throw Error('Work changed while opening this version. Reopen it to try again.');
    };
    try{
      if(!force&&this.dirty(id)&&(prior||c.revision.work))
        throw Error('This device has unsaved work from an earlier version. Discard it to load the cloud copy.');
      const session={key:c.key,base,revision:c.revision,stamp:'',extras:empty(),changed:false,managed:[] as string[]};
      if(!force&&prior?.revision&&prior.key===c.key&&
          JSON.stringify(prior.revision.work?.hashes)===JSON.stringify(c.revision.work?.hashes)){
        await this.write(id,{...prior,base,revision:c.revision},[],[],verify);
      }else if(!prior&&!force&&!c.revision.work){
        await this.write(id,session,[],[],verify);
      }else{
        const {items,extras}=c.revision.work?await download(c.key,c.revision.work,scope.project,id,verify):{items:[],extras:empty()};
        for(const item of items)item.cloudAttachment=true;
        const remove=this.items().filter(i=>i.modelId===id&&i.kind!=='model'&&this.included(i,id)||prior?.managed.includes(i.id)&&
          !this.items().some(x=>x.meta?.['soundId']===i.id&&(x.modelId!==id||!this.included(x,id))));
        await this.write(id,{...session,extras,managed:items.filter(i=>!i.modelId).map(i=>i.id),stamp:stamp(items)},items,remove,verify);
      }
      if(scope===this.scope)this.errors.update(map=>{const next=new Map(map);next.delete(id);return next;});
    }catch(e){
      if(scope===this.scope&&this.active.get(id)===token)this.errors.update(map=>new Map(map).set(id,e instanceof Error?e.message:'Reopen this version.'));
    }finally{
      if(scope===this.scope&&this.active.get(id)===token){
        this.active.delete(id);
        this.loading.update(set=>{const next=new Set(set);next.delete(id);return next;});
      }
    }
  }
  async prepare(id:string,c:CreationRef){
    const scope=this.scope,s=this.session(id),before=this.stamp(id);
    if(!s||s.key!==c.key||s.base!==c.revision.version)throw Error('Reopen this model to load the current version.');
    const verify=()=>{
      const now=this.session(id);
      if(this.scope!==scope||now?.key!==s.key||now.base!==s.base||this.loading().has(id))
        throw Error('Workspace changed. Reopen My Creations.');
    };
    const work=this.dirty(id)?await upload(c.key,this.linked(id),s.extras,c.revision.work,verify):undefined;
    verify();
    return {work,unchanged:()=>this.session(id)===s&&this.stamp(id)===before,commit:async(revision:Revision)=>{
      // A take or reply may arrive while a large file is in transit.
      // Only acknowledge the exact items and extras in this upload.
      verify();
      await this.write(id,()=>{
        const now=this.session(id)!;
        return {...now,stamp:before,base:revision.version,revision,changed:now.extras!==s.extras};
      },[],[],verify);
    }};
  }
  async append(id:string,turn:Turn){
    await this.edit(id,s=>({...s,changed:true,extras:{...s.extras,turns:[...s.extras.turns,turn]}}));
  }
  async attach(id:string,files:File[]){
    const scope=this.scope,prior=this.session(id);
    this.check(id);
    const project=scope!.project,extras:Partial<Extras>={},add:StudioItem[]=[],managed:string[]=[];
    if(files.reduce((n,f)=>n+f.size,0)>60*1024*1024)throw Error('Choose up to 60 MiB.');
    const edits=files.filter(f=>/\.(blend|glb)$/i.test(f.name));
    if(edits.length){
      for(const file of edits){
        await checkEdit(file);
        const ext=/\.blend$/i.test(file.name)?'blend':'glb';
        if(extras[ext])throw Error('Choose one Blender project and its GLB export.');
        extras[ext]=file;
      }
    }
    for(const f of files.filter(f=>!edits.includes(f))){
      const item=await unpackStudio(f),uuid=crypto.randomUUID(),updated=Date.now();
      if(item.kind==='sound'){
        managed.push(uuid);
        add.push({...item,id:uuid,project,updated},{id:crypto.randomUUID(),project,updated,modelId:id,
          kind:'sound',meta:{soundId:uuid},title:item.title,notes:item.notes});
      }else add.push({...item,id:uuid,project,updated,modelId:id});
    }
    if(scope!==this.scope||prior?.key!==this.session(id)?.key||prior?.base!==this.session(id)?.base)
      throw Error('Workspace changed. Reopen My Creations.');
    for(const item of add)item.cloudAttachment=true;
    await this.edit(id,s=>({...s,managed:[...s.managed,...managed],changed:true,
      extras:edits.length?{...extras,turns:s.extras.turns}:s.extras}),add);
  }
  async clearEdit(id:string){
    await this.edit(id,s=>({...s,changed:true,extras:{turns:s.extras.turns}}));
  }
  private database(){
    return this.db??=new Promise<IDBDatabase>((resolve,reject)=>{
      const open=indexedDB.open('prop-dragon-studio',1);
      open.onupgradeneeded=()=>{
        for(const name of ['items','drafts']){
          const table=open.result.createObjectStore(name,{keyPath:['owner','project','id']});
          table.createIndex('scope',['owner','project']);
        }
      };
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>resolve(open.result);
    });
  }
  async removeProjects(owner:string,projects:string[]){
    const db=await this.database();
    const tx=db.transaction(['items','drafts'],'readwrite');
    const ready=new Promise<void>((ok,fail)=>{tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error);});
    for(const name of ['items','drafts'])for(const id of projects){
      tx.objectStore(name).delete(IDBKeyRange.bound([owner,id],[owner,id,[]]));
    }
    await ready;
  }
  async open(owner:string,project:string,creditProject=project){
    if(owner===this.scope?.owner&&project===this.scope.project&&this.creditProject===creditProject)return;
    this.soundChoice.set('');
    this.creditProject=creditProject;this.sharedCredits.clear();
    const scope=this.scope={owner,project};
    this.sessions.set(new Map());this.errors.set(new Map());this.loading.set(new Set());this.active.clear();
    this.items.set([]);this.drafts.set([]);this.ready.set(false);this.problem.set('');
    if(!owner||!project)return;
    try{
      const db=await this.database();
      const read=<T>(name:Collection,key=project)=>new Promise<T[]>((resolve,reject)=>{
        const r=db.transaction(name).objectStore(name).index('scope').getAll([owner,key]);
        r.onsuccess=()=>resolve(r.result.map(row=>row.value).sort((a,b)=>b.updated-a.updated));
        r.onerror=()=>reject(r.error);
      });
      const [items,drafts,shared]=await Promise.all([read<StudioItem>('items'),read<CreditDraft>('drafts'),
        creditProject===project?[]:read<CreditDraft>('drafts',creditProject)]);
      if(scope!==this.scope)return;
      for(const draft of shared){
        if(!draft.starterCredit||drafts.some(d=>d.id===draft.id))continue;
        this.sharedCredits.add(draft.id);drafts.push(draft);
      }
      drafts.sort((a,b)=>b.updated-a.updated);
      this.sessions.set(new Map(items.filter(i=>i.id.startsWith('@work:')).map(i=>[i.id.slice(6),i as unknown as Session])));
      this.items.set(items.filter(i=>!i.id.startsWith('@work:')));this.drafts.set(drafts);this.ready.set(true);
    }catch{if(scope===this.scope)this.problem.set('Local library unavailable. Reopen the app and check free space.');}
  }
  private async change(collection:Collection,id:string,value?:StudioItem|CreditDraft){
    const scope=this.scope;
    if(!scope||!this.ready())throw Error('Wait for the project library to open.');
    try{
      const db=await this.database();
      if(scope!==this.scope)throw Error();
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction(collection,'readwrite');
        tx.oncomplete=()=>resolve();
        tx.onabort=()=>reject(tx.error);
        const table=tx.objectStore(collection);
        const starter=collection==='drafts'&&(value?(value as CreditDraft).starterCredit:this.sharedCredits.has(id));
        const project=starter?this.creditProject:scope.project;
        if(value)table.put({owner:scope.owner,project,id,value});
        else table.delete([scope.owner,project,id]);
      });
      if(scope===this.scope)this.problem.set('');
    }catch{
      const message='Could not update the local library. Check free space and try again.';
      if(scope===this.scope)this.problem.set(message);
      throw Error(message);
    }
    return scope===this.scope;
  }
  onSave?:(item:StudioItem)=>void;
  async save(input:StudioInput,notify=true):Promise<StudioItem>{
    const project=this.scope?.project;
    if(!project||('project' in input&&input.project!==project))throw Error('Reopen this item in its original project.');
    const media=input.kind==='sound'||input.kind==='animation';
    const prior=input.id&&this.items().find(i=>i.id===input.id);
    // Editing a synced sound link or video creates a local copy, preserving the
    // existing attachment when another device refreshes the model.
    const fork=media&&prior&&prior.kind===input.kind&&prior.modelId&&this.included(prior,prior.modelId);
    const item={...input,...media?{cloudAttachment:false}:{},id:fork||!input.id?crypto.randomUUID():input.id,project,updated:Date.now()};
    if(await this.change('items',item.id,item)){
      this.items.update(list=>[item,...list.filter(i=>i.id!==item.id)]);
      if(notify)this.onSave?.(item);
    }
    return item;
  }
  async remove(id:string){
    if(await this.change('items',id))this.items.update(list=>list.filter(i=>i.id!==id));
  }
  async credit(item:CreditDraft){
    if(await this.change('drafts',item.id,item)){
      if(item.starterCredit&&this.creditProject!==this.scope?.project)this.sharedCredits.add(item.id);
      this.drafts.update(list=>[item,...list.filter(i=>i.id!==item.id)]);
    }
  }
  async forgetCredit(id:string){
    if(await this.change('drafts',id)){
      this.sharedCredits.delete(id);
      this.drafts.update(list=>list.filter(i=>i.id!==id));
    }
  }
}
