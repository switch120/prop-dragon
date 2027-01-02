// Store opaque identifiers only. Resolve them against this member's current
// libraries before display. An old ID cannot resurrect deleted or private work.
export type RecentKind='project'|'edit'|'creation'|'file'|'take'|'review';
export type Visit={id:string;at:number};
export const recentId=(kind:RecentKind,key:string,project='')=>JSON.stringify([kind,project,key]);
const storageKey=(owner:string)=>'pd.home.1.'+encodeURIComponent(owner);
export function visits(owner:string,store?:Storage):Visit[]{
  if(!owner)return [];
  try{
    const list=JSON.parse((store??localStorage).getItem(storageKey(owner))||'[]');
    if(Array.isArray(list))return list.filter(v=>typeof v?.id==='string'&&Number.isSafeInteger(v.at)&&v.at>0&&v.at<=Date.now()).slice(0,24);
  }catch{/* Private browsing may disable persistent history. */}
  return [];
}
export function rememberVisit(owner:string,id:string,store?:Storage){
  if(!owner)return;
  const list=[{id,at:Date.now()},...visits(owner,store).filter(v=>v.id!==id)].slice(0,24);
  try{(store??localStorage).setItem(storageKey(owner),JSON.stringify(list));}catch{/* Opening work must still succeed. */}
}
// Only use a hint after resolving both the project and its current library.
export function recentCreation(history:Visit[],projects:Set<string>){
  for(const visit of history){
    try{
      const row=JSON.parse(visit.id);
      if(Array.isArray(row)&&['creation','edit'].includes(row[0])&&projects.has(row[1])&&typeof row[2]==='string')
        return {project:row[1] as string,key:row[2] as string};
    }catch{/* Ignore obsolete history entries. */}
  }
  return undefined;
}
export function rankWork<T extends {id:string;at:number}>(items:T[],history:Visit[]){
  const seen=new Map(history.map(v=>[v.id,v.at]));
  const time=(item:T)=>Math.max(item.at,seen.get(item.id)??0);
  return items.slice().sort((a,b)=>time(b)-time(a));
}
// A review is resumable only in the workspace that owns the decisions.
// Never open any decision text until the reviewer verifies the source files.
export function hasReview(scope:string,store?:Storage){
  if(!scope)return false;
  try{
    const s=store??localStorage;
    const prefix=JSON.stringify(['optimization/1',scope]).slice(0,-1)+',';
    for(let i=0;i<s.length;i++)if(s.key(i)?.startsWith(prefix))return true;
  }catch{/* Device storage unavailable. */}
  return false;
}
