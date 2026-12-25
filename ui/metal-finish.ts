import * as T from 'three';
import type {Surface} from './sculpture';

// A repeatable, tileable material set. Paint loss changes color, relief and
// reflectivity together. The same textures are embedded by GLTFExporter.
const size=512, area=size*size;
function texture(name:string,data:Uint8ClampedArray,srgb=false){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const context=canvas.getContext('2d')!;
  const pixels=context.createImageData(size,size);
  pixels.data.set(data);context.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(canvas);map.name=name;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  if(srgb)map.colorSpace=T.SRGBColorSpace;
  return map;
}
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
function noise(random:()=>number){
  const field=Float32Array.from({length:area},random);
  const at=(x:number,y:number,n:number)=>field[(y%n)*size+x%n];
  return (x:number,y:number,n:number)=>{
    const a=x*n/size,b=y*n/size,u=Math.floor(a),v=Math.floor(b);
    const t=a-u,f=b-v;
    return (1-f)*((1-t)*at(u,v,n)+t*at(u+1,v,n))+f*((1-t)*at(u,v+1,n)+t*at(u+1,v+1,n));
  };
}
const rgba=()=>new Uint8ClampedArray(area*4).fill(255);
function weather(){
  let seed=56719;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const sample=noise(rand),scratch=new Float32Array(area);
  const index=(x:number,y:number)=>(y&(size-1))*size+(x&(size-1));
  for(let s=0;s<600;s++){
    const angle=rand()*6.28,dx=Math.cos(angle),dy=Math.sin(angle);
    const x=rand()*size,y=rand()*size,length=3+rand()**4*59,weight=.28+rand()*.72;
    for(let i=0;i<length;i+=.6){
      const j=index(Math.floor(x+i*dx),Math.floor(y+i*dy));
      scratch[j]=Math.max(scratch[j],weight*rand()**.35*Math.sin(i*Math.PI/length));
    }
  }
  const height=new Float32Array(area),damage=new Float32Array(area),tone=new Float32Array(area);
  const normal=rgba(),orm=rgba();
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const j=index(x,y),k=j*4;
    const dust=sample(x,y,8)*.4+sample(x,y,23)*.38+sample(x,y,64)*.22;
    const fine=rand()-.5,grain=sample(x,y,124)-.5;
    const chip=clamp((dust*.4+sample(x,y,51)*.28+sample(x,y,175)*.32+fine*.15-.687)*17);
    const nick=damage[j]=Math.max(chip,scratch[j]);
    height[j]=.115*fine+.107*grain+.075*dust-.67*nick;
    tone[j]=(.5-dust)*.52+grain*.15+fine*.12;
    orm[k+1]=183+tone[j]*183+fine*56-65*nick;
    orm[k+2]=197+tone[j]*210+65*nick;
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const k=index(x,y)*4;
    const a=height[index(x-1,y)]-height[index(x+1,y)],b=height[index(x,y+1)]-height[index(x,y-1)];
    const l=127/Math.hypot(a,b,1);
    normal[k]=128+a*l;normal[k+1]=128+b*l;normal[k+2]=128+l;
  }
  const ormMap=texture('Scuffed • roughness + metalness',orm);
  const normalMap=texture('Scratches and pitting',normal);
  const maps=new Map<string,T.CanvasTexture>();
  function pigment(hex:string){
    const existing=maps.get(hex);
    if(existing)return existing;
    const channels=hex.match(/../g)!.map(v=>parseInt(v,16)),paint=rgba();
    for(let j=0;j<area;j++){
      const nick=damage[j],t=tone[j],dirt=Math.max(0,-t-.155)*1.45;
      const exposed=t<-.03?[81,56,35]:[219,178,121];
      for(let c=0;c<3;c++){
        const base=channels[c]*(.95+t*.52-dirt)+t*17;
        paint[j*4+c]=base+(exposed[c]-base)*nick;
      }
    }
    const map=texture('Enamel • '+hex,paint,true);
    maps.set(hex,map);return map;
  }
  return {ormMap,normalMap,pigment};
}
export function foundry(surfaces:Surface[]){
  const {ormMap,normalMap,pigment}=weather();
  // Bound image count even if every surface has a unique color.
  const colors=[...new Set(surfaces.filter(s=>!/gasket|socket|lens|glass/i.test(s.name)).map(s=>s.color))].slice(0,8);
  // Reuse similar pigments for the smaller fittings.
  const alloy=surfaces.find(s=>/brass/i.test(s.name))?.color??'bd8949';
  const edge=surfaces.find(s=>/copper/i.test(s.name))?.color??'d28953';
  let emitter:T.CanvasTexture|undefined;
  const metal=(name:string,hex:string,metalness:number,roughness:number)=>{
    const painted=colors.includes(hex);
    const mat=new T.MeshStandardMaterial({name,color:painted?0xffffff:'#'+hex,
      map:painted?pigment(hex):null,metalness:Math.min(1,metalness*1.15),roughness:Math.min(1,roughness*1.42),
      metalnessMap:ormMap,roughnessMap:ormMap,normalMap});
    return mat;
  };
  const brass=metal('Polished trim',alloy,.93,.315);
  const black=metal('Oiled iron','30221b',.7,.43);
  const copper=metal('Exposed edges',edge,.88,.35);
  function finish(s:Surface,g:T.BufferGeometry,steps:number,ring:number){
    const uv=g.getAttribute('uv'),pos=g.getAttribute('position'),stride=ring+1;
    const point=(i:number)=>new T.Vector3().fromBufferAttribute(pos,i);
    const lens=/\b(searchlight|lamp|headlight|lens|optic|beacon)\b/i.test(s.name)&&!/gasket|bezel|socket|housing|rim|frame/i.test(s.name);
    const width=Math.max(...s.sections.map(a=>Math.max(a[3],a[4])));
    const repeats=Math.max(1,Math.round(2*Math.PI*width/.76));
    const outer=s.axis!=='z'&&s.sections[0]['xyz'.indexOf(s.axis)]<0?-1:1;
    for(let j=0;j<=ring;j++){
      let v=0;
      for(let i=0;i<=steps;i++){
        const p=i*stride+j;
        if(i)v+=point(p).distanceTo(point(p-stride))/.76;
        uv.setXY(p,repeats*j/ring,v);
      }
    }
    for(let i=(steps+1)*stride;i<uv.count;i++){
      uv.setXY(i,uv.getX(i)*width*2/.76,uv.getY(i)*width*2/.76);
    }
    if(lens){
      // Radial falloff on the actual dome. The axial UV projects both cap
      // and shell into the same emissive iris without a seam at the pole.
      const end=s.sections[outer===1?s.sections.length-1:0];
      const a='xyz'.indexOf(s.axis),b=(a+1)%3,c=(a+2)%3;
      for(let i=0;i<uv.count;i++){
        const p=point(i);
        uv.setXY(i,.5+.49*(p.getComponent(b)-end[b])/width,.5+.49*(p.getComponent(c)-end[c])/width);
      }
      emitter??=irisMap();
      const light=new T.Color('#'+s.color);
      return new T.MeshStandardMaterial({name:'Luminous optic',color:light.clone().multiplyScalar(.10),metalness:.29,roughness:.18,
        emissive:light,emissiveIntensity:5.5,emissiveMap:emitter});
    }
    return metal(s.name,s.color,s.metal,s.rough);
  }
  function irisMap(){
      const iris=rgba();
      for(let j=0;j<area;j++){
        const r=Math.hypot(j%size-size/2,Math.floor(j/size)-size/2)*2/size;
        const ring=Math.exp(-(((r-.77)*49)**2))+.5*Math.exp(-(((r-.48)*68)**2));
        const theta=Math.atan2(Math.floor(j/size)-size/2,j%size-size/2);
        const grain=Math.sin(j*47.279)*Math.cos(j*39.033);
        const k=(Math.exp(-10*r*r)+ring*.13+.089*Math.exp(-3*r*r))*(1+grain*.33+.086*Math.sin(theta*124));
        const brightness=255*clamp(.007+1.21*k+Math.exp(-4*r*r)*.21);
        iris[j*4]=iris[j*4+1]=iris[j*4+2]=brightness;
      }
      return texture('Concentric optic',iris);
  }
  return {finish,black,brass,copper};
}
