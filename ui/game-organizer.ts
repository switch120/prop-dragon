import {signal,computed} from '@angular/core';
import type {GameInfo} from '../api/game-details';
import {memberRequest} from './pilot';
import {cleanCategory,scanCategories} from './asset-categories';
export type Indexed={id:string;name:string;kind:string;version?:string;mtime:number};
type Suggestion={description:string;genre:string;directions:string};
type Context={genre?:string;release?:string;categories?:string[];hints?:ReadonlyMap<string,string>};
type Cache={stamp?:string;draft?:Suggestion;rows:Record<string,{version:string;tags:string[];category?:string}>};
const empty=():Cache=>({rows:{}});
const version=(row:Indexed)=>row.version??String(row.mtime);
const safe=(text:string,n:number)=>text.replace(/[\p{Cc}\p{Cs}]/gu,' ').replace(/\S*(?:token|secret|credentials?|password|api[_-]?key|sk-\w{8})\S*/gi,'…').slice(0,n);
const model=(a:Indexed)=>a.kind==='glb'||a.kind==='model';
const filename=(a:Indexed)=>(a.name.split(/[\\/]/).pop()??'').replaceAll('·',' ');
const field=(text:string,n:number)=>safe(text.replace(/\S*[@\\/]\S*/g,'…'),n).replace(/[\p{Cs}]/gu,' ');
function list(values:Iterable<string>,limit:number){
  let text='';
  for(const v of values){
    const next=text?text+', '+v:v;
    if(next.length<=limit)text=next;
  }
  return text;
}

// Give every batch the same overview, without sending a second list of names.
// Only repeated terms from model basenames can contribute to the overview.
function inventory(items:Indexed[]){
  const kinds=new Map<string,number>(),terms=new Map<string,number>();
  for(const a of items){
    const kind=model(a)?'models':/^(wav|mp3|ogg|sound)$/.test(a.kind)?'sounds':
      /^(gd|cs|procedural)$/.test(a.kind)?'scripts':/^(tscn|scene)$/.test(a.kind)?'scenes':'other';
    kinds.set(kind,(kinds.get(kind)??0)+1);
    if(!model(a))continue;
    const stem=field(filename(a),90).replace(/\.[^.]+$/,'').replace(/([a-z])([A-Z])/g,'$1 $2');
    for(const term of new Set(stem.toLowerCase().match(/[a-z]+/g))){
      if(term.length>=3&&term.length<=18&&!/^(model|mesh|copy|lod|final|export)$/.test(term))
        terms.set(term,(terms.get(term)??0)+1);
    }
  }
  const names=[...terms].filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,4);
  return [...kinds].map(([k,n])=>n+' '+k).join(', ')+(names.length?' · terms '+list(names.map(([t])=>t),48):'');
}
export class GameOrganizer{
  private current='';
  private stamp='';
  private title='';
  private actions:string[]=[];
  private context:Context={};
  private serial=0;
  private running=false;
  cache=signal<Cache>(empty());
  entries=signal<Indexed[]>([]);
  enabled=signal(false);
  message=signal('');
  failure=signal('');
  draft=computed(()=>this.cache().draft);
  private overview=computed(()=>inventory(this.entries()));
  missing=computed(()=>{
    const rows=this.cache().rows,pending=this.entries().filter(a=>rows[a.id]?.version!==version(a));
    // In large games a long run of textures may otherwise delay every model.
    // Keep batch sizes and total work unchanged.
    return pending.length>24?pending.sort((a,b)=>Number(model(b))-Number(model(a))):pending;
  });
  cost=computed(()=>Math.ceil(this.missing().length/24)||Number(!this.draft()));
  labels(a:Indexed){
    const hit=this.cache().rows[a.id];
    return hit?.version===version(a)?hit.tags:[];
  }
  category(a:Indexed):string{
    const hit=this.cache().rows[a.id];
    return model(a)&&hit?.version===version(a)?cleanCategory(hit.category):'';
  }
  categories=computed(()=>[...new Set(this.entries().map(a=>this.category(a)).filter(Boolean))]);
  private summary(){
    const genre=this.context.genre||this.draft()?.genre;
    const local=(this.context.categories??[]).filter(c=>scanCategories.includes(c));
    const groups=list(new Set([...this.categories(),...local]),86);
    const info=[this.title,genre&&'genre '+field(genre,38).replaceAll('·',' '),this.context.release,groups&&'groups '+groups,this.overview()].filter(Boolean).join(' · ');
    const actions=list(this.actions,400-info.length-' · inputs '.length);
    return field(info+(actions?' · inputs '+actions:''),400);
  }
  private item(a:Indexed){
    const hint=model(a)&&this.context.hints?.get(a.id);
    const suffix=hint&&scanCategories.includes(hint)?' · group '+hint:'';
    return field(a.kind+' '+filename(a),90-suffix.length)+suffix;
  }
  use(key:string,game:GameInfo|undefined,items:Indexed[],context:Context={}){
    const next=game?'pd.organize.v1.'+key:'';
    // Keep the pre-category cache stamp. New context can inform the next
    // changed-file batch, but must never schedule a billable refresh.
    const stamp=game?safe([game.name,game.version,game.renderer,game.actions.join(', ')].join(' · '),400):'';
    this.context=context;
    if(this.current===next&&this.stamp===stamp&&this.entries()===items)return;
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
    this.stamp=stamp;
    this.title=game?field([game.name,game.version,game.renderer].join(' '),80).replaceAll('·',' '):'';
    this.actions=game?.actions??[];
    this.entries.set(game?items:[]);
    if(!next)return;
    const old=this.cache(),rows:Cache['rows']={};
    for(const a of items)if(old.rows[a.id]?.version===version(a))rows[a.id]=old.rows[a.id];
    this.cache.set({rows,stamp,draft:old.stamp===stamp?old.draft:undefined});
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
        const batch=this.missing().slice(0,24),stamp=this.stamp,entries=this.entries();
        this.message.set('Organizing · '+this.missing().length+' remaining');
        const result=await memberRequest({op:'organize',id:crypto.randomUUID(),summary:this.summary(),
          items:batch.map(a=>this.item(a))});
        if(serial!==this.serial)return;
        const {description,genre,directions,tags,categories}=result;
        if(!Array.isArray(tags)||tags.length!==batch.length||tags.some(t=>!Array.isArray(t)||t.some(v=>typeof v!=='string')))
          throw Error('Incomplete results.');
        const groups=Array.isArray(categories)&&categories.length===batch.length?categories:[];
        const current=this.cache(),rows={...current.rows};
        const live=entries===this.entries()?null:new Map(this.entries().map(a=>[a.id,version(a)]));
        batch.forEach((a,i)=>{
          if(live&&live.get(a.id)!==version(a))return;
          const category=model(a)?cleanCategory(groups[i]):'';
          rows[a.id]={version:version(a),tags:tags[i],...(category?{category}:{})};
        });
        const next={...current,rows,draft:current.draft??(this.stamp===stamp?{description,genre,directions}:undefined)};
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
