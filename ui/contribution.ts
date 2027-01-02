import type {Asset} from './findings';
import type {StudioItem,CreditDraft} from './studio-library';
import {readTracks,validJoints} from './motion-library';
import {rotationKeys} from './performance-motion';

export type ComponentRef=CreditDraft['components'][number]&{id:string;detail:string;triggers?:string[]};
const maxBytes=128*1024*1024;
const encode=(s:string)=>new TextEncoder().encode(s);
const json=(value:unknown)=>encode(JSON.stringify(value,null,2));
const mediaExt=(path:string)=>/\.(wav|mp3|ogg|m4a|flac)$/i.exec(path)?.[1].toLowerCase();

// Whitelist derived data. In particular do not include source images, camera files,
// notes taken during performances, private evidence or project-relative paths.
export function planData(i:StudioItem){
  const m=i.meta??{};
  if(i.kind==='rig'&&validJoints(m['joints'])){
    return {format:'rig-reference/1',joints:m['joints'].map(({name,parent,x,y})=>({name,parent,x,y}))};
  }
  if(i.kind==='animation'){
    const duration=Number(m['duration']),aspect=Number(m['aspect'])||1;
    const tracks=readTracks(m['tracks'],duration).filter(t=>t.poses.length>1).map(t=>({
      bone:t.bone,axis:t.axis,keys:rotationKeys(t,aspect).map(({time,degrees})=>({time,degrees}))
    }));
    if(tracks.length)return {format:'motion-keys/1',duration,tracks};
    throw Error('Fit the take in Perform and save its key poses before including it. Reference videos stay private.');
  }
  throw Error('This item has no exportable joint plan.');
}

export type AssetResolver=(id:string,version:string)=>string;
export async function bundle(resolve:AssetResolver,credit:CreditDraft,parts:ComponentRef[],assets:Asset[],items:StudioItem[],signal:AbortSignal,render?:{id:string;blob:Blob;sourceHash:string}){
  const {zipSync}=await import('three/examples/jsm/libs/fflate.module.js');
  const files:Record<string,Uint8Array>={};
  const components=[];
  let total=0;
  const limit=(size:number)=>{
    if(total+size>maxBytes)throw Error('Select fewer components. Local ZIP exports support up to 128 MiB of assets.');
  };
  for(const part of parts){
    signal.throwIfAborted();
    const asset=assets.find(a=>'catalog:'+a.id===part.id);
    const saved=items.find(i=>i.id===part.id);
    let bytes:Uint8Array<ArrayBuffer>,ext:string;
    const generated=render&&part.id===render.id&&part.kind==='model'&&part.version===render.sourceHash?render:undefined;
    if(generated){
      limit(generated.blob.size);
      bytes=new Uint8Array(await generated.blob.arrayBuffer());
      ext='glb';
    }else if(asset&&(asset.kind==='sound'||asset.kind==='model')){
      limit(asset.bytes);
      const response=await fetch(resolve(asset.id,part.version),{cache:'no-store',signal});
      if(!response.ok||Number(response.headers.get('content-length'))!==asset.bytes)throw Error('Project file changed or unavailable. Refresh the catalog and review your selection.');
      bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length!==asset.bytes)throw Error('Incomplete project file.');
      ext=asset.kind==='model'?'glb':mediaExt(asset.path)??'';
    }else if(saved&&saved.kind==='sound'&&saved.blob){
      limit(saved.blob.size);
      bytes=new Uint8Array(await saved.blob.arrayBuffer());
      ext=mediaExt(saved.filename??'')??'';
    }else if(saved&&(saved.kind==='animation'||saved.kind==='rig')){
      bytes=json(planData(saved));ext='json';
    }else throw Error('A component is missing. Review your selection.');
    if(!ext||!bytes.length)throw Error('Unsupported or empty file. Save the sound as a WAV before exporting.');
    limit(bytes.length);total+=bytes.length;
    const file:string=part.kind+'-'+(components.length+1)+'.'+ext;
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
    files[file]=bytes;
    components.push({kind:part.kind,title:part.title,file,sha256,bytes:bytes.length,triggers:part.triggers,
      ...(generated?{origin:'private-render',sourceHash:generated.sourceHash,review:'required'}:{})});
  }
  signal.throwIfAborted();
  const {title,signature,rights,license,notes}=credit;
  files['manifest.json']=json({format:'prop-dragon-package/1',title,signature,rights,proposedLicense:license,notes,starterCredit:credit.starterCredit,components});
  files['CREDITS.txt']=encode([title,(credit.starterCredit?'Prepared by ':'By ')+signature,rights,...(credit.starterCredit?[credit.starterCredit.terms]:[]),'Proposed license · '+license,notes,
    'Local review copy. Verify redistribution rights for all included files before sharing.'].join('\n'));
  const archive=zipSync(files,{level:0});
  return new Blob([archive as Uint8Array<ArrayBuffer>],{type:'application/zip'});
}
