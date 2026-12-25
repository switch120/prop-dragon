import {NotFoundException} from '@nestjs/common';
import type {Request,Response} from 'express';
import {Matrix4} from 'three';
import {type Catalog,type Project} from './catalog';
import {gameRoot} from './paths';
import {nativeScene} from './native';
import {readSceneSource,type Asset} from './scan';
import {readSceneTriangles,ThumbnailQueue} from './thumbnails';
import {bounded,matrixValues,sceneLayout,scriptLayout,type Shape} from './scene-layout';

const layout=(item:Asset,source:string)=>item.kind==='procedural'?scriptLayout(source):sceneLayout(source);
// Thumbnail rows retry automatically. Here the user can retry immediately
// after correcting an installation issue, so only reuse successful frames.
const frames=new ThumbnailQueue(10,Date.now,0);

export async function buildFrame(root:string,assets:Asset[],item:Asset,source:string,signal:AbortSignal){
  const index=new Map<string,Asset>();
  for(const a of assets)for(const name of [a.path,...a.aliases])index.set(name,a);
  const shapes:Shape[]=[],buffers:Buffer[]=[],models=new Map<string,number>();
  const ancestors=new Set<string>();
  let visits=0,triangles=0,attempts=0;
  const traverse=async(asset:Asset,text:string,base:Matrix4,depth:number)=>{
    if(visits++>=16)return;
    ancestors.add(asset.id);
    for(const placement of layout(asset,text).items){
      signal.throwIfAborted();
      if(shapes.length>=256)break;
      const world=base.clone().multiply(placement.world);
      if(!bounded(world))continue;
      const transform=matrixValues(world);
      if(placement.shape){
        shapes.push({...placement.shape,transform});
        continue;
      }
      // Resolve only an exact reference in this mounted project's current
      // catalog. Never concatenate a scene-provided path into a file name.
      const child=index.get(placement.resource!);
      if(!child)continue;
      if(child.kind==='scene'&&depth<4&&visits<16&&!ancestors.has(child.id)){
        const data=await readSceneSource(root,child).catch(()=>undefined);
        if(data)await traverse(child,data,world,depth+1);
        else visits++;
      }else if(child.kind==='model'){
        let buffer=models.get(child.id);
        if(buffer===undefined&&attempts<12){
          attempts++;
          const bytes=await readSceneTriangles(root,child).catch(()=>null);
          buffer=bytes&&bytes.length%36===0&&bytes.length/36+triangles<=300000?buffers.push(bytes)-1:-1;
          models.set(child.id,buffer);
        }
        if(buffer===undefined||buffer<0)continue;
        const faces=buffers[buffer].length/36;
        if(faces+triangles>300000)continue;
        triangles+=faces;
        shapes.push({kind:'Triangles',transform,buffer});
      }
    }
    ancestors.delete(asset.id);
  };
  await traverse(item,source,new Matrix4(),0);
  return {shapes,buffers};
}

export async function serveScene(catalog:Catalog,doc:Project,item:Asset,mode:'inspect'|'frame',req:Request,res:Response){
  if(req.method!=='GET'||doc.id==='workshop'||req.headers['x-studio-preview']!=='local'||
     !item.version||req.query.v!==item.version||req.query.r!==doc.revision||
     !['scene','procedural'].includes(item.kind))throw new NotFoundException();
  const root=gameRoot(doc.id);
  const read=()=>readSceneSource(root,item).catch(()=>undefined);
  const current=()=>!catalog.failures.has(doc.id)&&catalog.entries.get(doc.id)?.revision===doc.revision;
  const source=await read();
  if(!source||!current())throw new NotFoundException();
  res.setHeader('Cache-Control','private, no-store');
  if(mode==='inspect'){
    const {items,outline}=layout(item,source);
    const limit=192*1024;
    res.json({source:source.slice(0,limit),truncated:source.length>limit,
      outline:outline.slice(0,512),more:outline.length>512,renderable:items.length>0});
    return;
  }
  const key=[doc.id,item.id,doc.revision].join('/');
  const image=await frames.get(key,async()=>{
    const signal=AbortSignal.timeout(40000);
    const {shapes,buffers}=await buildFrame(root,doc.assets,item,source,signal);
    if(!shapes.length||!current())return null;
    return nativeScene(shapes,buffers,item.kind==='procedural',signal);
  },()=>!res.destroyed&&current());
  if(res.destroyed)return;
  if(!current()||!await read())throw new NotFoundException();
  if(!image)return res.status(204).end();
  res.type('image/png').send(image);
}
