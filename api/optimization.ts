import {NotFoundException} from '@nestjs/common';
import {createHash} from 'node:crypto';
import {readFile,realpath,stat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import type {Request,Response} from 'express';
import {assetFile,serveMedia} from './media';
import {desktop,gameRoot,nativeProjects} from './paths';
import {reviewSet} from './review-set';

function directory(id:string){
  if(!desktop||!/^[a-f0-9]{16}$/.test(id)||!nativeProjects().includes(id))throw new NotFoundException();
  return join(desktop,'optimizations',id);
}
export async function optimizationList(id:string){
  const file=join(directory(id),'index.json');
  try{
    if(await realpath(file)!==file||(await stat(file)).size>1000000)throw Error();
    return reviewSet(await readFile(file,'utf8'));
  }catch(e){
    if((e as NodeJS.ErrnoException).code==='ENOENT')return {game:'',items:[]};
    throw new NotFoundException();
  }
}
async function check(root:string,path:string,digest:string){
  const {fd}=await assetFile(root,path,true).catch(()=>{throw new NotFoundException();});
  try{
    if(createHash('sha256').update(await fd.readFile()).digest('hex')!==digest)throw new NotFoundException();
  }finally{await fd.close();}
}
export async function optimizationMedia(id:string,digest:string,side:string,req:Request,res:Response){
  const item=(await optimizationList(id)).items.find(r=>r.digest===digest);
  if(!item||!['a','b'].includes(side))throw new NotFoundException();
  if(side==='a'){
    const root=gameRoot(id);
    if(!item.packed)return serveMedia(root,item.file,req,res,item.source);
    await check(root,item.file,item.source);
    for(const [path,hash] of Object.entries(item.dependencies))await check(root,join(dirname(item.file),path),hash);
  }
  const key=side==='a'?item.packed!:item.digest;
  return serveMedia(directory(id),key+'.glb',req,res,key);
}
