import {assetFormats} from '../shared/assets.mjs';
import type {StudioInput} from './studio-library';
import {bodies,readTracks,skeleton,validJoints} from './motion-library';

export const formats=assetFormats();
export const accept=[...formats.extensions,'json'].map(x=>'.'+x).join(',');
export const supported=(name:string)=>!!formats.kind(name)||/\.json$/i.test(name);
export const category=(name:string)=>formats.kind(name)??'plan';
export const icons={animation:'clapperboard',rig:'waypoints',sound:'audio-lines',model:'box',plan:'file-code'};
const invalid=()=>Error('Unsupported or damaged asset. Check its format and extension.');
export async function validateFile(file:File){
  if(!formats.kind(file.name))throw invalid();
  if(file.size>formats.limit(file.name))throw Error('Choose audio or pictures up to 20 MiB, other assets up to 64 MiB.');
  const raw=await file.arrayBuffer();
  if(!formats.check(file.name,new Uint8Array(raw),raw.byteLength))throw invalid();
  return raw;
}
const base=(s:string)=>s.replace(/\.[^.]+$/,'').trim().slice(0,100)||'Imported';
const safe=(s:string)=>s.replace(/[\\/:<>"|?*\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'_').trim().slice(0,85)||'Studio';

function validateStudio(item:StudioInput){
  const meta=item.meta??{};
  if(meta['aspect']!==undefined&&(!Number.isFinite(meta['aspect'])||Number(meta['aspect'])<=0))throw invalid();
  if(item.kind==='rig'){
    if(!validJoints(meta['joints'])||!bodies.some(body=>body===meta['body']))throw invalid();
  }else if(item.kind==='animation'){
    const duration=Number(meta['duration']),tracks=meta['tracks'];
    if(!Number.isFinite(duration)||duration<0||duration>86400||!Array.isArray(tracks)||
      readTracks(tracks,duration).length!==tracks.length||(!item.blob&&!tracks.length&&!item.notes))throw invalid();
    if(meta['cues']!==undefined&&(!Array.isArray(meta['cues'])||!meta['cues'].every(c=>c&&
      Number.isFinite(c.time)&&typeof c.text==='string'&&['During','After'].includes(c.phase))))throw invalid();
  }else if(item.kind!=='sound'||!item.blob)throw invalid();
  return item;
}

// Studio file = PDS1, little-endian JSON length, UTF-8 metadata, original media.
// Deliberately omit local project, item and target IDs. Users choose a new binding.
export function packStudio(item:StudioInput){
  validateStudio(item);
  const {kind,title,notes,meta,blob}=item;
  const filename=blob?item.filename:undefined;
  if(blob&&(!filename||formats.kind(filename)!==kind||!formats.mime(filename)))throw invalid();
  const json=new TextEncoder().encode(JSON.stringify({kind,title,notes,meta:meta??{},filename}));
  if(json.length+8>2**21)throw Error('The motion or rig data exceeds 2 MiB.');
  const header=new Uint8Array([80,68,83,49,0,0,0,0]);
  new DataView(header.buffer).setUint32(4,json.length,true);
  return new File([header,json,...blob?[blob]:[]],safe(title)+'.pd'+kind);
}

async function plan(file:File):Promise<StudioInput>{
  if(file.size>2**21)throw invalid();
  const data=JSON.parse(await file.text());
  const title=typeof data?.title==='string'&&data.title.trim()?data.title.slice(0,100):base(file.name);
  const notes=typeof data?.notes==='string'?data.notes:'';
  if(data?.format==='rig-plan/1')return validateStudio({kind:'rig',title,notes,
    meta:{body:data.body,joints:data.joints,aspect:data.aspect}});
  if(data?.format==='perform/1'&&Array.isArray(data.tracks)&&Array.isArray(data.direction)){
    const cues=data.direction.filter((d:{phase:string})=>d?.phase!=='Before');
    const before=data.direction.filter((d:{phase:string})=>d?.phase==='Before').map((d:{text:string})=>d.text).join('\n');
    // Perform exports local rotation keys. Recreate normalized handles with the same angles.
    const tracks=data.tracks.map((t:{bone:string;axis:string;keys:{time:number;degrees:number}[]})=>({
      index:-1,bone:t.bone,axis:t.axis,gain:1,poses:t.keys.map(({time,degrees})=>{
        const a=degrees*Math.PI/180;
        return {time,pivot:{x:.5,y:.5},tip:{x:.5+.4*Math.cos(a),y:.5-.4*Math.sin(a)}};
      })
    }));
    return validateStudio({kind:'animation',title,notes:before||(!tracks.length?'Performance reference':''),
      meta:{duration:data.duration,aspect:1,tracks,cues}});
  }
  throw invalid();
}
export async function unpackStudio(file:File):Promise<StudioInput>{
  if(/\.json$/i.test(file.name)){
    try{return await plan(file);}catch{throw Error('Choose a Prop Dragon rig plan or Perform JSON export.');}
  }
  const raw=await validateFile(file),kind=formats.kind(file.name)!,type=formats.mime(file.name);
  if(kind==='model')throw invalid();
  let item:StudioInput;
  if(!type){
    const length=new DataView(raw).getUint32(4,true);
    const {title,notes,meta,filename}=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,8,length)));
    const blob=filename?file.slice(length+8,file.size,formats.mime(filename)):undefined;
    item={kind,title,notes,meta,filename,blob};
  }else{
    const blob=file.slice(0,file.size,type);
    const meta=kind==='rig'?{body:'Biped',joints:skeleton('Biped'),aspect:1}:
      kind==='animation'?{tracks:[],duration:0,aspect:1}:{source:'File import',provenance:{filename:file.name}};
    if(kind==='rig'){
      const bitmap=await createImageBitmap(blob);
      meta.aspect=bitmap.width/bitmap.height;bitmap.close();
    }
    item={kind,title:base(file.name),notes:'',filename:file.name,blob,meta};
  }
  if(kind==='sound'&&item.blob){
    const digest=await crypto.subtle.digest('SHA-256',await item.blob.arrayBuffer());
    item.meta={...item.meta,sha256:Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')};
  }
  return validateStudio(item);
}
export async function uploadFile(file:File){
  if(/\.json$/i.test(file.name))return packStudio(await unpackStudio(file));
  if(!formats.mime(file.name))await unpackStudio(file);
  return file;
}
