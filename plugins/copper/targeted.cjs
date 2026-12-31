'use strict';
// Pure projection of an existing read-only review. No project reads, LLM,
// source excerpts, pilot labels or per-game hints. Keep overrides and their
// actual assignment lines ahead of generic references and lexical matches.
module.exports=function targeted(review){
 const assets=review.models??review.scenes;
 if(!Array.isArray(assets)||assets.length!==1||review.refine)throw Error('Select one asset');
 const a=assets[0],checks=review.dependencyChecks?.items??[];
 const result={shared:[],bindings:[],branches:[],limits:'Partial static leads. Verify other uses, active overrides and exact paths in source. Check what gates the state change separately from playback and cleanup. Weak links need confirmation.'};
 function add(list,item,max=2300){
  list.push(item);
  if(Buffer.byteLength(JSON.stringify(result))>max)list.pop();
 }
 for(const r of checks.filter(x=>x.kind==='resource').slice(0,3)){
  add(result.shared,{resource:r.resource,wraps:r.wraps,uses:r.uses.slice(0,4)},880);
 }
 const controllers=(a.controllers??[]).filter(x=>x.binding&&!x.binding.weak);
 const weight=x=>(x.binding.kind==='script'?3:0)+(x.playback?2:0);
 for(const c of controllers.sort((x,y)=>weight(y)-weight(x)).slice(0,3)){
  const b=c.binding;
  add(result.bindings,{file:c.file,kind:b.kind,at:b.at,line:b.line,
   via:b.via?.slice(-3),players:c.playback?.playerPaths?.slice(0,2),
   requested:c.playback?.requested?.slice(0,4).map(x=>x.key)},1460);
 }
 const hinted=new Set((review.verification?.files??[]).map(f=>f.file));
 const methods=(a.flow?.methods??[]).filter(m=>(!m.weak||hinted.has(m.file))&&m.events?.some(e=>['guard','emit','spawn','playback','cleanup','write'].includes(e.kind)));
 const rank=m=>(m.weak?0:2)+Number(m.events.some(e=>e.kind==='guard'))*3+
  Number(m.events.some(e=>e.kind==='playback'||e.kind==='emit'||e.kind==='cleanup'))*2;
 const ordered=methods.sort((x,y)=>rank(y)-rank(x));
 const seen=new Set(),remaining=[];
 function include(m){
  const guards=m.events.filter(e=>e.kind==='guard').slice(0,3).map(e=>e.line);
  const effects=m.events.filter(e=>e.kind!=='guard'&&e.kind!=='return'&&e.name);
  const locations=effects.sort((x,y)=>Number(!!y.under)-Number(!!x.under)).slice(0,3).map(e=>[e.line,e.kind,e.name,e.under].filter(v=>v!==undefined));
  add(result.branches,{file:m.file,method:m.name,line:m.line,weak:m.weak,guards,effects:locations});
 }
 for(const m of ordered){
  if(seen.has(m.file)){remaining.push(m);continue}
  seen.add(m.file);include(m);
  if(result.branches.length===5)break;
 }
 for(const m of remaining){if(result.branches.length===5)break;include(m)}
 return result;
};
