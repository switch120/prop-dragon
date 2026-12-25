import {packStudio,unpackStudio,validateFile} from './asset-transfer';
import {memberRequest} from './pilot';
import type {StudioItem} from './studio-library';

export type Turn={question:string;reply:string;topic?:string};
export type Extras={turns:Turn[];blend?:File;glb?:File};
export type Manifest={bytes:number;hashes:string[];counts:number[]};
type Entry={name:string;size:number;type:'rig'|'animation'|'take'|'blend'|'glb';links?:{title:string;notes:string}[]};
const block=262144,limit=240*block;
const invalid=()=>Error('Incomplete version files. Local work has been kept.');
export const empty=():Extras=>({turns:[]});
export function counts(items:StudioItem[],extras:Extras){
  return [...['rig','animation','sound'].map(kind=>items.filter(i=>i.modelId&&i.kind===kind).length),
    Number(!!(extras.blend||extras.glb)),extras.turns.length];
}
export function describe(values:number[]){
  const names=['rig','animation','sound','Blender edit','Copper reply'];
  return values.map((n,i)=>n?n+' '+(n===1?names[i]:i===4?'Copper replies':names[i]+'s'):'').filter(Boolean).join(' · ');
}
export function linked(all:StudioItem[],id:string){
  const items=all.filter(i=>i.modelId===id&&i.kind!=='model');
  const refs=new Set(items.filter(i=>i.kind==='sound').map(i=>i.meta?.['soundId']));
  return [...items,...all.filter(i=>!i.modelId&&i.kind==='sound'&&refs.has(i.id))];
}
export async function checkEdit(file:File){
  if(!file.size||file.size>limit||/[\/\\\0]/.test(file.name))throw invalid();
  if(/\.blend$/i.test(file.name)){
    const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
    if(file.size<32||!(new TextDecoder().decode(bytes).startsWith('BLENDER')||
      bytes[0]===31&&bytes[1]===139||[40,181,47,253].every((v,i)=>bytes[i]===v)))throw Error('Choose a Blender project.');
  }else if(/\.glb$/i.test(file.name)){
    const raw=await validateFile(file),view=new DataView(raw);
    const json=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,20,view.getUint32(12,true))));
    if([...(json.buffers||[]),...(json.images||[])].some(i=>i.uri&&!i.uri.startsWith('data:')))
      throw Error('Export a self-contained GLB with embedded textures.');
  }else throw invalid();
}

// Put the small, frequently changing conversation and directory at the end
// so extending a chat can reuse the large media blocks from a previous save.
export function encode(items:StudioItem[],extras:Extras){
  const files:File[]=[],rows:Entry[]=[];
  const add=(file:File,type:Entry['type'],links?:Entry['links'])=>{
    files.push(file);rows.push({type,name:file.name,size:file.size,links});
  };
  if(extras.blend)add(extras.blend,'blend');
  if(extras.glb)add(extras.glb,'glb');
  for(const i of items){
    if(i.kind==='rig'||i.kind==='animation')add(packStudio(i),i.kind);
    if(i.kind!=='sound')continue;
    if(i.modelId){
      if(!items.some(t=>!t.modelId&&t.id===i.meta?.['soundId']))
        throw Error('Save the linked audio to the Studio library and relink it before syncing.');
    }else add(packStudio(i),'take',items.filter(x=>x.meta?.['soundId']===i.id).map(({title,notes})=>({title,notes})));
  }
  const index=new TextEncoder().encode(JSON.stringify({format:1,rows,turns:extras.turns}));
  const end=new DataView(new ArrayBuffer(4));end.setUint32(0,index.length,true);
  const blob=new Blob([...files,index,end]);
  if(blob.size>limit||index.length>4194304||rows.length>1000||extras.turns.length>10000)
    throw Error('Each version supports 60 MiB including up to 4 MiB of conversation and file details.');
  return blob;
}
export async function decode(blob:Blob,project:string,modelId:string){
  const end=blob.size-4-new DataView(await blob.slice(-4).arrayBuffer()).getUint32(0,true);
  if(end<0||blob.size-end>4194308)throw invalid();
  const {format,rows,turns}=JSON.parse(await blob.slice(end,-4).text());
  if(format!==1||!Array.isArray(rows)||rows.length>1000||!Array.isArray(turns)||turns.length>10000||
    !turns.every(t=>t&&typeof t.question==='string'&&typeof t.reply==='string'&&(!t.topic||typeof t.topic==='string')))throw invalid();
  const extras:Extras={turns},items:StudioItem[]=[],updated=Date.now();
  let pos=0;
  for(const row of rows as Entry[]){
    const {type,size,name}=row;
    if(!Number.isSafeInteger(size)||size<1||size+pos>end||typeof name!=='string'||/[\/\\\0]/.test(name))throw invalid();
    const file=new File([blob.slice(pos,pos+size)],name);pos+=size;
    if(type==='blend'||type==='glb'){
      if(extras[type]||!name.toLowerCase().endsWith('.'+type))throw invalid();
      await checkEdit(file);extras[type]=file;continue;
    }
    const input=await unpackStudio(file),id=crypto.randomUUID();
    if(type==='take'){
      if(input.kind!=='sound'||!Array.isArray(row.links)||!row.links.length)throw invalid();
      items.push({...input,project,id,updated});
      for(const {title,notes} of row.links){
        if(typeof title!=='string'||typeof notes!=='string')throw invalid();
        items.push({project,modelId,kind:'sound',id:crypto.randomUUID(),title,notes,meta:{soundId:id},updated});
      }
    }else{
      if((type!=='rig'&&type!=='animation')||type!==input.kind)throw invalid();
      items.push({...input,project,id,updated,modelId});
    }
  }
  if(pos!==end)throw invalid();
  return {items,extras};
}
const hash=async(bytes:Uint8Array<ArrayBuffer>)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
const pause=()=>new Promise(resolve=>setTimeout(resolve,600));
const base64=(bytes:Uint8Array)=>{
  let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
};
export async function upload(key:string,items:StudioItem[],extras:Extras,prior:Manifest|undefined,check:()=>void){
  const blob=encode(items,extras),hashes:string[]=[],known=new Set(prior?.hashes);
  for(let i=0;i<blob.size;i+=8*block){
    const pieces:string[]=[],expected:string[]=[];
    for(let j=i;j<Math.min(blob.size,i+8*block);j+=block){
      const bytes=new Uint8Array(await blob.slice(j,j+block).arrayBuffer());
      const h=await hash(bytes);hashes.push(h);
      if(!known.has(h)){known.add(h);pieces.push(base64(bytes));expected.push(h);}
    }
    if(!pieces.length)continue;
    check();
    const result=await memberRequest({op:'putPieces',key,pieces});
    if(JSON.stringify(result.hashes)!==JSON.stringify(expected))throw invalid();
    if(i+8*block<blob.size)await pause();
  }
  return {hashes,bytes:blob.size,counts:counts(items,extras)};
}
export async function download(key:string,work:Manifest,project:string,modelId:string,check:()=>void){
  const files:Blob[]=[];
  if(work.bytes>limit||work.hashes.length>240)throw invalid();
  for(let i=0;i<work.hashes.length;i+=8){
    if(i)await pause();
    check();
    const pieces=work.hashes.slice(i,i+8);
    const result=await memberRequest({op:'getPieces',key,pieces});
    for(const [j,h] of pieces.entries()){
      const bytes=Uint8Array.from(atob(result.pieces[j]),s=>s.charCodeAt(0));
      if(await hash(bytes)!==h)throw invalid();
      files.push(new Blob([bytes]));
    }
  }
  const blob=new Blob(files);
  if(blob.size!==work.bytes)throw invalid();
  return decode(blob,project,modelId);
}
