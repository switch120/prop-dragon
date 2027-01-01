export type Pair={
  name:string;file:string;source:string;digest:string;supersedes?:string;packed?:string;dependencies:Record<string,string>;
  bytes:number;optimized:number;triangles:number;originalTriangles:number;caution:string;joints:number;clips:string[];
};
export type ReviewSet={game:string;items:Pair[]};
const hash=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
export function reviewSet(raw:string):ReviewSet{
  if(raw.length>1_000_000)throw Error('Large index');
  const data=JSON.parse(raw);
  if(typeof data?.game!=='string'||data.game.length>120||!Array.isArray(data.items)||data.items.length>500)
    throw Error('Invalid review set');
  const seen=new Set<string>();
  for(const r of data.items){
    if(!r||!hash(r.source)||!hash(r.digest)||seen.has(r.digest)||
      (r.supersedes!==undefined&&(!hash(r.supersedes)||r.supersedes===r.digest||r.supersedes===r.source))||
      typeof r.file!=='string'||!/^assets\/[\w./-]+\.glb$/.test(r.file)||r.file.includes('..')||
      ![r.name,r.caution].every(v=>typeof v==='string'&&v.length<200)||
      ![r.bytes,r.optimized,r.triangles,r.originalTriangles].every(n=>Number.isSafeInteger(n)&&n>0)||
      r.bytes>268435456||r.optimized>4000000||r.optimized>=r.bytes||
      !r.dependencies||typeof r.dependencies!=='object'||Array.isArray(r.dependencies)||
      !Object.entries(r.dependencies).every(([k,v])=>/^[\w-]+\.(?:png|jpg)$/.test(k)&&hash(v))||
      (Object.keys(r.dependencies).length?!hash(r.packed):r.packed!==undefined))throw Error('Invalid review pair');
    seen.add(r.digest);
  }
  return data;
}

// Callers must check the live file and its external
// dependencies against this index. Never infer a match from a display name.
export function preparedPair(a:{path:string;bytes:number},items:Pair[]){
  const matches=items.filter(p=>p.file===a.path);
  const replaced=new Set(matches.map(p=>p.supersedes));
  const current=matches.filter(p=>!replaced.has(p.digest)&&p.bytes===a.bytes);
  if(current.length>1)
    throw Error('Several saved copies match. Use Feedback → Optimizations to choose one.');
  if(matches.length&&!current.length)throw Error('The saved comparison is out of date. Choose a new copy.');
  return current[0];
}
