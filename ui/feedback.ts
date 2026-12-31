import type {Asset} from './findings';
import type {WaveFormat} from '../api/wav';

export type Comparison={
  title:string;sha256:string;format?:WaveFormat;matched:boolean;pitch:number;
};
export type Capture={
  candidate?:Comparison;sourceHash?:string;clip?:string;seconds?:number;finding?:string;
  modelPath?:string;trigger?:string;backing?:string;gain?:number;
};
export type Feedback={
  fileHash?:string;id:string;asset:string;name:string;path:string;kind:Asset['kind'];version:string;
  dependencies:Record<string,string>;format?:WaveFormat;capture:Capture;
  use:string;note:string;removedDraft?:boolean;state:'draft'|'queued'|'removed';updated:string;
};
export type Review={pass:number;passes:Feedback[][]};
export const blankReview=():Review=>({pass:0,passes:[[]]});
export const reviewKey=(owner:string,project:string)=>'pd.feedback.v1.'+JSON.stringify([owner,project]);
export const displayName=(a:Asset)=>a.review?.label||a.name;
export function reason(a:Asset){
  if(a.kind!=='model'&&a.kind!=='sound')return '';
  return a.review?.reason||(!a.uses.length&&a.runtime?.length?'Check runtime use':'');
}
export function matches(a:Asset,query:string){
  if(query.startsWith('res://')){
    const path=a.id.startsWith('file:')?a.id.slice(5):a.path;
    return path.toLowerCase().replace(/^res:\/\//,'').startsWith(query.slice(6));
  }
  return !query||[...a.scriptRefs??[],...a.sceneUses?.flatMap(p=>[p.scene,p.node])??[],a.name,a.path,a.review?.label,a.review?.context,...a.aliases,...a.uses,
    ...a.gameLinks?.animation.flatMap(r=>[r.name,r.source])??[],...a.gameLinks?.rig.flatMap(r=>[r.name,r.source])??[],
    ...a.gameLinks?.sounds.flatMap(r=>[r.name,r.cue,r.path])??[],
    ...a.tags??[],...a.facts?.clips??[],...a.runtime??[],...a.indirect??[],...a.shaders??[]]
    .some(v=>v?.toLowerCase().includes(query));
}
export function feedback(a:Asset,capture:Capture):Feedback{
  return {id:crypto.randomUUID(),asset:a.id,name:displayName(a),kind:a.kind,path:a.path,
    version:String(a.version??a.mtime),fileHash:a.fileHash,format:a.wave,dependencies:{...a.referenceVersions},
    capture,use:capture.trigger||a.review?.context||'',note:'',state:'draft',updated:new Date().toISOString()};
}
// A stored hash alone is a baseline. Only a newly linked folder can confirm it.
export function originalState(row:Feedback,a:Asset|undefined,baseline?:string){
  if(!a)return 'missing';
  if(row.asset!==a.id||row.path!==a.path||!row.fileHash||!a.fileHash||
     !/^[a-f0-9]{64}$/.test(row.fileHash)||!/^[a-f0-9]{64}$/.test(a.fileHash))return 'unverified';
  if(row.fileHash!==a.fileHash)return 'changed';
  return baseline===row.fileHash?'matched':'saved';
}
export function conflict(row:Feedback,a?:Asset){
  if(!a||row.path!==a.path||row.asset!==a.id)return 'Source unavailable';
  if(row.kind==='model'&&row.asset.startsWith('file:')&&originalState(row,a)==='unverified')return 'Source unverified';
  if(row.fileHash?row.fileHash!==a.fileHash:row.version!==String(a.version??a.mtime))return 'Source changed';
  const deps=a.referenceVersions??{};
  if(Object.keys(deps).length!==Object.keys(row.dependencies).length||
    Object.entries(row.dependencies).some(([k,v])=>deps[k]!==v))return 'References changed';
  return '';
}
export function packet(project:string,title:string,review:Review,assets:Asset[]){
  const index=new Map(assets.map(a=>[a.id,a]));
  const items=review.passes[review.pass].filter(row=>row.state==='queued'&&!conflict(row,index.get(row.asset)));
  return {schema:'prop-dragon.feedback.v1',project,title,pass:review.pass+1,
    mode:'review-only',approved:false,items};
}

export function readReview(raw:string|null):Review{
  if(raw===null)return blankReview();
  const value=JSON.parse(raw);
  if(!Number.isInteger(value?.pass)||!Array.isArray(value.passes)||!value.passes[value.pass]||
    !value.passes.every((pass:unknown)=>Array.isArray(pass)&&pass.every(r=>
      r?.capture&&r.dependencies&&['id','name','path','version','asset','note','use'].every(k=>typeof r[k]==='string')
      &&['draft','queued','removed'].includes(r.state))))throw Error('Invalid feedback');
  return value;
}


// Treat a queue file as untrusted notes. Bind paths, labels and current formats
// from this catalog, and accept only matching versions of known assets.
export function restorePass(raw:string,project:string,assets:Asset[]):Feedback[]{
  const data=JSON.parse(raw);
  if(data?.project!==project||data.schema!=='prop-dragon.feedback.v1'||data.mode!=='review-only'||
     data.approved!==false||!Array.isArray(data.items)||!data.items.length)throw Error('Invalid project or export');
  const index=new Map(assets.map(a=>[a.id,a]));
  const text=(value:unknown,length=3000)=>{
    if(typeof value!=='string'||value.length>length)throw Error('Invalid text');
    return value;
  };
  const digest=(value:string)=>{
    if(!/^[0-9a-f]{64}$/.test(text(value,64)))throw Error('Invalid file fingerprint');
    return value;
  };
  return data.items.map((r:Feedback)=>{
    const a=index.get(r.asset);
    if(a?.id.startsWith('file:')&&a.kind==='model'&&!r.fileHash)throw Error('Unverified linked model');
    if(!a||a.kind!==r.kind||!['model','sound'].includes(a.kind)||r.state!=='queued'||
       conflict(r,a)||!text(r.note).trim())throw Error('Missing or stale asset');
    const c=r.capture,capture:Capture={};
    for(const key of ['clip','trigger','modelPath','backing','finding'] as const){
      if(c[key]!==undefined)capture[key]=text(c[key]);
    }
    for(const key of ['gain','seconds'] as const){
      if(Number.isFinite(c[key]))capture[key]=c[key];
    }
    if(c.sourceHash)capture.sourceHash=digest(c.sourceHash);
    if(c.candidate){
      const b=c.candidate,f=b.format;
      if(!Number.isFinite(b.pitch)||Math.abs(b.pitch)>24||typeof b.matched!=='boolean')throw Error('Invalid comparison');
      const format=f&&[f.rate,f.bits,f.channels].every(x=>Number.isInteger(x)&&x>0)?
        {rate:f.rate,bits:f.bits,channels:f.channels,pcm:f.pcm===true}:undefined;
      capture.candidate={title:text(b.title),sha256:digest(b.sha256),matched:b.matched,pitch:b.pitch,format};
    }
    return {...feedback(a,capture),note:r.note,use:text(r.use,200),state:'queued' as const};
  });
}
