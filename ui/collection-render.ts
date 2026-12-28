import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {gunzipSync,zipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {heritage} from './heritage';
import {craft} from './collection-art';
import {base64,from64,source,titles,type Build,type Receipt} from './collection';
import {fingerprint} from './reuse';
import {illustrated,type Recipe} from './foundation';
const tint=[0xffffff,0xff9f75,0x6dffdf,0xbcb1ff,0xe0efff,0xffbe6c];

function decoded(vertices:string){
 const b=from64(vertices),view=new DataView(b.buffer),p=[],c=[];
 for(let i=0;i<b.length;i+=9){
   for(let j=0;j<3;j++)p.push(view.getUint16(i+j*2,true)/32767-1);
   for(let j=0;j<3;j++)c.push(b[i+6+j]/255);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.computeVertexNormals();
 const root=new T.Group();root.add(new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})));
 return root;
}
function fit(root:T.Object3D,size:number){
 const bounds=new T.Box3().setFromObject(root,true);
 const width=Math.max(...bounds.getSize(new T.Vector3()).toArray());
 if(!Number.isFinite(width)||width<1e-6)throw Error('The model has no visible dimensions.');
 const center=bounds.getCenter(new T.Vector3());center.y=bounds.min.y;
 const pivot=new T.Group();pivot.add(root);pivot.scale.setScalar(size/width);
 root.position.sub(center);return pivot;
}
async function build(m:Build){
 const root=new T.Group(),clips:T.AnimationClip[]=[];
 async function make(id:number,size:number){
   if(!heritage[id])return fit(craft(id),size);
   const data=await new GLTFLoader().parseAsync(new Uint8Array(gunzipSync(heritage[id])).buffer,'');
   if(size===1.6)clips.push(...data.animations);
   else data.scene.traverse(o=>{o.name='Extra_'+o.name;});
   return fit(data.scene,size);
 }
 if('vertices'in m)root.add(fit(decoded(m.vertices),1.6));
 else{
   root.add(await make(m.pack,1.6));
   if(m.offset){
     const extra=await make(m.extra,.57);
     const top=new T.Box3().setFromObject(root,true).max.y;
     extra.position.fromArray([[0,0,0],[-.96,0,.13],[.96,0,.13],[0,top,0],[.2,0,.89]][m.offset]);
     root.add(extra);
   }
   if(m.finish){
     const seen=new Set();
     root.traverse(o=>{
       if(!(o instanceof T.Mesh))return;
       for(const mat of [o.material].flat())if(!seen.has(mat)){
         seen.add(mat);if(m.finish===4)mat.color.lerp(new T.Color(0xe8efff),.78);
         else mat.color.multiply(new T.Color(tint[m.finish]));
         if(m.finish===5)mat.metalness=.42;
       }
     });
   }
 }
 return {group:fit(root,1.5),clips};
}
function dispose(root:T.Object3D){
 root.traverse(o=>{
   if(o instanceof T.Mesh){
     o.geometry.dispose();
     for(const m of [o.material].flat()){m.map?.dispose();m.dispose();}
   }
 });
}
export async function binary(m:Build,receipt?:Receipt){
 const {group,clips}=await build(m);
 group.userData={propDragon:{format:'pd-community/1',receipt,
   sources:'pack'in m?[m.pack,...(m.offset?[m.extra]:[])].map(id=>({id,title:titles[id],origin:source(id)})):[],
   credit:'Keep creator credit when using or adapting in games. No standalone redistribution of member files.'}};
 try{return new Uint8Array(await new GLTFExporter().parseAsync(group,{binary:true,animations:clips}) as ArrayBuffer);}
 finally{dispose(group);}
}
export function viewAngle(m:Build){
 if('vertices'in m)return .5;
 if([0,1,2,24,48].includes(m.pack))return 2.28;
 if([3,22,23,49,54,55,56,57].includes(m.pack))return 2.37;
 return .5;
}
export function studio(){
 const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
 const scene=new T.Scene();
 const light=new T.DirectionalLight(0xfff2dd,2.18);light.position.set(-3,6,4);
 const rim=new T.DirectionalLight(0xc2eaff,2.3);rim.position.set(2,3,-4);
 scene.add(light,rim,new T.HemisphereLight(0xfffaff,0xc8cfeb,1.56));
 async function render(m:Build,w=480,h=360,yaw?:number){
   const {group}=await build(m);
   try{
     renderer.setSize(w,h);scene.add(group);
     const angle=yaw??viewAngle(m);
     const cam=new T.OrthographicCamera(-1,1,1,-1,.01,50);
     cam.position.set(Math.sin(angle)*5,2.25,Math.cos(angle)*5);cam.lookAt(0,0,0);cam.updateMatrixWorld();
     group.updateMatrixWorld(true);
     const bounds=new T.Box3(),v=new T.Vector3();
     group.traverse(o=>{
       if(!(o instanceof T.Mesh))return;
       if(o instanceof T.SkinnedMesh)o.skeleton.update();
       for(let i=0;i<o.geometry.attributes.position.count;i++)bounds.expandByPoint(o.getVertexPosition(i,v).applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse));
     });
     const mid=bounds.getCenter(v),size=bounds.getSize(new T.Vector3());
     const dy=Math.max(size.y,size.x*h/w)*.585,dx=dy*w/h;
     Object.assign(cam,{left:mid.x-dx,right:mid.x+dx,top:mid.y+dy,bottom:mid.y-dy});cam.updateProjectionMatrix();
     renderer.render(scene,cam);return renderer.domElement;
   }finally{scene.remove(group);dispose(group);}
 }
 return {render,close(){renderer.dispose();renderer.forceContextLoss();}};
}
export async function picture(m:Build,yaw?:number){
 const s=studio();try{return (await s.render(m,640,500,yaw)).toDataURL();}finally{s.close();}
}
export function pixels(url:string){
 return new Promise<string>((resolve,reject)=>{
   const img=new Image();img.onload=()=>{
     const c=document.createElement('canvas');c.width=144;c.height=120;
     const ctx=c.getContext('2d')!;ctx.fillStyle='#223041';ctx.fillRect(0,0,144,120);
     ctx.drawImage(img,0,4,144,112);const data=ctx.getImageData(0,0,144,120).data;
     resolve(base64(new Uint8Array(data.filter((_,i)=>i%4!==3))));
   };img.onerror=reject;img.src=url;
 });
}
const encode=(s:string)=>new TextEncoder().encode(s);
export async function pack(m:Build,receipt?:Receipt,recipe?:Recipe){
 const author='pack'in m?[source(m.pack),...(m.offset?[source(m.extra)]:[])].join(' + '):'Member mesh';
 const title=receipt?.title||('pack'in m?titles[m.pack]:'Member mesh');
 const credits=[author,...[...(receipt?.credits||[]),...(receipt?[receipt]:[])].map(c=>c.title+' by '+c.byline+' · '+c.id+' · '+c.version)].join('\n');
 const flat=recipe?.mode==='platform'||!!recipe&&illustrated(recipe.mode);
 const files:Record<string,Uint8Array>=recipe?await (await import('./foundation-godot')).generate(recipe,title):{};
 const path=recipe?'assets/objective.'+(flat?'png':'glb'):'model.glb';
 const bytes=await binary(m,receipt);
 if(flat){
   const s=studio();
   try{files[path]=from64((await s.render(m,48,48)).toDataURL().split(',')[1]);}
   finally{s.close();}
   files['assets/source.glb']=bytes;
   delete files['assets/objective.svg'];
   const text=new TextDecoder();
   files['Main.tscn']=encode(text.decode(files['Main.tscn']).replace('assets/objective.svg',path));
 }else files[path]=bytes;
 const record={format:'pd-community/1',title,author,receipt,design:'pack'in m?m:undefined,sha256:await fingerprint(bytes)};
 if(recipe){
   const text=new TextDecoder(),manifest=JSON.parse(text.decode(files['foundation.json']));
   const slot=manifest.slots.find((s:{role:string})=>s.role==='objective');
   manifest.assets=manifest.assets.filter((s:{path:string})=>s.path!==slot.path);
   Object.assign(slot,{model:title,path,id:'community-'+record.sha256,fit:flat?'48 px':'1.5 m · base pivot',fitted:true});
   for(const name of flat?[path,'assets/source.glb']:[path]){
     manifest.assets.push({path:name,sha256:await fingerprint(files[name]),bytes:files[name].length,source:record});
   }
   files['foundation.json']=encode(JSON.stringify(manifest,null,2));
 }
 files['COMMUNITY.json']=encode(JSON.stringify(record,null,2));
 files['CREDITS.txt']=encode((files['CREDITS.txt']?new TextDecoder().decode(files['CREDITS.txt']).replace(/^assets\/objective\..+$/m,'')+'\n':'')+
   title+'\n'+credits+'\nUse and adapt in games with credit. Do not redistribute standalone member files.\n');
 return zipSync(files,{level:6});
}
