import {signal} from '@angular/core';

export type ProviderFolder={google?:string;id:string;name:string;provider:string};
type Group={remote?:string;drives?:ProviderFolder[];id:string;name:string;folders:string[]};
type Mount={id:string;name:string};
const storageKey='prop-dragon:project-groups:v1';

// Mount IDs remain the native catalog, history and monitoring keys. A project
// groups these IDs without modifying the native registry or any game files.
export class ProjectTree {
  private groups;
  private key:string;
  constructor(scope=''){
    this.key=scope ? storageKey+':'+scope : storageKey;
    this.groups=signal<Group[]>(this.load());
  }
  private load():Group[]{
    try{
      const rows=JSON.parse(localStorage.getItem(this.key)??'[]');
      if(Array.isArray(rows)&&rows.every(row=>typeof row?.id==='string'&&typeof row.name==='string'&&
        Array.isArray(row.folders)&&row.folders.every((id:unknown)=>typeof id==='string')))return rows;
    }catch{/* A missing catalog can still display native mounts. */}
    return [];
  }
  private save(groups:Group[]){
    localStorage.setItem(this.key,JSON.stringify(groups));
    this.groups.set(groups);
  }
  remoteFor(id:string){return this.groups().find(g=>g.id===id)?.remote;}
  list(mounts:Mount[],browser:boolean):Group[]{
    const groups=this.groups(),assigned=new Set(groups.flatMap(row=>row.folders));
    const implicit:Group[]=mounts.filter(m=>!assigned.has(m.id)).map(m=>({id:m.id,name:m.name,folders:[m.id]}));
    if(browser&&!groups.some(g=>g.id==='browser'))implicit.push({id:'browser',name:'Workshop',folders:[]});
    return [...implicit,...groups];
  }
  remove(keys:string[]){
    const old=this.groups(),removed=old.filter(g=>keys.includes(g.id));
    for(const g of removed)if(g.remote)localStorage.setItem(this.key+'.unlinked.'+g.remote,'1');
    if(removed.length)this.save(old.filter(g=>!keys.includes(g.id)));
  }
  create(name:string,remote?:string,id='pd-'+crypto.randomUUID()){
    this.save([...this.groups().filter(g=>!remote||g.remote!==remote),{id,name,folders:[],remote}]);
    return id;
  }
  bind(group:Group,id:string){
    const old=this.groups();
    if(old.some(row=>row.remote===id&&row.id!==group.id))throw Error('This cloud project is already linked.');
    this.save([...old.filter(row=>row.id!==group.id),{...group,remote:id}]);
  }
  discover(projects:{id:string;name:string}[],browser:boolean){
    const groups=[...this.groups()];
    let changed=false;
    for(const p of projects){
      // An old folder has an independent life after its project is deleted.
      // Never reuse the deleted project key or hide the original files.
      const detached=localStorage.getItem(this.key+'.unlinked.'+p.id);
      const match=groups.find(g=>g.remote===p.id);
      // Workshop is the one shared starter. Never join arbitrary local
      // projects by display name or send local mount IDs to the service.
      const starter=browser?'browser':'workshop';
      if(!detached&&p.name==='Workshop'&&!groups.some(g=>g.id===starter)&&!match?.folders.length&&!match?.drives?.length){
        if(match)groups.splice(groups.indexOf(match),1);
        groups.push({id:starter,name:p.name,remote:p.id,folders:browser?[]:[starter]});
      }else if(!match)groups.push({id:detached?'legacy-'+p.id:'pd-'+p.id,remote:p.id,name:p.name,folders:[]});
      else continue;
      changed=true;
    }
    if(changed)this.save(groups);
  }
  providers(group:Group,drives:ProviderFolder[]){
    this.save([...this.groups().filter(row=>row.id!==group.id),{...group,drives}]);
  }
  attach(group:Group,folder:string){
    if(group.folders.includes(folder))return;
    const old=this.groups();
    if(old.some(row=>row.folders.includes(folder)))throw Error('Folder already linked');
    this.save([...old.filter(row=>row.id!==group.id),{...group,folders:[...group.folders,folder]}]);
  }
}
