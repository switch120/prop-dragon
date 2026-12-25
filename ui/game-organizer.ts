import {signal,computed} from '@angular/core';
import type {GameInfo} from '../api/game-details';
import {memberRequest} from './pilot';
export type Indexed={id:string;name:string;kind:string;version?:string;mtime:number};
type Suggestion={description:string;genre:string;directions:string};
type Cache={stamp?:string;draft?:Suggestion;rows:Record<string,{version:string;tags:string[]}>};
const empty=():Cache=>({rows:{}});
const version=(row:Indexed)=>row.version??String(row.mtime);
const safe=(text:string,n:number)=>text.replace(/[\p{Cc}\p{Cs}]/gu,' ').replace(/\S*(?:token|secret|credentials?|password|api[_-]?key|sk-\w{8})\S*/gi,'…').slice(0,n);
export class GameOrganizer{
  private current='';
  private summary='';
  private serial=0;
  private running=false;
  cache=signal<Cache>(empty());
  entries=signal<Indexed[]>([]);
  enabled=signal(false);
  message=signal('');
  failure=signal('');
  draft=computed(()=>this.cache().draft);
  missing=computed(()=>this.entries().filter(a=>this.cache().rows[a.id]?.version!==version(a)));
  cost=computed(()=>Math.ceil(this.missing().length/24)||Number(!this.draft()));
  labels(a:Indexed){
    const hit=this.cache().rows[a.id];
    return hit?.version===version(a)?hit.tags:[];
  }
  use(key:string,game:GameInfo|undefined,items:Indexed[]){
    const next=game?'pd.organize.v1.'+key:'';
    const summary=game?safe([game.name,game.version,game.renderer,game.actions.join(', ')].join(' · '),400):'';
    if(this.current===next&&this.summary===summary&&this.entries()===items)return;
    if(next!==this.current){
      this.serial++;
      this.current=next;this.message.set('');this.failure.set('');
      this.enabled.set(false);this.cache.set(empty());
      if(next)try{
        this.enabled.set(localStorage.getItem(next+'.enabled')==='yes');
        const data=JSON.parse(localStorage.getItem(next)||'null');
        if(data?.rows)this.cache.set(data);
      }catch{/* local preferences may be unavailable */}
    }
    this.summary=summary;
    this.entries.set(game?items:[]);
    if(!next)return;
    const old=this.cache(),rows:Cache['rows']={};
    for(const a of items)if(old.rows[a.id]?.version===version(a))rows[a.id]=old.rows[a.id];
    this.cache.set({rows,stamp:summary,draft:old.stamp===summary?old.draft:undefined});
    void this.run();
  }
  set(on:boolean){
    if(!this.current)return;
    try{localStorage.setItem(this.current+'.enabled',on?'yes':'no');}
    catch{this.failure.set('Device storage is unavailable.');return;}
    this.enabled.set(on);this.failure.set('');this.message.set('');
    if(on)void this.run();
  }
  private async run(){
    if(this.running||!this.current||!this.enabled()||this.failure())return;
    this.running=true;
    const serial=this.serial;
    try{
      while(serial===this.serial&&this.enabled()&&this.cost()){
        const batch=this.missing().slice(0,24),summary=this.summary;
        this.message.set('Organizing · '+this.missing().length+' remaining');
        const result=await memberRequest({op:'organize',id:crypto.randomUUID(),summary,
          items:batch.map(a=>safe(a.kind+' '+a.name,90))});
        if(serial!==this.serial)return;
        const {description,genre,directions,tags}=result;
        if(!Array.isArray(tags)||tags.length!==batch.length)throw Error('Incomplete results.');
        const current=this.cache(),rows={...current.rows};
        batch.forEach((a,i)=>rows[a.id]={version:version(a),tags:tags[i]});
        const next={...current,rows,draft:current.draft??(this.summary===summary?{description,genre,directions}:undefined)};
        this.cache.set(next);
        localStorage.setItem(this.current,JSON.stringify(next));
      }
      if(serial===this.serial)this.message.set(this.enabled()?'Up to date':'');
    }catch(e){
      if(serial===this.serial){this.failure.set(e instanceof Error?e.message:'Sync paused.');this.message.set('');this.enabled.set(false);
        try{localStorage.removeItem(this.current+'.enabled');}catch{}}
    }finally{this.running=false;if(serial!==this.serial)void this.run();}
  }
}
