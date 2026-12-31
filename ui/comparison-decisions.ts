import type {Pair} from '../api/review-set';

export type Choice='Needs attention'|'Flagged'|'Prefer A'|'Prefer B';
export type Decision={choice:Choice;note:string;copy?:string;bytes?:number;updated?:number};
type Fingerprints=Pick<Pair,'source'|'packed'|'digest'>;
// Keep the original storage key. A new filename alone does not change the pair.
export function decisionKey(scope:string,p:Fingerprints){
  return JSON.stringify(['optimization/1',scope,p.source,p.packed,p.digest]);
}

export function readDecision(raw:string|null):Decision|undefined{
  if(!raw)return;
  try{
    const v=JSON.parse(raw);
    if(!['Needs attention','Flagged','Prefer A','Prefer B'].includes(v?.choice)||typeof v.note!=='string'||v.note.length>3000)return;
    return {choice:v.choice,note:v.note,copy:typeof v.copy==='string'?v.copy.slice(0,255):undefined,
      bytes:Number.isSafeInteger(v.bytes)?v.bytes:undefined,updated:Number.isFinite(v.updated)?v.updated:undefined};
  }catch{return;}
}

// Only inspect this member's project. Size skips unnecessary reads but is never
// sufficient to identify the original. The caller must match its SHA-256 too.
export function projectDecisions(store:Storage,scope:string,bytes:number){
  const prefix=JSON.stringify(['optimization/1',scope]).slice(0,-1)+',';
  const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  const rows=[];
  for(let i=0;i<store.length;i++){
    const key=store.key(i);
    if(!key?.startsWith(prefix))continue;
    try{
      const [,,source,packed,digest]=JSON.parse(key);
      if(!hash(source)||!hash(digest)||packed!==null&&!hash(packed)||decisionKey(scope,{source,packed,digest})!==key)continue;
      const value=readDecision(store.getItem(key));
      if(value&&(value.bytes===undefined||value.bytes===bytes))rows.push({...value,source:String(source),digest:String(digest),key});
    }catch{/* Skip malformed entries without hiding other decisions. */}
  }
  return rows.sort((a,b)=>(b.updated??0)-(a.updated??0));
}
