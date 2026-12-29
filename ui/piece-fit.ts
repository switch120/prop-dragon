import * as T from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {loadModel,dispose} from './foundation-art';
import {illustrated,roles,type Recipe,type Role} from './foundation';
import {compatible,type Fits,type Fit,type Binding,type Piece} from './game-pieces';

const heights=[1.8,3,1];
async function fittedModel(file:File,i:number){
  const data=new Uint8Array(await file.arrayBuffer());
  const length=new DataView(data.buffer).getUint32(12,true);
  if(length>data.length-20)throw Error('Incomplete GLB.');
  const json=JSON.parse(new TextDecoder().decode(data.slice(20,20+length)));
  // Imported models must be standalone. No paths or remote resources.
  if(json.buffers?.length!==1||json.buffers[0].uri!==undefined||
    json.images?.some((image:{uri?:string})=>image.uri!==undefined)||json.extensionsRequired?.length)
    throw Error('Choose a self-contained GLB with embedded textures and no required extensions.');
  const scene=await loadModel(data);
  try{
    const box=new T.Box3().setFromObject(scene,true);
    const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
    const scale=heights[i]/Math.max(size.y,size.x,size.z);
    if(!Number.isFinite(scale)||scale<=0)throw Error('This model has no visible shape.');
    const group=new T.Group(),fit=new T.Group();
    scene.position.sub(new T.Vector3(center.x,box.min.y,center.z));
    fit.add(scene);fit.scale.setScalar(scale);group.add(fit);
    return new Uint8Array(await new GLTFExporter().parseAsync(group,{binary:true,onlyVisible:true}) as ArrayBuffer);
  }finally{dispose(scene);}
}
async function fit(piece:Piece,r:Recipe,role:Role):Promise<Fit>{
  const i=roles.indexOf(role),model=/\.glb$/i.test(piece.file.name);
  if(!compatible(r,i,model))throw Error('Choose a picture for a 2D piece or a visible role in a 3D game.');
  if(model)return {piece,path:'assets/'+role+'.glb',bytes:await fittedModel(piece.file,i)};
  const image=await createImageBitmap(piece.file);
  try{
    const flat=r.mode==='platform',canvas=document.createElement('canvas');
    const [w,h]=flat?[[36,44],[108,20],[32,32]][i]:[512,512];
    const scale=Math.min(w/image.width,h/image.height);
    const width=Math.max(1,Math.round(image.width*scale)),height=Math.max(1,Math.round(image.height*scale));
    canvas.width=flat?w:width;
    canvas.height=flat?h:r.mode==='depth'?Math.max(height,Math.ceil(width*.75)):height;
    const ctx=canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled=scale<1;
    ctx.drawImage(image,Math.floor((canvas.width-width)/2),canvas.height-height,width,height);
    if(!ctx.getImageData(0,0,canvas.width,canvas.height).data.some((v,k)=>k%4===3&&v>5))
      throw Error('This picture looks empty. Choose a visible image.');
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not fit this image.'))));
    return {piece,path:'assets/'+role+'.png',bytes:new Uint8Array(await blob.arrayBuffer()),
      size:flat||illustrated(r.mode)?undefined:heights[i]/Math.max(width,height)};
  }finally{image.close();}
}
export async function prepareFits(r:Recipe,binding:Binding){
  const result:Fits={};
  for(const role of roles){
    const hash=r.swaps?.[role];
    if(!hash)continue;
    const piece=binding[role];
    if(!piece||piece.hash!==hash)throw Error('Choose the missing game piece again before saving or downloading.');
    result[role]=await fit(piece,r,role);
  }
  return result;
}
export function spriteFiles(r:Recipe,fits:Fits){
  const files:Record<string,Uint8Array>={};
  for(const role of roles){
    const mapped=fits[role];if(!mapped)continue;
    files[mapped.path]=mapped.bytes;
    if(r.mode==='depth'){
      const extra=role==='pilot'?'strike':role==='landmark'?'attack':r.scenario==='tide'?'hook':null;
      if(extra)files['assets/'+extra+'.png']=mapped.bytes;
    }
  }
  return files;
}
export function pngSize(bytes:Uint8Array){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  return [view.getUint32(16),view.getUint32(20)];
}
export async function sceneModels(fits:Fits){
  const models:(T.Group|undefined)[]=[];
  for(const role of roles){
    const item=fits[role];
    if(!item){models.push(undefined);continue;}
    if(!item.size){models.push(await loadModel(item.bytes));continue;}
    const canvas=document.createElement('canvas');
    const bitmap=await createImageBitmap(new Blob([new Uint8Array(item.bytes)],{type:'image/png'}));
    canvas.width=bitmap.width;canvas.height=bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap,0,0);bitmap.close();
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,alphaTest:.08}));
    sprite.scale.set(canvas.width*item.size,canvas.height*item.size,1);
    sprite.position.y=sprite.scale.y/2;
    const group=new T.Group();group.add(sprite);models.push(group);
  }
  return models;
}
