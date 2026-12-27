import {brief,modes,type Recipe} from './foundation';
export type Kit={id:string;project?:string;name:string;recipe:Recipe;updated:number};
type Material={path:string;bytes:number;sha256:string};
type Index=Kit&{assets:Material[]};

function request<T>(r:IDBRequest<T>){
  return new Promise<T>((ok,fail)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
}
async function vault(){
  const db=indexedDB.open('pd-foundation-assets',1);
  db.onupgradeneeded=()=>{
    db.result.createObjectStore('files');
    db.result.createObjectStore('kits');
  };
  return request(db);
}
export async function remember(owner:string,kit:Kit,files:Record<string,Uint8Array>){
  const assets:Material[]=JSON.parse(new TextDecoder().decode(files['foundation.json'])).assets;
  const db=await vault();
  try{
    const tx=db.transaction(['files','kits'],'readwrite');
    const ready=new Promise<void>((ok,fail)=>{tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error);});
    for(const a of assets){
      // Some private WebKit sessions reject Blobs in IndexedDB. Store an exact
      // copy of just this asset's bytes. Existing Blob entries remain readable.
      tx.objectStore('files').put(new Uint8Array(files[a.path]).buffer,[owner,a.sha256]);
    }
    tx.objectStore('kits').put({...kit,assets},[owner,kit.id]);
    await ready;
  }finally{db.close();}
}
export async function purgeKits(owner:string,keys:string[],revision?:string){
  const db=await vault();
  try{
    const tx=db.transaction(['kits','files'],'readwrite');
    const items=tx.objectStore('kits'),files=tx.objectStore('files');
    const done=new Promise<void>((ok,fail)=>{tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error);});
    const all=items.getAll(IDBKeyRange.bound([owner],[owner,[]]));
    all.onsuccess=()=>{
      const retained=new Set<string>(),unused=new Set<string>();
      for(const kit of all.result as Index[]){
        const drop=kit.project?keys.includes(kit.project):kit.id===revision;
        if(drop)items.delete([owner,kit.id]);
        for(const a of kit.assets)(drop?unused:retained).add(a.sha256);
      }
      for(const hash of unused)if(!retained.has(hash))files.delete([owner,hash]);
    };
    await done;
  }finally{db.close();}
}
export async function history(owner:string):Promise<Index[]>{
  const db=await vault();
  try{
    const rows:Index[]=await request(db.transaction('kits').objectStore('kits').getAll(IDBKeyRange.bound([owner],[owner,[]])));
    return rows.sort((a,b)=>b.updated-a.updated);
  }finally{db.close();}
}
export async function getAsset(owner:string,hash:string):Promise<Blob>{
  const db=await vault();
  try{
    const file=await request<Blob|ArrayBuffer|undefined>(db.transaction('files').objectStore('files').get([owner,hash]));
    if(!file)throw Error('Asset missing on this device. Reopen the saved foundation.');
    return file instanceof ArrayBuffer?new Blob([file]):file;
  }finally{db.close();}
}
export const kitTitle=(k:Kit)=>k.name+' · '+modes[k.recipe.mode][0]+' · '+brief(k.recipe);
export function downloadFile(file:Blob,name:string){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(file);link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
