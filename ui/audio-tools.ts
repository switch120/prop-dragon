import {waveFormat,type WaveFormat} from '../api/wav';
import {analyze, type Analysis} from './dsp';

export type Credit = {
  manifest:string; description:string; expected:string; warning:string;
  sources:{id:string;title:string;creator:string;license:string;evidence:string;url:string}[];
};
export type Cue = {
  name:string;id:string;path:string;kind:string;version?:string;mtime:number;
  bytes:number;uses:string[];cueKeys?:string[];wave?:WaveFormat;runtime?:string[];review?:{context?:string;reason?:string};tags?:string[];credit?:Credit;
};
export type Sound = {
  key:string; title:string; category:string; tags:string[]; duration?:number;
  waveform?:number[]; url?:string; file?:File; sha256?:string; cue?:Cue;
  savedId?:string; storage?:string; fromProject?:boolean; savedHash?:string; origin?:string; provenance?:Record<string,unknown>;
};
export type Decoded = {
  format?:WaveFormat;pcm:Float32Array; meta:Analysis; peaks:number[]; digest:string;
};
export const rate = 24000;
const maxBytes=20*1024*1024;

export function projectSound(project:string,cue:Cue):Sound {
  return {key:project+':'+cue.id+':'+(cue.version??cue.mtime),
    title:cue.name,category:'Project',tags:[...cue.tags??[],cue.path,...cue.uses,...cue.runtime??[],cue.review?.context??'',cue.credit?.description??''],
    url:'/api/projects/'+project+'/assets/'+cue.id+'/file?v='+(cue.version??cue.mtime),cue};
}

export function score(sound:Sound,query:string) {
  const search=(sound.title+' '+sound.category+' '+sound.tags.join(' ')).toLowerCase();
  const terms=query.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
  return terms.reduce((total,term)=>{
    const stem=term.length>3?term.replace(/(ing|ed|s)$/,''):term;
    if(['of','a','the','on','in','me','at','with','an','and','to','for'].includes(stem))return total;
    return total + (search.includes(stem)?2:0) + (sound.title.toLowerCase().includes(stem)?1:0);
  },0);
}

export function peaks(pcm:Float32Array){
  const bins=new Array<number>(124).fill(0);
  for(let i=0;i<pcm.length;i++){
    const k=Math.floor(i*bins.length/pcm.length);
    bins[k]=Math.max(bins[k],Math.abs(pcm[i]));
  }
  const max=Math.max(.001,...bins);
  return bins.map(v=>4+96*Math.sqrt(v/max));
}

export function smallWave(audio:Pick<AudioBuffer,'length'|'getChannelData'|'numberOfChannels'>){
  const bins=new Array<number>(48).fill(0);
  for(let c=0;c<audio.numberOfChannels;c++){
    const data=audio.getChannelData(c);
    for(let i=0;i<bins.length;i++){
      const end=Math.floor((i+1)*audio.length/bins.length);
      for(let j=Math.floor(i*audio.length/bins.length);j<end;j++)bins[i]=Math.max(bins[i],Math.abs(data[j]));
    }
  }
  const max=Math.max(...bins)||1;
  return bins.map(v=>v/max);
}

async function readBytes(sound:Sound,signal:AbortSignal){
  if((sound.cue?.bytes ?? sound.file?.size ?? 0)>maxBytes)throw Error('Use the asset player for files over 20 MiB.');
  let bytes:ArrayBuffer;
  if(sound.file)bytes=await sound.file.arrayBuffer();
  else {
    if(!sound.url?.startsWith('/api/'))throw Error('Only local audio can be analyzed.');
    const r=await fetch(sound.url,{signal});
    if(!r.ok || Number(r.headers.get('content-length'))>maxBytes)throw Error('Audio unavailable for analysis.');
    bytes=await r.arrayBuffer();
  }
  signal.throwIfAborted();
  if(bytes.byteLength>maxBytes)throw Error('Use the asset player for files over 20 MiB.');
  return bytes;
}

export async function readSamples(sound:Sound,signal:AbortSignal,hz:number){
  const bytes=await readBytes(sound,signal);
  const buffer=await new OfflineAudioContext(1,1,hz).decodeAudioData(bytes);
  signal.throwIfAborted();
  return buffer;
}

export async function decode(sound:Sound,signal:AbortSignal):Promise<Decoded>{
  const bytes=await readBytes(sound,signal);
  // decodeAudioData transfers ownership of the input buffer.
  const format=waveFormat(new Uint8Array(bytes));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  if(sound.sha256 && digest!==sound.sha256)throw Error('Starter file changed. Rebuild the library.');
  const buffer=await new OfflineAudioContext(1,1,rate).decodeAudioData(bytes);
  signal.throwIfAborted();
  if(buffer.duration>180)throw Error('Use the asset player for tracks over three minutes.');
  const pcm=new Float32Array(buffer.length);
  for(let c=0;c<buffer.numberOfChannels;c++){
    const data=buffer.getChannelData(c);
    for(let i=0;i<pcm.length;i++)pcm[i]+=data[i]/buffer.numberOfChannels;
  }
  return {pcm,digest,format,meta:analyze(pcm,rate),peaks:peaks(pcm)};
}

export function evidence(sound:Sound, audio?:Decoded|null) {
  if(sound.savedHash&&audio&&sound.savedHash!==audio.digest)return 'Saved file changed · Check source';
  const recipe=sound.provenance?.['preset'];
  if(sound.savedId&&sound.savedHash&&sound.savedHash===audio?.digest&&sound.origin==='Prop Dragon preset'&&
     sound.provenance?.['source']===sound.origin&&typeof recipe==='string'&&recipe.trim()){
    return recipe+' · Synthesized from a Prop Dragon preset · No sampled recordings. Check rights for any audio you add.';
  }
  if(sound.savedId)return (sound.origin||'Local copy')+' · Verify rights before reuse';
  if(sound.sha256||sound.key.startsWith('workshop:'))return 'Original synthesis · No sampled recordings';
  const credit=sound.cue?.credit;
  if(credit?.expected && audio && credit.expected!==audio.digest)return 'File changed · License record may be stale';
  if(credit?.warning)return credit.warning;
  if(!credit?.sources.length)return 'Rights unknown · Review required';
  return credit.expected && audio ? 'File matches source record · Verify rights' : 'Recorded claims · Verify rights';
}
