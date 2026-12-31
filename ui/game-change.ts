import {catalog,modes,palettes,roles,turnBased,type Recipe} from './foundation';
import type {ProjectBrief} from './workbench';

// Keep only the last confirmed comparison on this device. Neither a kit's
// position in the list nor today's starter defaults establish a prior edit.
export type Comparison='First save'|'Last edit'|'Copy';
export function changes(from:Recipe,to:Recipe){
  const result:string[]=[];
  function compare(label:string,a:string|number,b:string|number){
    if(a!==b)result.push(label+a+' → '+b);
  }
  compare('',modes[from.mode][0],modes[to.mode][0]);
  compare('',palettes[from.theme][0],palettes[to.theme][0]);
  compare('',from.pixel?'8-bit':'Modern',to.pixel?'8-bit':'Modern');
  compare('Objectives ',from.count,to.count);
  if(!turnBased(to))compare('Speed ',from.speed,to.speed);
  if(to.mode==='shooter'||to.scenario==='rally')compare('Seconds ',from.seconds,to.seconds);
  if(from.seed!==to.seed)result.push('New layout');
  const before=catalog(from),after=catalog(to);
  roles.forEach((role,i)=>{
    const a=from.swaps?.[role],b=to.swaps?.[role];
    if(a&&b&&a!==b)result.push('New '+role+' artwork');
    else compare('',a?'Your artwork':before[i].model,b?'Your artwork':after[i].model);
  });
  return result.join(' · ');
}

const storageKey=(owner:string,key:string)=>'pd.game-change.'+JSON.stringify([owner,key]);
export function saveComparison(owner:string,row:ProjectBrief,kind:Comparison,from:Recipe,to:Recipe){
  const diff=changes(from,to);
  const label=kind==='First save'&&diff?'From starter':kind;
  const text=label+' · '+new Date().toLocaleDateString()+(diff?' · '+diff:'');
  try{localStorage.setItem(storageKey(owner,row.key),JSON.stringify({rev:row.rev,text}));}catch{/* Optional on this device. */}
  return text;
}
export function savedComparison(owner:string,row:ProjectBrief){
  try{
    const last=JSON.parse(localStorage.getItem(storageKey(owner,row.key))||'null');
    if(last?.rev===row.rev&&typeof last.text==='string')return last.text as string;
  }catch{/* Storage may be unavailable. */}
  return '';
}
export function clearComparisons(owner:string,keys:string[]){
  for(const key of keys)try{localStorage.removeItem(storageKey(owner,key));}catch{/* Storage may be unavailable. */}
}
