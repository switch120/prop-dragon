// Build one private index per combined review. Never put file contents on the
// public catalog, a receipt or an MCP response.
import {assetId,assetVersion} from './scan';
import {controllerIndex} from './copper-links';
import {inspect2D} from './copper-2d';
import {codeLines} from './copper-evidence';
import {integrationFlow} from './copper-flow';
import {briefFlow} from './copper-brief';
import type {FileHandle} from 'node:fs/promises';
import type {Stats} from 'node:fs';
import {join} from 'node:path';

export type SourceEntry={path:string;version:string;bytes:number};
type OpenSource=(file:string,max:number)=>Promise<{fd:FileHandle;info:Stats}>;

// Method locations help the host read a small range without exposing source
// text. They describe declarations, not proof that a function runs.
function methods(file:string,files:Map<string,string>){
  const lines=codeLines(files.get(file)??'');
  const result:{name:string;line:number}[]=[];
  for(const [index,text] of lines.entries()){
    const m=/^(?:static\s+)?func\s+([a-zA-Z_]\w{0,71})\s*\(/.exec(text);
    if(m)result.push({name:m[1],line:index+1});
    if(result.length>20)break;
  }
  return result.length?{methods:result.slice(0,20),methodsTruncated:result.length>20}:undefined;
}

export async function projectIndex(root:string,entries:SourceEntry[],priority:string[],openSource:OpenSource){
  const files=new Map<string,string>();
  const preferred=new Set(priority);
  let budget=8*1024*1024;
  const ordered=entries.slice().sort((a,b)=>Number(preferred.has(b.path))-Number(preferred.has(a.path)));
  for(const {path,version,bytes} of ordered){
    if(files.size>=384)break;
    if(bytes>budget||path.length>240)continue;
    budget-=bytes;
    const {fd,info}=await openSource(join(root,path),2*1024*1024);
    try{
      if(assetVersion(info)!==version||info.size!==bytes)throw Error('Source changed');
      const buffer=Buffer.alloc(bytes);
      if((await fd.read(buffer,0,bytes,0)).bytesRead!==bytes||assetVersion(await fd.stat())!==version)throw Error('Source changed');
      if(!buffer.includes(0))files.set(path,buffer.toString('utf8'));
    }finally{await fd.close();}
  }
  const trace=controllerIndex(files);
  const scope={indexed:files.size,available:entries.length,truncated:files.size!==entries.length};
  function scenes(query:string){
    const folded=(s:string)=>s.toLowerCase().replace(/[ _-]/g,'');
    const needle=folded(query);
    const all=[];
    for(const [path,text] of files){
      if(!path.toLowerCase().endsWith('.tscn'))continue;
      const scene=inspect2D(path,text,files);
      if(!scene)continue;
      all.push(scene);
    }
    const paths=all.filter(s=>s.path===query);
    // Prefer path matches. If the artist knows only the sprite or clip
    // name, look in extracted sprite metadata, never arbitrary scene text.
    const byPath=all.filter(s=>needle&&folded(s.path).includes(needle));
    const hits=paths.length?paths:byPath.length?byPath:all.filter(s=>
      needle.length>=2&&s.sprites.some(sprite=>[
        sprite.node,sprite.texture?.path,sprite.autoplay,sprite.animation,sprite.framesFile,
        ...(sprite.animations??[]).flatMap(a=>[a.clip,...a.sheets])
      ].some(name=>name&&folded(name).includes(needle))));
    return {all,hits};
  }
  function sceneDetail(scene:NonNullable<ReturnType<typeof inspect2D>>,task?:string,brief=false,question?:string){
    // Timer details share the metadata budget with sprites. Enrich only
    // after matching, so a task cannot change which scene is selected.
    if(task)scene=inspect2D(scene.path,files.get(scene.path)!,files,true)??scene;
    const refs=trace([scene.path]);
    const controllers=refs.slice(0,5).map(({file,...binding},i)=>({
      file,binding,...(!brief&&i<2?methods(file,files):undefined)
    }));
    const owners=[...new Set([...scene.scripts,...controllers.map(c=>c.file)])];
    const downstream=question?trace.downstream([scene.path,...owners]):undefined;
    const weak=new Set(refs.filter(t=>t.weak&&!scene.scripts.includes(t.file)).map(t=>t.file));
    const flow=integrationFlow(files,owners,task,question,{downstream,weak});
    return {...scene,assetId:assetId(scene.path),controllers,flow:brief?briefFlow(flow):flow,controllersTruncated:refs.length>controllers.length};
  }
  return {files,scope,trace,scenes,sceneDetail};
}
export type ProjectIndex=Awaited<ReturnType<typeof projectIndex>>;
