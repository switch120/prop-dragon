import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {base64} from './collection';

// Only the opt-in static triangle copy leaves the device. Never resolve URIs,
// include author metadata, or pass a contributed file to another client.
export async function convert(file:File){
 const error=()=>Error('Choose a self-contained static GLB 2.0 with flat or vertex colors, up to 8 MiB and 9,000 triangles. Remove textures, animation and rigs first.');
 if(file.size>8*1024*1024||file.size<48)throw error();
 const bytes=await file.arrayBuffer(),view=new DataView(bytes);
 const n=(offset:number)=>view.getUint32(offset,true);
 if(n(0)!==0x46546c67||n(4)!==2||n(8)!==bytes.byteLength||n(16)!==0x4e4f534a||n(12)>1024*1024||
    n(12)+28>bytes.byteLength||n(n(12)+24)!==0x004e4942||n(12)+28+n(n(12)+20)!==bytes.byteLength)throw error();
 const json=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,n(12))),(key,v)=>{
   if(['uri','extras','extensions','__proto__','sparse','targets'].includes(key))throw error();
   return v;
 });
 if(json.asset?.version!=='2.0'||json.images||json.textures||json.skins||json.animations||json.extensionsUsed||
    json.buffers?.length!==1||json.nodes?.length>500||json.scenes?.length!==1||
    !json.accessors?.every((a:{count:number})=>Number.isInteger(a.count)&&a.count>0&&a.count<=27000))throw error();
 const parents=new Set<number>();
 let total=0;
 for(const node of json.nodes){
   for(const child of node.children||[]){if(parents.has(child))throw error();parents.add(child);}
   if(node.mesh!==undefined)for(const p of json.meshes[node.mesh].primitives){
     if((p.mode??4)!==4)throw error();
     total+=json.accessors[p.indices??p.attributes.POSITION].count;
   }
 }
 if(!total||total>27000)throw error();
 const manager=new T.LoadingManager().setURLModifier(()=>{throw error();});
 const {scene}=await new GLTFLoader(manager).parseAsync(bytes,'');
 const b=new Uint8Array(total*9),out=new DataView(b.buffer);
 scene.updateMatrixWorld(true);
 const bounds=new T.Box3().setFromObject(scene,true),center=bounds.getCenter(new T.Vector3());
 const extent=Math.max(...bounds.getSize(new T.Vector3()).toArray());
 if(!Number.isFinite(extent)||extent<=1e-6)throw error();
 let offset=0;
 scene.traverse(o=>{
   if(!(o instanceof T.Mesh))return;
   const g=o.geometry,count=g.index?.count??g.attributes.position.count;
   if(count%3)throw error();
   for(let i=0;i<count;i++){
     const j=g.index?g.index.getX(i):i;
     const pos=new T.Vector3().fromBufferAttribute(g.attributes.position,j).applyMatrix4(o.matrixWorld).sub(center);
     const rgb=o.material.color.clone();
     if(g.attributes.color)rgb.multiply(new T.Color().fromBufferAttribute(g.attributes.color,j));
     for(const v of pos.toArray()){
       if(!Number.isFinite(v))throw error();
       out.setUint16(offset,Math.round((v/extent*2+1)*32767),true);offset+=2;
     }
     for(const v of rgb.toArray())b[offset++]=Math.round(Math.max(0,Math.min(1,v))*255);
   }
   g.dispose();o.material.dispose();
 });
 if(!offset||offset!==b.length)throw error();
 return {vertices:base64(b)};
}
