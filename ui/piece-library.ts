import {fromFile,ProjectFiles,prepare} from './project-files';
import {fingerprint,openRender,renderEntries} from './reuse';
import {memberRequest} from './pilot';
import type {ProjectBrief} from './workbench';
import type {Source,Piece,Binding} from './game-pieces';
import {roles,type Recipe} from './foundation';

export const picture=(name:string)=>/\.(png|webp|jpe?g)$/i.test(name);
export async function readPiece(input:File):Promise<Piece>{
  if(!picture(input.name)&&!input.name.toLowerCase().endsWith('.glb'))throw Error('Choose a PNG, WebP, JPEG or GLB.');
  const file=await prepare(input);
  const hash=await fingerprint(new Uint8Array(await file.arrayBuffer()));
  let preview='';
  if(picture(file.name)){
    const bitmap=await createImageBitmap(file);
    try{
      if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>24000000)throw Error('Choose an image up to 24 megapixels.');
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
      const size=Math.min(1,144/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*size));canvas.height=Math.max(1,Math.round(bitmap.height*size));
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      preview=canvas.toDataURL();
    }finally{bitmap.close();}
  }
  return {file,preview,hash,name:file.name.replace(/\.[^.]+$/,'')};
}
const shelf=ProjectFiles.artworkShelf;
export async function keepOnDevice(owner:string,piece:Piece){
  const store=new ProjectFiles(owner,shelf,false);
  try{
    await store.cached();
    if(!store.rows().has(piece.hash))await store.save({...fromFile(piece.file,piece.hash),preview:piece.preview||undefined},piece.file);
  }finally{store.close();}
}

// A recipe carries only content digests. Resolve saved references inside
// the owning project, never by searching other projects or accounts.
const opening=new Map<string,Promise<Binding>>();
export function restorePieces(owner:string,row:ProjectBrief,r:Recipe,cacheOnly=false){
  if(cacheOnly)return readBinding(owner,row,r,true);
  // The player and the project inspector can open in the same render.
  const key=JSON.stringify([owner,row.key,!!row.local,row.rev,r.swaps]);
  const pending=opening.get(key);
  if(pending)return pending;
  const task=readBinding(owner,row,r,false).finally(()=>opening.delete(key));
  opening.set(key,task);
  return task;
}
async function readBinding(owner:string,row:ProjectBrief,r:Recipe,cacheOnly:boolean){
  const result:Binding={};
  if(!r.swaps)return result;
  const store=new ProjectFiles(owner,row.key,!row.local);
  try{
    await store.cached();
    const rows=!cacheOnly&&Object.values(r.swaps).some(h=>!store.rows().has(h))?
      await store.browse():store.rows();
    for(const role of roles){
      const hash=r.swaps[role];if(!hash)continue;
      const saved=rows.get(hash);
      if(cacheOnly&&!saved?.file)continue;
      if(!saved)throw Error('Missing game artwork. Reconnect or choose another piece in Swap artwork.');
      const piece=await readPiece(await store.file(saved));
      if(piece.hash!==hash)throw Error('A game asset changed. Choose the replacement in Swap artwork.');
      result[role]=piece;
    }
    return result;
  }finally{store.close();}
}
export async function storePieces(owner:string,key:string,local:boolean,binding:Binding,active?:ProjectFiles|null){
  const own=active?.key===key&&active.owner===owner&&active.cloud===!local?active:null;
  const store=own??new ProjectFiles(owner,key,!local);
  try{
    if(!own)await store.open();
    if(!local)await store.flush();
    for(const p of Object.values(binding)){
      if(store.rows().has(p.hash)){
        const original=await store.file(store.rows().get(p.hash)!);
        if(await fingerprint(new Uint8Array(await original.arrayBuffer()))!==p.hash)throw Error('A saved image changed. Choose another file.');
        continue;
      }
      const entry=fromFile(p.file,p.hash);
      await store.save({...entry,source:'foundation',collections:['Game pieces'],uses:1},p.file);
    }
    if(!local)await store.flush();
  }finally{if(!own)store.close();}
}
export async function projectSources(owner:string,row?:ProjectBrief,refresh=false){
  const store=new ProjectFiles(owner,row?.key??shelf,!!row&&!row.local);
  try{
    await store.cached();
    const rows=refresh?await store.browse():store.rows();
    const sources:Source[]=[];
    for(const item of rows.values()){
      const e=item.entry;
      if(!['image','model'].includes(e.kind)||!e.file)continue;
      const hash=e.file.parts.length===1?e.file.parts[0]:undefined;
      sources.push({name:e.name.replace(/\.[^.]+$/,''),origin:row?.name??'On this device',model:e.kind==='model',
        preview:e.preview,hash,remote:!item.file,load:async()=>{
          if(item.file)return item.file;
          const reader=new ProjectFiles(owner,store.key,store.cloud);
          try{return await reader.file(item);}finally{reader.close();}
        }});
    }
    return sources;
  }finally{store.close();}
}
export async function creations(desktop:boolean){
  const items:Source[]=[];
  let cursor='';
  do{
    const page=await memberRequest(cursor?{op:'library',cursor}:{op:'library'});
    for(const item of page.items)items.push({name:item.title,model:true,origin:'My Creations',remote:true,load:async()=>{
      // Desktop normally keeps a native copy. The picker needs the bytes on both hosts.
      const data=await memberRequest({op:'creation',key:item.key,...(desktop?{portable:true}:{})});
      return new File([Uint8Array.from(atob(data.bytes),c=>c.charCodeAt(0))],data.name,{type:'model/gltf-binary'});
    }});
    cursor=page.cursor;
  }while(cursor&&items.length<300);
  return items;
}
export async function concepts(project:ProjectBrief){
  const key=project.key;
  const data=await memberRequest({op:'gallery',key});
  return renderEntries(data.items).map((item,i):Source=>({
    name:item.prompt?.slice(0,64)||'Render '+(i+1),model:item.type==='mesh',origin:project.name+' · Concepts',remote:true,
    load:async()=>{
      const render=await openRender(item,await memberRequest({op:'artwork',key,id:item.id}));
      if(render.kind==='image')return new File([Uint8Array.from(atob(render.image.split(',')[1]),c=>c.charCodeAt(0))],'Concept-'+(i+1)+'.jpg',{type:'image/jpeg'});
      const bytes=await (await import('./foundation-art')).pilotFile(render);
      return new File([new Uint8Array(bytes)],'Copper-'+(i+1)+'.glb',{type:'model/gltf-binary'});
    }
  }));
}
