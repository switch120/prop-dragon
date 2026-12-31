import {catalog,initial,keys,classicModes,roles,starterAssets,type Recipe,type Theme} from './foundation';
import type {Sculpture} from './sculpture';

export type Starter=ReturnType<typeof starterAssets>[number];
export const cues={pickup:'Pickup',jump:'Jump',pulse:'Pulse'};
export type Cue=keyof typeof cues;
export const cueId=(key:Cue)=>'pd-v1-sound-'+key;
export const cuePath=(key:Cue)=>'sounds/'+key+'.wav';

// Keep the current layout, mode and other fitted slots when compatible. A
// fresh preview uses the first compatible mode, never the last catalog pass.
export function fitStarter(id:string,theme:Theme,base?:Recipe){
  const version=base?.v??(id.startsWith('pd-v1-')?1:initial.v);
  const slot=starterAssets(theme,version).find(a=>a.id===id);
  if(!slot)return;
  const bit=1<<roles.indexOf(slot.role);
  const apply=(r:Recipe)=>{
    const next={...r,theme,fits:slot.fitted?r.fits|bit:r.fits&~bit};
    if(catalog(next).some(s=>s.id===id)){
      if(next.swaps?.[slot.role]){
        next.swaps={...next.swaps};delete next.swaps[slot.role];
        if(!Object.keys(next.swaps).length)delete next.swaps;
      }
      return next;
    }
    return;
  };
  if(base)return apply(base);
  for(const mode of keys(classicModes)){
    const r=apply({...initial,v:version,mode});
    if(r)return r;
  }
}

export async function fingerprint(data:Uint8Array){
  const bytes=await crypto.subtle.digest('SHA-256',new Uint8Array(data));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

type Receipt={format:'pd-render/1';content:'sculpture'|'jpeg';bytes:number;sha256:string;visibility:'private'};
export type RenderEntry={id:string;created:number;sources?:string[];prompt?:string;type:'image'|'mesh';status:'ready';render?:Receipt};
export type PrivateModel={spec:Sculpture;sourceHash:string};
export function renderEntries(items:RenderEntry[]){
  // Number versions the same way Concepts does: meshes per source image.
  const counts=new Map<string,number>();
  return items.filter(i=>i.status==='ready'&&(i.type==='mesh'||i.type==='image')).reverse().map(i=>{
    const group=i.type==='image'?'concept':i.sources?.[0]??'mesh';
    const number=(counts.get(group)??0)+1;
    counts.set(group,number);
    return {...i,number};
  }).reverse();
}

// Old galleries have no receipt. Hash those in memory only. Never upgrade a
// missing receipt to evidence of origin or use this hash as a permission.
export async function openRender(row:RenderEntry,data:{item:RenderEntry;image?:string;result?:Sculpture}){
  const item=data.item;
  const image=row.type==='image';
  const invalid=()=>Error('Could not verify this render. Refresh your saved renders and try again.');
  if(item.id!==row.id||item.status!=='ready'||item.type!==row.type||
    (image?!data.image:!data.result?.surfaces?.length))throw invalid();
  const bytes=image?Uint8Array.from(atob(data.image!),c=>c.charCodeAt(0)):
    new TextEncoder().encode(JSON.stringify(data.result));
  const sourceHash=await fingerprint(bytes);
  for(const receipt of [row.render,item.render]){
    if(receipt!==undefined&&(receipt?.format!=='pd-render/1'||receipt.visibility!=='private'||
      receipt.content!==(image?'jpeg':'sculpture')||receipt.bytes!==bytes.length||receipt.sha256!==sourceHash))throw invalid();
  }
  if(row.render&&!item.render)throw invalid();
  if(image)return {kind:'image' as const,sourceHash,image:'data:image/jpeg;base64,'+data.image};
  return {kind:'model' as const,sourceHash,spec:data.result!};
}
