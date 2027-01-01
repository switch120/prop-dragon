import {valid,type Recipe} from './foundation';

// The member-scoped storage key binds the draft to its owner. Retain only
// the project reference needed for a checked update, never prompts or media.
export type DraftSource={key:string;rev:string};
export type GameDraft={id:string;name:string;recipe:Recipe;local:boolean;updated:number;source?:DraftSource};
const week=7*24*60*60*1000;
const prefix=(owner:string)=>'pd:game-preview:1:'+encodeURIComponent(owner)+':';
const key=(owner:string,id:string)=>prefix(owner)+id;
function parse(raw:string|null,id:string):GameDraft|null{
  try{
    const value=JSON.parse(raw||'null');
    if(!value||value.id!==id||!/^[a-f0-9-]{36}$/.test(id)||typeof value.name!=='string'||value.name.length>64||
      typeof value.local!=='boolean'||!Number.isSafeInteger(value.updated)||value.updated>Date.now()||
      Date.now()-value.updated>=week||!valid(value.recipe)||value.recipe.swaps)return null;
    const source=value.source;
    if(source!==undefined&&(!source||typeof source.key!=='string'||!source.key||typeof source.rev!=='string'||!source.rev))return null;
    return value;
  }catch{return null;}
}
export function loadDrafts(owner:string):GameDraft[]{
  const drafts:GameDraft[]=[];
  if(!owner)return drafts;
  try{
    const start=prefix(owner);
    for(let i=localStorage.length-1;i>=0;i--){
      const k=localStorage.key(i);
      if(!k?.startsWith(start))continue;
      const entry=parse(localStorage.getItem(k),k.slice(start.length));
      if(entry)drafts.push(entry);
      else localStorage.removeItem(k);
    }
  }catch{/* Storage can be disabled. Never fall back to another profile. */}
  return drafts.sort((a,b)=>b.updated-a.updated);
}
export function storeDraft(owner:string,{id,name,recipe,local,updated,source}:GameDraft){
  try{
    const text=JSON.stringify({id,name,recipe,local,updated,source:source&&{key:source.key,rev:source.rev}});
    if(!owner||!parse(text,id))return false;
    localStorage.setItem(key(owner,id),text);
    return true;
  }catch{return false;}
}
export function removeDraft(owner:string,id:string){
  try{localStorage.removeItem(key(owner,id));return true;}catch{return false;}
}
