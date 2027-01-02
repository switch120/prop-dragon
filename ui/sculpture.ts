import * as T from 'three';
import {painted,type Mark} from './surface-paint';
import {facialFeatures,type Eye,type Line} from './facial-features';
import {tessellate,coat,sculptSkin,contourScale,ringFrame} from './organic-loft';
import {joinBody} from './organic-join';
import {machine} from './machining';
import {foundry} from './metal-finish';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';

export type Surface={follow?:number;contours?:number[][];brushes?:number[][];eyes?:Eye[];lines?:Line[];finish?:'hard'|'smooth'|'fur';marks?:Mark[];axis:'x'|'y'|'z';color:string;name:string;metal:number;rough:number;profile:number;sections:number[][]};
export type Sculpture={title:string;surfaces:Surface[];diagnosis?:string};

// Elliptic and hard-surface sections can drift, taper and twist independently.
// Duplicate the UV seam, weld its normals and use separate flat end caps.
const fineRing=48;
function loft(s:Surface,detail:boolean,optimize:boolean){
  const organic=!detail&&(s.finish==='smooth'||s.finish==='fur');
  const plan=organic?tessellate(s,optimize):null;
  const pos:number[]=[],uv:number[]=[],indices:number[]=[],ring=plan?.ring??(detail?fineRing:32),stride=ring+1;
  const steps=plan?plan.rows.length-1:(s.sections.length-1)*4,section=(i:number)=>s.sections[Math.max(0,Math.min(i,s.sections.length-1))];
  const power=(n:number)=>Math.sign(n)*Math.pow(Math.abs(n),2/s.profile);
  const axis='xyz'.indexOf(s.axis);
  for(let i=0;i<=steps;i++){
    const k=Math.floor(i/4),t=(i%4)/4;
    const [x,y,z,a,b,angle]=plan?plan.rows[i]:section(k).map((v,j)=>{
      const w=section(k+1)[j];
      if(j===axis||j>=5||(!detail&&j>=3))return v+(w-v)*t;
      if(j>=3){
        const slope=(a:number,b:number)=>a*b>0?2*a*b/(a+b):0;
        const d=w-v,before=k===0?d:v-section(k-1)[j],after=k+2>=s.sections.length?d:section(k+2)[j]-w;
        return v+d*t*t*(3-2*t)+t*(1-t)*((1-t)*slope(before,d)-t*slope(d,after));
      }
      const l=section(k-1)[j],r=section(k+2)[j];
      return v+.5*t*((w-l)+t*(2*l-5*v+4*w-r+t*(3*(v-w)+r-l)));
    });
    const frame=plan&&s.follow?ringFrame(plan.rows,i,axis,s.follow):null;
    const rot=angle*Math.PI/180;
    const height=organic?([x,y,z][axis]-section(0)[axis])/(section(s.sections.length-1)[axis]-section(0)[axis]):i/steps;
    for(let j=0;j<=ring;j++){
      const theta=(j%ring)*Math.PI*2/ring+(organic?(axis===1 ? .5 : -.5)*Math.PI:0);
      const scale=(organic&&s.finish==='fur'?coat(theta,height):1)*
        (organic&&s.contours?.length?contourScale(s.contours,(j%ring)/ring,height):1);
      const u=scale*a*power(Math.cos(theta)),v=scale*b*power(Math.sin(theta));
      const dx=u*Math.cos(rot)-v*Math.sin(rot),dy=u*Math.sin(rot)+v*Math.cos(rot);
      if(frame){
        const offset=frame.rotate(axis===0?[0,dx,dy]:axis===1?[dx,0,-dy]:[dx,dy,0]);
        pos.push(x+offset[0],y+offset[1],z+offset[2]);
      }else if(axis===0)pos.push(x,y+dx,z+dy);
      else if(axis===1)pos.push(x+dx,y,z-dy);
      else pos.push(x+dx,y+dy,z);
      uv.push(j/ring,height);
      if(i&&j){
        const p=i*stride+j;
        indices.push(p-stride-1,p-stride,p,p-stride-1,p,p-1);
      }
    }
  }
  for(const i of [0,steps]){
    if(organic){
      // Reuse the rim vertices for smooth normals. Each wedge samples only
      // its own terminal texels, never the artwork from the middle of the map.
      for(let j=0;j<ring;j++){
        const origin=pos.length/3,a=i*stride+j;
        pos.push(...section(i===0?0:s.sections.length-1).slice(0,3));uv.push((j+.5)/ring,i/steps);
        indices.push(origin,i?a:a+1,i?a+1:a);
      }
      continue;
    }
    const origin=pos.length/3;
    pos.push(...section(i/4).slice(0,3));uv.push(.5,.5);
    for(let j=0;j<ring;j++){
      const start=(i*stride+j)*3,theta=2*Math.PI*j/ring;
      pos.push(...pos.slice(start,start+3));uv.push(.5+.5*Math.cos(theta),.5+.5*Math.sin(theta));
      const a=origin+1+j,b=origin+1+(j+1)%ring;
      indices.push(origin,i?a:b,i?b:a);
    }
  }
  if(organic&&s.brushes?.length)sculptSkin(pos,s.brushes);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  const n=g.getAttribute('normal');
  for(let i=0;i<=steps;i++){
    const p=i*stride,q=p+ring;
    const v=new T.Vector3().fromBufferAttribute(n,p).add(new T.Vector3().fromBufferAttribute(n,q)).normalize();
    n.setXYZ(p,v.x,v.y,v.z);n.setXYZ(q,v.x,v.y,v.z);
  }
  if(organic){
    const direction=new T.Vector3().setComponent(axis,1);
    for(let j=n.count-2*ring;j<n.count;j++){
      const sign=j<n.count-ring?-1:1;
      if(plan&&s.follow)direction.fromArray(ringFrame(plan.rows,sign<0?0:steps,axis,s.follow).n);
      n.setXYZ(j,sign*direction.x,sign*direction.y,sign*direction.z);
    }
  }
  return {geo:g,steps,ring,organic};
}

// Split selected side triangles into a fan with a lifted, brushed tip. Reuse
// the surface UVs and pre-split normals to keep the coat seamless, connected
// and softly lit. No alpha sorting, extra draw calls or external shaders.
function tuft(g:T.BufferGeometry,steps:number,ring:number,s:Surface,optimize:boolean){
  const {position,normal,uv}=g.attributes;
  const vertices=Array.from(position.array),normals=Array.from(normal.array),coords=Array.from(uv.array);
  const indices=g.index!.array,faces:number[]=[];
  // Most strand detail is in the normal map. Reserve raised tips for
  // large enough forms, where a change to the silhouette is visible.
  const density=optimize?(ring>=32?.115:0):.48;
  if(!density)return;
  let seed=87121;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3();
  const features=(s.lines??[]).map(line=>new T.Box2().setFromPoints(
    line.points.map(([x,y])=>new T.Vector2(x,y))).expandByScalar(.02+Math.max(...line.points.map(p=>p[2]))));
  for(const e of s.eyes??[])features.push(new T.Box2().setFromCenterAndSize(
    new T.Vector2(e.x,e.y),new T.Vector2(2.7*e.rx,2.7*e.ry)));
  const xy=new T.Vector2();
  for(let i=0;i<indices.length;i+=3){
    const j=indices[i],k=indices[i+1],l=indices[i+2];
    if(i>=steps*ring*6||random()>density||uv.getY(j)<.06||uv.getY(l)>.94){
      faces.push(j,k,l);continue;
    }
    a.fromBufferAttribute(position,j);
    b.fromBufferAttribute(position,k);
    c.fromBufferAttribute(position,l);
    if(features.length&&normal.getZ(j)>0&&features.some(box=>box.containsPoint(xy.set((a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3)))){
      faces.push(j,k,l);continue;
    }
    const width=i%6===0?a.distanceTo(b):b.distanceTo(c);
    const length=i%6===0?b.distanceTo(c):a.distanceTo(c);
    // Keep raised tips clear of fine painted features.
    const u=(uv.getX(j)+uv.getX(k)+uv.getX(l))/3,v=(uv.getY(j)+uv.getY(k)+uv.getY(l))/3;
    let trim=1;
    for(const mark of s.marks??[]){
      if(mark.kind!=='patch'||mark.width>.15)continue;
      const du=Math.abs(u-mark.u);
      const distance=Math.hypot(Math.min(du,1-du)/mark.width,(v-mark.v)/mark.height);
      trim=Math.min(trim,Math.max(.12,distance-.35));
    }
    const lift=Math.min(optimize?.009:.021,width*.45,length*.55)*(.28+.72*random())*trim;
    if(lift<.0005){faces.push(j,k,l);continue;}
    const tip=vertices.length/3;
    n.fromBufferAttribute(normal,j).add(new T.Vector3().fromBufferAttribute(normal,k))
      .add(new T.Vector3().fromBufferAttribute(normal,l)).normalize();
    const center=a.clone().add(b).add(c).multiplyScalar(1/3);
    const down=i%6===0?b.sub(c):a.sub(c);
    center.addScaledVector(n,lift).addScaledVector(down.normalize(),lift*.62);
    vertices.push(center.x,center.y,center.z);normals.push(n.x,n.y,n.z);
    coords.push(u,v);
    faces.push(j,k,tip,k,l,tip,l,j,tip);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  g.setIndex(faces);
}

export type MeshMode='original'|'optimized'|'joined';
export function buildSculpture(spec:Sculpture,detail=false,mode:MeshMode='joined'){
  const optimize=mode!=='original'&&!detail;
  const kit=detail?foundry(spec.surfaces):null;
  const root=new T.Group();root.name=spec.title;
  const skins=new Map<Surface,T.Mesh<T.BufferGeometry,T.Material>>();
  for(const s of spec.surfaces){
    const {geo,steps,ring,organic}=loft(s,detail,optimize);
    const m=new T.Mesh(geo,kit?.finish(s,geo,steps,fineRing)??painted(s)??new T.MeshStandardMaterial({color:'#'+s.color,roughness:Math.max(.16,s.rough),metalness:s.metal}));
    m.name=s.name;root.add(m);
    if(organic){
      if(mode==='joined')skins.set(s,m);
      if(s.eyes?.length||s.lines?.length)facialFeatures(root,s,geo,optimize);
      if(s.finish==='fur')tuft(geo,steps,ring,s,optimize);
    }
    if(kit)machine(root,s,geo,steps,fineRing,kit,m.material);
  }
  if(skins.size>1)joinBody(root,skins);
  const bounds=new T.Box3().setFromObject(root),center=bounds.getCenter(new T.Vector3());
  const offset=new T.Vector3(-center.x,-bounds.min.y,-center.z);
  for(const child of root.children)child.position.add(offset);
  return root;
}
export function dispose(root:T.Group){
  const maps=new Set<T.Texture>();
  root.traverse(m=>{
    if(m instanceof T.Mesh){
      m.geometry.dispose();
      for(const material of Array.isArray(m.material)?m.material:[m.material]){
        for(const value of Object.values(material))if(value instanceof T.Texture)maps.add(value);
        material.dispose();
      }
    }
  });
  for(const map of maps)map.dispose();
}
export async function exportMesh(spec:Sculpture,detail=false,mode:MeshMode='joined'){
  const root=buildSculpture(spec,detail,mode);
  try{return new Blob([await new GLTFExporter().parseAsync(root,{binary:true}) as ArrayBuffer],{type:'model/gltf-binary'});}
  finally{dispose(root);}
}
// A relative offset keeps the same angle and zoom across differently sized variants.
export type MeshOrbit={offset?:[number,number,number]};
function studio(canvas:HTMLCanvasElement,spec:Sculpture,detail=false,mode:MeshMode='joined',orbit?:MeshOrbit){
  const root=buildSculpture(spec,detail,mode),scene=new T.Scene();
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(640,640,false);scene.background=new T.Color(0x20252b);
  const camera=new T.PerspectiveCamera(28,1,.001,180);
  const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
  const env=pmrem.fromScene(room,.04);
  pmrem.dispose();room.dispose();
  scene.environment=env.texture;scene.environmentIntensity=.53;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const sphere=new T.Box3().setFromObject(root).getBoundingSphere(new T.Sphere());
  const controls=new OrbitControls(camera,canvas);
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(new T.Vector3(.46,.26,1).normalize(),sphere.radius*3.96);
  if(orbit?.offset)camera.position.fromArray(orbit.offset).multiplyScalar(sphere.radius).add(sphere.center);
  controls.minDistance=sphere.radius*.4;controls.maxDistance=sphere.radius*9;controls.enablePan=false;
  const key=new T.DirectionalLight(0xffecd7,1.45),rim=new T.DirectionalLight(0xaedcff,1.7);
  key.position.set(3,5,4);rim.position.set(-4,3,-3);
  scene.add(root,new T.HemisphereLight(0xfff9ee,0xb1bfdf,.69),key,rim);
  const draw=()=>{
    if(orbit&&sphere.radius>0)orbit.offset=camera.position.clone().sub(sphere.center).divideScalar(sphere.radius).toArray();
    renderer.render(scene,camera);
  };
  controls.addEventListener('change',draw);controls.update();draw();
  // Frame the projected vertices for each fixed view. A sphere around the
  // bounding box wastes much of the small review image on empty corners.
  const clay=new T.MeshStandardMaterial({color:0xbab6ac,roughness:.86});
  const face=new T.Box3();
  for(const part of root.children)if(part.userData['eye'])face.expandByObject(part);
  function capture(direction:number[],bare=false,closeup=false){
    scene.overrideMaterial=bare?clay:null;
    if(closeup&&!face.isEmpty()){
      const center=face.getCenter(new T.Vector3()),span=face.getSize(new T.Vector3());
      const half=Math.max(span.x*.99,span.y*1.9);
      center.y-=half*.17;
      camera.position.copy(center);
      camera.position.z+=half/Math.tan(T.MathUtils.degToRad(camera.fov/2));
      camera.lookAt(center);draw();return;
    }
    const view=new T.Vector3().fromArray(direction).normalize();
    const right=new T.Vector3().crossVectors(camera.up,view).normalize();
    const up=new T.Vector3().crossVectors(view,right);
    const v=new T.Vector3(),margin=1.12/Math.tan(T.MathUtils.degToRad(camera.fov/2));
    let distance=.01;
    root.traverse(child=>{
      if(!(child instanceof T.Mesh))return;
      const p=child.geometry.getAttribute('position');
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(child.matrixWorld).sub(sphere.center);
        distance=Math.max(distance,v.dot(view)+margin*Math.max(Math.abs(v.dot(right)),Math.abs(v.dot(up))));
      }
    });
    camera.position.copy(sphere.center).addScaledVector(view,distance+.01);
    camera.lookAt(sphere.center);draw();
  }
  return {capture,joined:Number(root.userData['joined']||0),triangles:renderer.info.render.triangles,close:()=>{clay.dispose();controls.dispose();env.dispose();dispose(root);renderer.dispose();}};
}

export function display(canvas:HTMLCanvasElement,spec:Sculpture,detail=false,stats?:(triangles:number,joined:number)=>void,mode:MeshMode='joined',orbit?:MeshOrbit){
  const view=studio(canvas,spec,detail,mode,orbit);
  stats?.(view.triangles,view.joined);
  return view.close;
}

// Clay uses the exported geometry without color, normal or roughness maps.
// Each candidate gets the same six views regardless of the user's orbit.
function proofSheet(specs:Sculpture[],detail:boolean,mode:MeshMode){
  if(specs.length!==1&&specs.length!==2)throw Error('Choose one or two models.');
  const sheet=document.createElement('canvas'),size=specs.length===1?800:640;
  const tile=size/2;
  sheet.width=size*specs.length;sheet.height=size+tile;
  const ctx=sheet.getContext('2d')!;
  ctx.imageSmoothingQuality='high';
  for(const [i,spec] of specs.entries()){
    const canvas=document.createElement('canvas');
    const view=studio(canvas,spec,detail,mode);
    try{
      const hero=[.46,.26,1];
      for(const [j,direction] of [[0,0,1],hero,[1,0,0],[0,0,-1],hero,[0,0,1]].entries()){
        view.capture(direction,j<4,j===5);
        ctx.drawImage(canvas,i*size+(j%2)*tile,Math.floor(j/2)*tile,tile,tile);
      }
    }finally{view.close();canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();}
  }
  return sheet;
}
function jpegSheet(sheet:HTMLCanvasElement){
  for(const quality of [.88,.78,.68,.55,.43,.32,.22]){
    const jpeg=sheet.toDataURL('image/jpeg',quality);
    if(jpeg.startsWith('data:image/jpeg;base64,/9j/')&&jpeg.length<190000)return jpeg;
  }
  throw Error('Unable to capture a review image. No request sent.');
}

export function evidence(specs:Sculpture[],detail:boolean,mode:MeshMode='joined'){
  return jpegSheet(proofSheet(specs,detail,mode));
}

// Swap whole columns from one capture, preserving the camera, pose and lighting.
export function comparisonEvidence(original:Sculpture,candidate:Sculpture,detail:boolean,mode:MeshMode){
  const sheet=proofSheet([original,candidate],detail,mode);
  const flip=document.createElement('canvas');
  const w=sheet.width/2,h=sheet.height;
  flip.width=2*w;flip.height=h;
  const ctx=flip.getContext('2d')!;
  ctx.drawImage(sheet,w,0,w,h,0,0,w,h);
  ctx.drawImage(sheet,0,0,w,h,w,0,w,h);
  return {render:jpegSheet(sheet),reverse:jpegSheet(flip)};
}
