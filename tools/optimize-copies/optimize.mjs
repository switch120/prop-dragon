import {NodeIO,Logger} from '@gltf-transform/core';
import {simplifySafely} from './simplify.mjs';
import {checkOptimization} from '../../dist/api/optimization-check.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import sharp from 'sharp';
const sha=b=>createHash('sha256').update(b).digest('hex');
const io=new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR));
process.umask(0o077);
const [root,manifest,out]=process.argv.slice(2);
const entries=JSON.parse(await readFile(manifest));
const limit=4000000;
sharp.cache(false);
sharp.concurrency(1);
function signature(d){
 const r=d.getRoot(),array=a=>sha(a.getArray());
 return JSON.stringify([r.listNodes().map(n=>[n.getName(),n.getTranslation(),n.getRotation(),n.getScale()]),
 r.listSkins().map(s=>[s.listJoints().map(j=>j.getName()),s.getInverseBindMatrices()?array(s.getInverseBindMatrices()):'']),
 r.listAnimations().map(a=>[a.getName(),a.listChannels().map(c=>[c.getTargetNode()?.getName(),c.getTargetPath(),c.getSampler().getInterpolation(),array(c.getSampler().getInput()),array(c.getSampler().getOutput())])]),
 r.listMeshes().map(m=>m.listPrimitives().map(p=>[p.listTargets().length,p.listSemantics().sort(),p.getMaterial()?.getName()]))]);
}
// Preserve authored rest transforms exactly, including values near identity
// that glTF Transform would otherwise omit with its approximate comparison.
function authoredTransforms(data,input){
 const src=Buffer.from(data),start=20+src.readUInt32LE(12);
 const json=JSON.parse(src.subarray(20,start));
 if(json.nodes.length!==input.nodes.length)throw Error('node mismatch');
 for(const [index,node] of json.nodes.entries()){
  if(node.name!==input.nodes[index].name)throw Error('node order changed');
  for(const key of ['matrix','rotation','translation','scale']){
   delete node[key];
   if(input.nodes[index][key])node[key]=input.nodes[index][key];
  }
 }
 // Godot expects one exact-length bufferView per sparse index array.
 for(const {sparse} of json.accessors)if(sparse){
   const a=sparse.indices,view=json.bufferViews[a.bufferView];
   const byteLength=sparse.count*({5121:1,5123:2,5125:4}[a.componentType]);
   if(!byteLength||byteLength+(a.byteOffset||0)>view.byteLength)throw Error('invalid sparse accessor');
   a.bufferView=json.bufferViews.push({buffer:view.buffer,byteLength,byteOffset:(view.byteOffset||0)+(a.byteOffset||0)})-1;
   a.byteOffset=0;
 }
 const body=Buffer.from(JSON.stringify(json));
 const padding=Buffer.alloc((4-body.length%4)%4,32);
 const dst=Buffer.concat([src.subarray(0,20),body,padding,src.subarray(start)]);
 dst.writeUInt32LE(dst.length,8);dst.writeUInt32LE(body.length+padding.length,12);
 return dst;
}
async function optimize({file,source,name}){
 if(!/^assets\/[a-zA-Z0-9_./-]+\.glb$/.test(file)||file.includes('..'))throw Error('bad path');
 const path=join(root,file),raw=await readFile(path);
 if(raw.length<=limit||sha(raw)!==source)throw Error('source changed');
 const j=JSON.parse(raw.subarray(20,20+raw.readUInt32LE(12)));
 const dependencies={};
 for(const el of [...j.buffers,...j.images||[]])if(el.uri){
  if(!/^[a-zA-Z0-9_-]+\.(png|jpg)$/.test(el.uri))throw Error('unsupported input reference');
  dependencies[el.uri]=sha(await readFile(join(dirname(path),el.uri)));
 }
 let doc=await io.read(path),r=doc.getRoot();
 const before=signature(doc);
 let primitives=r.listMeshes().flatMap(m=>m.listPrimitives());
 const faces=()=>primitives.reduce((n,p)=>n+p.getIndices().getCount()/3,0);
 const originalTriangles=faces();
 const originalTextures=r.listTextures().map(t=>t.getImage());
 let packed,baseline=raw;
 if(Object.keys(dependencies).length){
   const snapshot=authoredTransforms(await io.writeBinary(doc),j);
   baseline=snapshot;
   packed=sha(snapshot);
   await writeFile(join(out,source+'-packed.glb'),snapshot);
 }
 let bytes,edge,level=0,triangles;
 const textureBytes=originalTextures.reduce((n,b)=>n+b.length,0);
 const originalGeometry=raw.length-(j.images||[]).reduce((n,i)=>n+(i.uri?0:j.bufferViews[i.bufferView].byteLength),0);
 // Start with textures. Reduce geometry only when maps alone cannot meet the cap.
 let ratio=Math.min(1,(textureBytes?2750000:3850000)/Math.max(originalGeometry,1));
 let applied=1;
 for(let attempt=0;attempt<11;attempt++){
   if(ratio<applied&&level){
     // Each geometry attempt starts at the authored mesh. Never compound
     // decimation or texture compression from an earlier failed attempt.
     doc=await io.readBinary(baseline);
     r=doc.getRoot();
     primitives=r.listMeshes().flatMap(m=>m.listPrimitives());
   }
   edge=[1536,1024,768,640,512,384,320,256,192,144,96][attempt];
   for(const [i,t] of r.listTextures().entries()){
    const b=originalTextures[i],im=sharp(b,{limitInputPixels:72000000});
    const meta=await im.metadata();
    const scaled=im.resize(edge,edge,{fit:'inside',withoutEnlargement:true});
    const alpha=meta.hasAlpha&&!(await im.clone().stats()).isOpaque;
    const encoded=await (alpha?scaled.png({palette:true,quality:95}):scaled.jpeg({quality:attempt<3?89:83,chromaSubsampling:'4:4:4'})).toBuffer();
    const keep=b.length<=encoded.length;
    t.setImage(keep?b:encoded).setMimeType(keep?'image/'+meta.format:alpha?'image/png':'image/jpeg').setURI('');
   }
   if(ratio<.995&&ratio<applied){
    for(const p of primitives)await simplifySafely(p,ratio);
    applied=ratio;
    level++;
   }
   triangles=faces();
   bytes=authoredTransforms(await io.writeBinary(doc),j);
   if(bytes.length<=limit)break;
   const maps=r.listTextures().reduce((sum,t)=>sum+t.getImage().length,0);
   const geo=bytes.length-maps;
   // Try 1024px maps before giving up additional geometry. Geometry over
   // the entire budget has to shrink even with no maps.
   if(geo>=limit||attempt>=1)ratio=applied*Math.min(.84,(textureBytes?2850000:3780000)/geo);
 }
 if(bytes.length>limit)throw Error('still over limit '+bytes.length);
 const copy=await io.readBinary(bytes);
 if(before!==signature(copy))throw Error('rig, node, material or animation changed');
 for(const m of copy.getRoot().listMeshes())for(const p of m.listPrimitives()){
  const v=p.getAttribute('POSITION').getCount(),i=p.getIndices().getArray();
  if(!v||!i.length||i.length%3||i.some(x=>x>=v)||[p,...p.listTargets()].some(t=>t.listAttributes().some(a=>a.getCount()!==v)))throw Error('invalid geometry');
 }
 const digest=sha(bytes);
 const regression=await checkOptimization(baseline,bytes);
 await writeFile(join(out,digest+'.checks.json'),JSON.stringify({source,digest,regression},null,2)+'\n');
 if(regression.status!=='pass')throw Error('visual check '+regression.status+' — '+regression.reason);
 await writeFile(join(out,digest+'.glb'),bytes);
 return {file,name,source,digest,packed,dependencies,bytes:raw.length,optimized:bytes.length,triangles,originalTriangles,
  joints:new Set(r.listSkins().flatMap(s=>s.listJoints())).size,clips:r.listAnimations().map(a=>a.getName()),textures:r.listTextures().length,edge:originalTextures.length?edge:0,
  caution:triangles<originalTriangles*.35?'Heavy reduction':level?'Geometry reduced':'Texture pass'};
}
await mkdir(out,{recursive:true});
const rows=JSON.parse(await readFile(join(out,'index.json'),'utf8').catch(()=>'[]'));
for(const entry of entries){
 // A pre-gate index entry cannot vouch for a previous optimization.
 if(rows.some(r=>r.source===entry.source)){
   console.error('SKIP',entry.file,'already indexed. Use a fresh directory to recheck it.');
   process.exitCode=1;continue;
 }
 try{
  const next=await optimize(entry);
  rows.push(next);await writeFile(join(out,'index.json'),JSON.stringify(rows,null,2)+'\n');
  console.log(rows.length,next.file,next.optimized,next.triangles,next.caution);
 }catch(e){console.error('SKIP',entry.file,e.message);process.exitCode=1;}
}
