import {type LibraryReport,type ModelPair} from '../api/hybrid-review';
import {maxPacket} from '../api/motion-data';

export type MatchedPair={file:File;model:ModelPair;report:LibraryReport};
export async function identity(bytes:ArrayBuffer){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

// Hash sequentially and retain handles only. A name, list position or matching clip
// title is insufficient evidence for comparing two different rigs.
export async function indexCandidates(files:File[],report:LibraryReport,signal:AbortSignal){
  if(!files.length||files.length>1024||files.reduce((sum,f)=>sum+f.size,0)>2**31)
    throw Error('Choose up to 1,024 GLBs totaling at most 2 GiB.');
  const expected=new Set(report.models.map(m=>m.candidate));
  const found=new Map<string,File>();
  for(const file of files){
    signal.throwIfAborted();
    if(!/\.glb$/i.test(file.name)||file.size>maxPacket||file.size<20)continue;
    const key=await identity(await file.arrayBuffer());
    signal.throwIfAborted();
    if(expected.has(key))found.set(key,file);
  }
  return found;
}
export async function verifyPair(match:MatchedPair,source:ArrayBuffer,candidate:ArrayBuffer){
  if(!match.report.models.includes(match.model)||match.model.source!==await identity(source)||
     match.model.candidate!==await identity(candidate))throw Error('File changed. Reload the matching library and model.');
}
