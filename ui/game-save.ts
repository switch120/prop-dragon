import {memberRequest} from './pilot';
import type {Brief,ProjectBrief} from './workbench';

// Compare the submitted design, including fitted artwork, independently of
// object key order. A matching name or a matching layout alone proves little.
function sameDesign(a:Brief,b:Brief){
  const left=a.foundation,right=b.foundation;
  if(a.name!==b.name||a.genre!==b.genre||a.description!==b.description||
     a.platform!==b.platform||a.directions!==b.directions)return false;
  if(!left||!right)return left===right;
  const {swaps:l,...x}=left,{swaps:r,...y}=right;
  // JSON omits optional properties whose values are undefined.
  const fields=(value:object)=>Object.entries(value).filter(([,v])=>v!==undefined);
  const equal=(a:object,b:object)=>{
    const entries=fields(a),other=new Map(fields(b));
    return entries.length===other.size&&entries.every(([k,v])=>other.get(k)===v);
  };
  return equal(x,y)&&equal(l??{},r??{});
}

// A timed-out POST can already have consumed a slot and created a kit.
// Read once under the same identity. Never replay a write or adopt a
// different editor's revision as the base for the current draft.
export async function saveCloudGame(key:string,rev:string,data:Brief,current:()=>boolean){
  const check=()=>{if(!current())throw Error('The workspace changed. Reopen your game in the original account.');};
  const uncertain='We couldn’t confirm this save. Keep this preview open and retry when connected, or download a Godot ZIP.';
  check();
  let projects:ProjectBrief[];
  try{
    const result=await memberRequest({op:'saveProject',key,rev,data});
    if(!Array.isArray(result.projects)||!result.projects.some((p:ProjectBrief)=>p.key===key&&p.rev))throw Error(uncertain);
    check();
    return result;
  }catch(error){
    check();
    if(error instanceof Error&&/^(Project limit reached|Please sign in|Save your local work and sign in)/.test(error.message))throw error;
    try{projects=(await memberRequest({op:'workspace'})).projects;}
    catch{check();throw Error(uncertain);}
  }
  check();
  if(!Array.isArray(projects))throw Error(uncertain);
  const row=projects.find(p=>p.key===key);
  if(row?.rev&&row.rev!==rev&&sameDesign(row,data))return {projects};
  if(row?.rev!==rev&&(row||rev)){
    throw Error('Project changed. Download a Godot ZIP to keep this preview, then reopen the project to compare the saved design.');
  }
  throw Error(uncertain);
}
