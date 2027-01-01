import {GameIndex,gameSource} from '../api/game-links';
import {maxPacket} from '../api/motion-data';
import type {Sound} from './audio-tools';
import {supported,formats} from './asset-transfer';
import type {Asset} from './findings';

// Only the static build embeds the sample. Never probe localhost for a bridge.
export const workshop: {model:string;thumb:string;logo:string;download:string;pilot?:{emailLogin?:boolean;appleLogin?:boolean;starter?:string;eventHost?:string;client:string;api:string;origin:string;domain:string}}|null=
  JSON.parse(document.getElementById('pd-workshop')?.textContent||'null');

const maxBytes=64*1024*1024;
type Item={asset:Asset;blob:Blob;url?:string;preview?:string};
function item(id:string,path:string,blob:Blob):Item{
  return {blob,asset:{id,path,name:id==='rig'?'Beacon':path.split('/').pop()!,kind:'model',
    bytes:blob.size,mtime:blob instanceof File?blob.lastModified:0,aliases:[],uses:[],geometryPending:true}};
}
function release(entry:Item){if(entry.url)URL.revokeObjectURL(entry.url);}
async function digest(bytes:ArrayBuffer){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}

// A read-only, user-selected folder. The provider manages sync.
// Keep lightweight File handles. Opening a model can hydrate an online-only file.
export class BrowserLibrary {
  private temporary=new Map<string,Item>();
  private folder=new Map<string,Item>();
  name='';
  files:File[]=[];
  gameSounds:Sound[]=[];
  assets(){return [...this.folder.values(),...this.temporary.values()].map(i=>i.asset);}
  sample(){
    if(!this.temporary.has('rig')){
      const data=Uint8Array.from(atob(workshop!.model),s=>s.charCodeAt(0));
      this.temporary.set('rig',item('rig','Beacon.glb',new Blob([data],{type:'model/gltf-binary'})));
    }
    return this.temporary.get('rig')!.asset;
  }
  async import(file:import('./revisions').CloudFile,projectId?:string){
    if(!/\.glb$/i.test(file.name)||file.size>maxBytes||file.size<20)
      throw Error('Choose a self-contained GLB up to 64 MiB.');
    const bytes=await file.arrayBuffer(),view=new DataView(bytes);
    if(view.getUint32(0)!==0x676c5446||view.getUint32(4,true)!==2||view.getUint32(8,true)!==bytes.byteLength)
      throw Error('Choose a valid GLB 2.0 file.');
    const id=projectId?'project:'+projectId:file.creation?'creation:'+file.creation.key:await digest(bytes);
    if(projectId&&this.temporary.has(id)){
      release(this.temporary.get(id)!);this.temporary.delete(id);
    }
    if(file.creation){
      const prior=this.temporary.get(id);
      if((prior?.asset.creation?.revision.version||0)>file.creation.revision.version)throw Error('Refresh My Creations.');
      const entry=item(id,file.name,file);
      entry.asset.creation=file.creation;
      entry.asset.version=String(file.creation.revision.version);
      if(!prior&&this.temporary.size>=50)throw Error('Temporary list full. Reload to clear it.');
      if(prior)release(prior);
      this.temporary.set(id,entry);
    }
    if(!this.temporary.has(id)){
      const used=[...this.temporary.values()].reduce((n,i)=>n+i.asset.bytes,0);
      if(used+file.size>128*1024*1024||this.temporary.size>=50)throw Error('Temporary list full. Reload to clear it.');
      this.temporary.set(id,item(id,file.name,file));
    }
    return this.temporary.get(id)!.asset;
  }
  async linkGame({models,index,audio}:Awaited<ReturnType<typeof inspectGame>>){
    const first=await this.link(models,true);
    // Only the model inspector consumes these local File handles.
    const keys=index.soundKeys();
    this.gameSounds=audio.map(file=>{
      const path=file.webkitRelativePath.split('/').slice(1).join('/'),id='file:'+path;
      const version=file.size+'-'+file.lastModified;
      return {file,key:id+':'+version,title:file.name,category:'Game',tags:[path],
        cue:{id,name:file.name,version,kind:'sound',path,cueKeys:keys.get(path),bytes:file.size,mtime:file.lastModified,uses:[]}};
    });
    const rows=this.assets().map(asset=>({path:asset.id.slice(5),aliases:[],asset,scriptRefs:asset.scriptRefs,gameLinks:asset.gameLinks,sceneUses:asset.sceneUses}));
    index.connect(rows,new Set(this.gameSounds.map(s=>s.cue!.path)));
    for(const row of rows){row.asset.gameLinks=row.gameLinks;row.asset.sceneUses=row.sceneUses;row.asset.scriptRefs=row.scriptRefs;}
    return first;
  }
  async link(files:File[],game=false){
    // Game roots retain lazy, read-only File handles. Use the motion viewer's
    // limit here without expanding the limits for imports or project uploads.
    const assets=files.filter(f=>supported(f.name)&&f.size>0&&f.size<=(game&&/\.glb$/i.test(f.name)?maxPacket:formats.limit(f.name)||2**21)&&
      f.webkitRelativePath&&!f.webkitRelativePath.split('/').some(part=>part.startsWith('.')));
    if(!game&&(!assets.length||assets.length>500))throw Error('Choose a folder with 1–500 supported assets.');
    const models=assets.filter(f=>formats.kind(f.name)==='model');
    const entries=await Promise.all(models.map(async file=>{
      const path=file.webkitRelativePath;
      const id=game?'file:'+path.split('/').slice(1).join('/'):'drive-'+await digest(new TextEncoder().encode(JSON.stringify([path,file.size,file.lastModified])).buffer);
      const result=item(id,path,file);
      if(game)result.asset.version=file.size+'-'+file.lastModified;
      return result;
    }));
    this.unlink();
    this.files=assets;
    this.name=assets[0]?.webkitRelativePath.split('/')[0]??'';
    for(const entry of entries)this.folder.set(entry.asset.id,entry);
    return entries[0]?.asset;
  }
  async identify(id:string){
    const entry=this.folder.get(id);
    if(!entry)throw Error('Model no longer available');
    return entry.asset.fileHash??=await digest(await entry.blob.arrayBuffer());
  }
  retainImports(old:BrowserLibrary,reuseModels=true){
    for(const [id,entry] of old.temporary)this.temporary.set(id,entry);
    old.temporary.clear();
    if(!reuseModels)return;
    for(const [id,entry] of this.folder){
      const previous=old.folder.get(id);
      if(previous&&previous.asset.fileHash===entry.asset.fileHash&&previous.asset.version===entry.asset.version&&previous.asset.path===entry.asset.path){
        entry.url=previous.url;
        entry.preview=previous.preview;
        entry.asset={...entry.asset,facts:previous.asset.facts,tags:previous.asset.tags,geometryPending:previous.asset.geometryPending};
        previous.url=undefined;
      }
    }
  }
  // Use the very same revision as the downloadable blob.
  creationFile(id:string){
    const blob=this.temporary.get(id)?.blob;
    return blob instanceof File?blob as import('./revisions').CloudFile:undefined;
  }
  url(id:string){
    const entry=this.folder.get(id)??this.temporary.get(id);
    if(!entry)throw Error('Model no longer available');
    return entry.url??=URL.createObjectURL(entry.blob);
  }
  preview(id:string){return (this.folder.get(id)??this.temporary.get(id))?.preview;}
  recordInspection(id:string,facts?:Asset['facts'],tags?:string[]){
    const entry=this.folder.get(id)??this.temporary.get(id);
    if(entry)entry.asset={...entry.asset,facts,tags,geometryPending:false};
  }
  rememberPreview(id:string,preview:string){
    const entry=this.folder.get(id)??this.temporary.get(id);
    if(entry)entry.preview=preview;
  }
  unlink(){this.folder.forEach(release);this.folder.clear();this.files=[];this.gameSounds=[];this.name='';}
  dispose(){this.unlink();this.temporary.forEach(release);this.temporary.clear();}
}

import {controls,gameDetails,type GameInfo} from '../api/game-details';
import {releaseFile,releaseFileLimit,releaseHint} from '../api/release-targets';
import type {Indexed} from './game-organizer';

export async function inspectGame(files:File[]){
  const path=(f:File)=>f.webkitRelativePath.split('/').slice(1).join('/');
  const config=files.find(f=>path(f)==='project.godot');
  if(!config||!config.size||config.size>2097152)throw Error('Choose the Godot root with project.godot directly inside it.');
  const nested=files.filter(f=>path(f).endsWith('/project.godot')).map(f=>path(f).slice(0,-13));
  const safe=files.filter(f=>!path(f).split('/').some(p=>p.startsWith('.')||/^(?:builds?|out|dist|node_modules|exports?|vendor|cache|tmp|backups?)$/i.test(p)||/secret|password|credential|token|api[_-]?key/i.test(p))&&!nested.some(dir=>path(f).startsWith(dir)));
  const game:GameInfo={...gameDetails(await config.text(),config.webkitRelativePath.split('/')[0]),scripts:0,inputHelp:false,rawKeys:[]};
  const catalog:Indexed[]=[],index=new GameIndex(),audio:File[]=[];
  for(const f of safe){
    if(releaseFile.test(path(f))&&f.size<=releaseFileLimit){
      try{game.releaseHints.push(...releaseHint(path(f),await f.text()));}
      catch{/* Optional project notes may disappear during a save. */}
      continue;
    }
    const ext=f.name.toLowerCase().split('.').pop()!;
    if(/^(?:combat_)?cues\.json$/.test(f.name)&&f.size<=2097152){
      try{
        const sheet=JSON.parse(await f.text());
        if(Array.isArray(sheet?.cues))for(const row of sheet.cues){
          for(const name of [row?.file,...(Array.isArray(row?.files)?row.files:[])]){
            if(typeof name==='string'&&/^[^/\\]+\.(wav|ogg|mp3)$/i.test(name))
              index.cue(row.id,path(f).slice(0,-f.name.length)+name,path(f));
          }
        }
      }catch{/* An optional cue sheet can be incomplete during a save. */}
    }
    if(['wav','mp3','ogg'].includes(ext)&&f.size>0)audio.push(f);
    if(!['glb','gd','tscn','tres','wav','ogg','mp3','png','jpg','webp','svg','cs','gdshader'].includes(ext))continue;
    if(['gd','tscn','tres'].includes(ext)&&f.size<=2097152){
      const text=await f.text();
      index.sources.set(path(f),gameSource(path(f),text));
      if(ext==='gd'){
        const info=controls(text.replace(/#[^\n]*/g,''));
        game.scripts++;game.inputHelp||=info.help;
        if(info.raw&&game.rawKeys.length<12)game.rawKeys.push(path(f));
      }
    }
    catalog.push({id:'file:'+path(f),name:f.name,kind:ext,mtime:f.lastModified,version:f.size+'-'+f.lastModified});
  }
  return {game,catalog,index,audio,models:safe.filter(f=>/\.glb$/i.test(f.name)&&f.size<=maxPacket&&f.size>=20)};
}
export type Directory=FileSystemDirectoryHandle&{values():AsyncIterableIterator<Directory|FileSystemFileHandle>};
export async function gameFiles(root:Directory){
  const files:File[]=[];
  async function walk(dir:Directory,prefix:string){
    const entries=[];
    for await(const entry of dir.values())if(!entry.name.startsWith('.'))entries.push(entry);
    if(dir!==root&&entries.some(e=>e.name==='project.godot'))return;
    for(const e of entries){
      if(e.kind==='directory'){
        if(!/^(?:builds?|out|dist|node_modules|exports?|vendor|cache|tmp|backups?)$/i.test(e.name))await walk(e,prefix+e.name+'/');
      }else if(dir===root&&releaseFile.test(e.name)||/^(?:combat_)?cues\.json$/.test(e.name)||/\.(?:godot|glb|gd|tscn|tres|wav|ogg|mp3|png|jpg|webp|svg|cs|gdshader)$/i.test(e.name)){
        let file;
        try{file=await e.getFile();}
        catch(error){if(releaseFile.test(e.name))continue;throw error;}
        Object.defineProperty(file,'webkitRelativePath',{value:prefix+file.name});
        files.push(file);
      }
    }
  }
  await walk(root,root.name+'/');
  return files;
}
