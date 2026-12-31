import type {Asset} from './findings';
import type {Review} from './feedback';
import {readReview,reviewKey} from './feedback';
import {categoryKey,readCategories} from './asset-categories';

// The grant is never stored. These records only describe the user's last
// confirmed choice on this browser for one account and one project.
export type GameIdentity={name:string;root:string;config:string};
export const gameKey=(owner:string,id:string)=>'pd.game-link.v1.'+JSON.stringify([owner,id]);
export function identity(owner:string,id:string):GameIdentity|undefined{
  const raw=localStorage.getItem(gameKey(owner,id));
  if(!raw)return;
  const value=JSON.parse(raw);
  if(typeof value?.name!=='string'||typeof value.root!=='string'||typeof value.config!=='string')throw Error('Invalid game link');
  return value;
}
export async function fingerprint(file:Blob){
  const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function identifyGame(files:File[],name:string):Promise<GameIdentity>{
  const config=files.find(f=>f.webkitRelativePath.split('/').slice(1).join('/')==='project.godot')!;
  return {name,root:config.webkitRelativePath.split('/')[0],config:await fingerprint(config)};
}
export type Decision={kind:'duplicate'|'different'|'relink';name:string;detail:string;paths?:string[]};
type Categories=ReturnType<typeof readCategories>;
type Match={asset:Asset;hash:string};

// Never transfer a label merely because the filename, byte count and date match.
// Only read models with saved local work, or same-size candidates for a missing one.
export async function reconcile(assets:Asset[],review:Review,categories:Categories,hash:(a:Asset)=>Promise<string>,renames:boolean,redirect=new Map<string,string>()){
  const index=new Map(assets.map(a=>[a.id,a])),memo=new Map<string,string>();
  const moves=new Set<string>();
  const identify=async(a:Asset)=>{
    let result=memo.get(a.id);
    if(!result){result=await hash(a);memo.set(a.id,result);}
    a.fileHash=result;
    return result;
  };
  const match=async(id:string,expected?:string,size?:number):Promise<Match|undefined>=>{
    const a=index.get(id);
    if(a){
      const actual=await identify(a);
      if(expected&&actual!==expected)return;
      return {asset:a,hash:actual};
    }
    if(!expected||!renames||!size)return;
    let found:Match|undefined;
    for(const candidate of assets){
      if(candidate.bytes!==size||await identify(candidate)!==expected)continue;
      if(found)return; // identical copies are ambiguous
      found={asset:candidate,hash:expected};
    }
    return found;
  };
  const path=(old:string,a:Asset)=>moves.add(old+' → '+a.path);
  for(const row of review.passes.flat()){
    if(!row.asset.startsWith('file:')||row.kind!=='model')continue;
    const target=await match(row.asset,row.fileHash,Number(row.version.split('-')[0]));
    if(!target)continue;
    const {asset:a,hash:h}=target;
    // Legacy notes have no proof of content. Require explicit confirmation
    // for a matching version, never adopt a different version on their behalf.
    if(!row.fileHash&&row.version!==a.version)continue;
    if(!row.fileHash||a.path!==row.path){
      if(!renames)continue;
      path(row.path,a);redirect.set(row.asset,a.id);
      Object.assign(row,{asset:a.id,path:a.path,name:a.name,version:a.version,fileHash:h});
    }
  }
  const proofs=new Map(categories.proofs);
  for(const [id,label] of [...categories.overrides]){
    if(!id.startsWith('file:'))continue;
    const saved=proofs.get(id);
    const target=await match(id,saved?.hash,saved?.size);
    if(!target)continue;
    const {asset:a,hash:h}=target;
    if(saved&&a.id===id)continue;
    if(!renames||a.id!==id&&categories.overrides.has(a.id))continue;
    path(id.slice(5),a);redirect.set(id,a.id);
    categories.overrides.delete(id);categories.overrides.set(a.id,label);
    proofs.delete(id);proofs.set(a.id,{hash:h,size:a.bytes});
  }
  if(proofs.size)categories.proofs=proofs;
  return [...moves];
}

// Stage all local changes before prompting. Declining must leave every pass,
// category, disconnected view and last-known project completely untouched.
export async function prepareLinks(owner:string,id:string,game:GameIdentity,assets:Asset[],hash:(a:Asset)=>Promise<string>,rescan:boolean){
  const keys=[gameKey(owner,id),reviewKey(owner,id),categoryKey(owner,id)];
  const before=keys.map(k=>localStorage.getItem(k));
  const prior=identity(owner,id);
  const review=readReview(before[1]),categories=readCategories(keys[2]);
  const redirect=new Map<string,string>();
  // Capture the prior baselines before a confirmed legacy relink can create one.
  const baselines=new Map(review.passes.flat().flatMap(r=>
    r.kind==='model'&&r.asset.startsWith('file:')&&r.fileHash?[[r.id,r.fileHash] as const]:[]));
  const moves=await reconcile(assets,review,categories,hash,!rescan,redirect);
  const changed=prior&&(prior.root!==game.root||prior.config!==game.config);
  const paths=[...(changed?[prior.root+'/project.godot → '+game.root+'/project.godot']:[]),...moves];
  const after=[JSON.stringify(game),moves.length&&before[1]?JSON.stringify(review):before[1],
    moves.length&&before[2]?JSON.stringify({active:categories.active,overrides:[...categories.overrides],custom:true,proofs:[...categories.proofs??[]]}):before[2]];
  function commit(){
    if(keys.some((key,i)=>localStorage.getItem(key)!==before[i]))throw Error('Local work changed. Reconnect to check again.');
    const written:number[]=[];
    try{
      for(const [i,key] of keys.entries())if(after[i]!==before[i]){
        localStorage.setItem(key,after[i]!);written.push(i);
      }
    }catch(e){
      for(const i of written){
        const raw=before[i];if(raw===null)localStorage.removeItem(keys[i]);else localStorage.setItem(keys[i],raw);
      }
      throw e;
    }
  }
  return {paths,commit,redirect,baselines};
}
