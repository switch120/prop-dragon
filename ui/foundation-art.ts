import {stageModel} from './stage-model';
import {iceOrGear} from './platform-stage';
import {opening} from './foundation';
import {scenarioModel} from './scenario-models';
import {scenarioSprite} from './scenario-sprites';
import {sculpt} from './foundation-sculpt';
import {illustration} from './foundation-sprites';
import {moduleModel,trailLandscape} from './trail-world';
import {scenery} from './foundation-world';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as T from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {curatedFile} from './curated';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {atlas,featured,kitAssets,catalog,palettes,type Recipe} from './foundation';
import type {PrivateModel} from './reuse';

export function model(r:Recipe,name:string){
  r=opening(r);
  if(r.v!==1)return (r.scenario&&r.scenario!=='trail'?scenarioModel(r,name):undefined)??sculpt(r,name);
  const [, ,ground,dark,gold,accent,light]=palettes[r.theme];
  const root=new T.Group();root.name=name;
  function part(shape:T.BufferGeometry,color:string,x:number,y:number,z:number){
    const enamel=color===gold||color===accent;
    const mesh=new T.Mesh(shape,new T.MeshStandardMaterial({color,roughness:enamel?.36:.82,metalness:enamel?.24:.04,
      emissive:color===gold?gold:'#000000',emissiveIntensity:.36}));
    mesh.position.set(x,y,z);root.add(mesh);return mesh;
  }
  const box=(c:string,x:number,y:number,z:number,w:number,h:number,d:number)=>part(new RoundedBoxGeometry(w,h,d,2,Math.min(.055,w*.2,h*.2,d*.2)),c,x,y,z);
  const ring=(c:string,y:number,w:number,h:number,base=w)=>part(new T.CylinderGeometry(w,base,h,8),c,0,y,0);
  const ball=(c:string,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const g=new T.SphereGeometry(1,20,12);g.scale(w,h,d);return part(g,c,x,y,z);
  };
  switch(name){
    case 'Scout':
      for(const x of [-.16,.16]){
        box('#293744',x,.31,0,.235,.5,.265);box('#182634',x,.115,-.04,.26,.21,.39);
        box('#cc925a',x,.2,-.01,.26,.055,.32);
        const side=Math.sign(x);
        box(light,.38*side,.85,0,.18,.48,.225).rotation.z=side*.15;
        ball(accent,side*.36,1.015,0,.15,.16,.16);
        box(dark,.415*side,.64,-.02,.195,.19,.245);
        box(gold,.415*side,.735,-.02,.205,.045,.25);
      }
      box(accent,0,.82,0,.62,.64,.455);
      box('#553929',0,.58,0,.68,.105,.46);
      box('#354657',0,.86,.276,.49,.53,.215);
      box('#8f5437',0,.83,.39,.37,.275,.08);
      box(gold,0,.85,.44,.075,.095,.02);
      part(new T.CylinderGeometry(.089,.089,.57,16),'#c88753',0,1.07,.355).rotation.z=Math.PI/2;
      for(const x of [-.18,.18])box('#56392d',x,1.07,.36,.04,.182,.18);
      ring(gold,1.14,.375,.125);
      box(accent,-.31,.99,.36,.15,.54,.066).rotation.z=-.43;
      ball(light,0,1.47,0,.411,.358,.393);
      ball('#162b3d',0,1.47,-.195,.399,.255,.299);
      ball('#76dee3',-.09,1.54,-.47,.115,.026,.015);
      for(const x of [-.385,.385]){
        part(new T.CylinderGeometry(.146,.146,.082,20),dark,x,1.46,0).rotation.z=Math.PI/2;
        part(new T.CylinderGeometry(.094,.094,.09,20),gold,x*1.01,1.46,0).rotation.z=Math.PI/2;
      }
      box('#3b5460',0,1.43,.382,.24,.082,.035);
      for(const x of [-.065,0,.065])box(gold,x,1.43,.404,.035,.035,.01);
      break;
    case 'Rover':
      box(accent,0,.5,0,1,.4,1.1);
      for(const x of [-.5,.5])for(const z of [-.35,.35])
        part(new T.CylinderGeometry(.31,.31,.22,10),dark,x,.31,z).rotation.z=Math.PI/2;
      ring(light,.82,.32,.32,.46);ring(dark,1.27,.05,.62);
      box(gold,0,1.63,-.04,.44,.29,.37);box(dark,0,1.64,-.23,.3,.14,.05);break;
    case 'Pine':
      ring('#583d38',.6,.13,1.2,.22);
      for(let layer=0;layer<5;layer++){
        const w=1.02-.152*layer,h=1.3-.1*layer,y=1.27+layer*.32;
        const geo=new T.ConeGeometry(w,h,16,2,true);
        const p=geo.attributes.position;
        for(let i=0;i<p.count;i++){
          const a=Math.atan2(p.getX(i),p.getZ(i));
          const t=Math.cos(a*8)>.5?1:.78;
          p.setXYZ(i,p.getX(i)*t,p.getY(i)+(1-t)*.74,p.getZ(i)*t);
        }
        const needles=part(geo,layer===4&&r.theme==='snow'?light:dark,0,y,0);
        needles.rotation.y=layer*.42;needles.material.side=T.DoubleSide;
        needles.material.color.lerp(new T.Color(ground),layer*.143);
        needles.material.flatShading=true;
      }
      break;
    case 'Tower':
      ring(dark,1,.48,2,.7);ring(light,.19,.71,.16,.76);
      for(let i=0;i<6;i++){const a=i*Math.PI/3;
        box(gold,.564*Math.sin(a),1.34,.564*Math.cos(a),.103,.38,.093).rotation.y=a;}
      ring(accent,1.9,.66,.08);ring(light,2,.62,.2);ring(gold,2.27,.41,.34);ring(accent,2.63,0,.74,.78);break;
    case 'Pad':case 'Dock':
      ring(dark,.09,.86,.18);ring(gold,.2,.74,.05);
      ring(name==='Pad'?accent:light,.25,.58,.06);
      for(let i=0;i<4;i++)box(dark,0,.29,0,.9,.02,.08).rotation.y=i*Math.PI/2;
      if(name==='Dock')for(const x of [-.65,.65])box(light,x,.39,0,.12,.78,.15);break;
    case 'Drone':case 'Target':
      for(const [i,c] of [accent,light,dark,gold].entries())ring(c,.53,.51-i*.12,.12+i*.05).rotation.x=Math.PI/2;
      if(name==='Drone')for(const x of [-.62,.62])box(dark,x,.52,0,.35,.14,.36);
      break;
    default:
      ring(dark,.075,.39,.15,.47);ring(light,.16,.3,.04);
      part(new T.TorusGeometry(.335,.019,8,32),gold,0,.202,0).rotation.x=Math.PI/2;
      for(const x of [-.32,.32])part(new T.OctahedronGeometry(.067),light,x,.64,.05);
      part(new T.OctahedronGeometry(.41),gold,0,.61,0).scale.x=name==='Relic'?1:.63;
      if(name==='Relic')part(new T.TorusGeometry(.48,.05,6,12),accent,0,.61,0);
  }
  return root;
}
export function sprite(r:Recipe,name:string){
  r=opening(r);
  if(r.v===2)return (r.scenario&&scenarioSprite(r,name))??illustration(r,name);
  const [,,,dark,gold,accent,light]=palettes[r.theme];
  const art:Record<string,[number,number,string]>={
    Stone:[108,20,`<rect width="108" height="20" fill="${dark}" rx="5"/><path fill="${light}" d="M0 0h108v5H0z"/>`],
    Moss:[108,20,`<rect width="108" height="20" fill="${dark}" rx="5"/><path fill="${gold}" d="M0 0h108v7H82l-6 6-6-6H20l-4 5-6-5H0z"/>`],
    Star:[32,32,`<path fill="${gold}" stroke="${light}" stroke-width="2" d="M16 2l4 9 10 1-8 7 2 10-8-5-8 5 2-10-8-7 10-1z"/>`],
    Gem:[32,32,`<path fill="${gold}" stroke="${light}" stroke-width="2" d="M16 2l12 13-12 15L4 15Z"/>`],
    Runner:[36,44,`<rect fill="${accent}" y="2" width="36" height="42" rx="10"/><rect x="6" y="8" width="30" height="16" rx="6" fill="${dark}"/><path fill="${light}" d="M16 12h5v8h-5zm12 0h5v8h-5z"/>`],
    Fox:[36,44,`<path fill="${accent}" d="M0 0l12 8h12L36 0v44H0Z"/><path fill="${light}" d="M0 18l18 8 18-8v12L18 40 0 30z"/><path d="M8 12h4v7H8zm16 0h4v7h-4z"/>`]
  };
  const [w,h,body]=art[name];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`;
}
export function dispose(root:T.Object3D){
  root.traverse(o=>{
    if(o instanceof T.Mesh)o.geometry.dispose();
    if(o instanceof T.Mesh||o instanceof T.Sprite)for(const mat of [o.material].flat()){
      for(const value of Object.values(mat))if(value instanceof T.Texture)value.dispose();
      mat.dispose();
    }
  });
}
export async function landscape(recipe:Recipe){
  const r=opening(recipe);
  const key=featured(r);
  if(key)return curatedFile(r,key,'landscape');
  const group=r.scenario==='trail'?trailLandscape(r):scenery(recipe);
  try{return new Uint8Array(await new GLTFExporter().parseAsync(group,{binary:true}) as ArrayBuffer);}
  finally{dispose(group);}
}
// Only bundled, bounded first-party geometry enters this cache. Versioned
// slot IDs include the palette. Keep the cache independent of project data.
const cache=new Map<string,Promise<Uint8Array>>();
async function encodeStarter(r:Recipe,name:string,bonus=false){
  if(bonus&&r.mode==='platform')return new TextEncoder().encode(iceOrGear(r.scenario==='clock'));
  if(r.mode==='platform')return new TextEncoder().encode(sprite(r,name));
  const group=bonus?stageModel(r):r.scenario==='trail'&&(name==='Ferry'||name==='Lantern relay')?moduleModel(name==='Ferry'):model(r,name);
  try{return new Uint8Array(await new GLTFExporter().parseAsync(group,{binary:true}) as ArrayBuffer);}
  finally{dispose(group);}
}
export async function loadModel(data:Uint8Array){
  return (await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer,'')).scene;
}
export async function loadWorld(r:Recipe,privatePilot=false){
  const key=featured(r);
  if(!key)return;
  const [stage,...models]=await Promise.all([loadModel(curatedFile(r,key,'landscape')),
    ...catalog(r).map(slot=>slot.fitted||privatePilot&&slot.role==='pilot'?undefined:loadModel(curatedFile(r,key,slot.role)))]);
  stage.traverse(o=>{if(o instanceof T.Mesh&&o.name!=='Horizon')o.castShadow=o.receiveShadow=true;});
  return {stage,models,release(){dispose(stage);for(const m of models)if(m)dispose(m);}};
}
export async function starterFile(r:Recipe,path:string){
  const slot=kitAssets(r).find(a=>a.path===path);
  if(!slot)throw Error('Unknown starter slot.');
  if(r.mode==='depth')return (await import('./depth/art')).depthArt(r)[path];
  if(atlas(r))return (await import('./atlas-art')).artFiles(r)[path];
  const key=featured(r);
  if(key&&!slot.fitted&&path!=='assets/bonus.glb')return curatedFile(r,key,slot.role);
  let result=cache.get(slot.id);
  if(!result){
    result=encodeStarter(r,slot.model,path.startsWith('assets/bonus.')).catch(error=>{cache.delete(slot.id);throw error;});
    cache.set(slot.id,result);
  }
  return (await result).slice();
}

// Copper faces +Z. Fit it to the playable pilot's -Z heading and base pivot.
// The same parent transform is used in the game preview and exported GLB.
export async function pilotModel(render:PrivateModel){
  const {buildSculpture,dispose}=await import('./sculpture');
  const body=buildSculpture(render.spec);
  const size=new T.Box3().setFromObject(body).getSize(new T.Vector3());
  const scale=Math.min(1.8/size.y,1.5/size.x,1.5/size.z);
  if(!Number.isFinite(scale)||scale<=0){dispose(body);throw Error('Cannot fit this model.');}
  body.scale.setScalar(scale);body.rotation.y=Math.PI;
  const group=new T.Group();group.name='Pilot';group.add(body);
  return {group,release:()=>dispose(group)};
}
export async function pilotFile(render:PrivateModel){
  const {group,release}=await pilotModel(render);
  try{return new Uint8Array(await new GLTFExporter().parseAsync(group,{binary:true}) as ArrayBuffer);}
  finally{release();}
}
export async function parts(r:Recipe,pilot?:PrivateModel){
  if(pilot&&(r.mode==='depth'||atlas(r)||r.mode==='platform'||r.mode==='shooter'))throw Error('Select a visible 3D pilot.');
  if(r.mode==='depth')return (await import('./depth/art')).depthArt(r);
  if(atlas(r))return (await import('./atlas-art')).artFiles(r);
  const files:Record<string,Uint8Array>={};
  for(const {path,role} of catalog(r)){
    files[path]=role==='pilot'&&pilot?await pilotFile(pilot):await starterFile(r,path);
  }
  return files;
}
