import {depthArt} from '../ui/depth/art';
// Promotional stills use the actual game actors, sets and lighting palettes.
// They are staged separately so thumbnail legibility never changes gameplay.
import * as T from 'three';
import {gameKits} from '../ui/game-kits';
import {opening,atlas,catalog,extent,layout,type Recipe} from '../ui/foundation';
import {sprite,model,loadWorld,dispose} from '../ui/foundation-art';
import {artFiles} from '../ui/atlas-art';
import {backdrop,scenery,terrain,sky} from '../ui/foundation-world';
import {firstKit} from '../ui/first-kit';
import {ornament} from '../ui/action-stage';
import {trailLandscape} from '../ui/trail-world';

export const list=gameKits.map(({recipe:r,title})=>({
  key:r.scenario!,name:r.mode==='depth'?r.scenario!:atlas(r)??title.toLowerCase().replaceAll(' ','-')
}));
export async function render(key:string){
  const {recipe:r}=gameKits.find(item=>item.recipe.scenario===key)!;
  const canvas=document.createElement('canvas');
  canvas.width=1440;canvas.height=810;
  if(atlas(r)||r.mode==='depth'||r.mode==='platform')return illustration(canvas,r);
  return diorama(canvas,r);
}

async function illustration(canvas:HTMLCanvasElement,r:Recipe){
  const c=canvas.getContext('2d')!,k=r.scenario!;
  c.scale(1.5,1.5);c.imageSmoothingQuality='high';
  const files=r.mode==='depth'?depthArt(r):atlas(r)?artFiles(r):null;
  const art=files?[files['textures/backdrop.jpg'],...['pilot','landmark','objective',r.mode==='depth'?'strike':'scenery'].map(key=>files['assets/'+key+'.png'])]:
    [backdrop(opening(r)),...catalog(r).map(a=>sprite(r,a.model))];
  const images=await Promise.all(art.map(async(value,i)=>{
    const img=new Image(),isSvg=typeof value==='string';
    const url=URL.createObjectURL(new Blob([isSvg?value:new Uint8Array(value)],{type:isSvg?'image/svg+xml':i?'image/png':'image/jpeg'}));
    try{img.src=url;await img.decode();return img}finally{URL.revokeObjectURL(url)}
  }));
  const bg=images[0];
  c.drawImage(bg,0,0,bg.width*540/bg.height,540);
  function glow(x:number,y:number,s:number,color:string){
    const g=c.createRadialGradient(x,y,0,x,y,s);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g;c.fillRect(x-s,y-s,2*s,2*s);
  }
  function item(i:number,x:number,y:number,size:number,turn=0,shadow=18){
    const im=images[i],ratio=size/Math.max(im.naturalWidth,im.naturalHeight);
    const w=ratio*im.naturalWidth,h=ratio*im.naturalHeight;
    c.save();c.translate(x,y);c.rotate(turn);
    c.shadowColor='#050d29da';c.shadowBlur=shadow;c.shadowOffsetY=shadow*.55;
    c.drawImage(im,-w/2,-h/2,w,h);c.restore();
  }
  function sparkle(x:number,y:number,s:number){
    c.fillStyle='#fff7cd';c.beginPath();
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4,d=j%2?s*.21:s;
      c.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d*1.32);
    }
    c.closePath();c.fill();
  }
  function beam(points:number[][],color:string,thickness:number,dots=false){
    c.save();c.beginPath();c.lineJoin='round';c.lineCap='round';
    for(const [x,y] of points)c.lineTo(x,y);
    if(dots)c.setLineDash([9,23]);
    c.strokeStyle=color;c.lineWidth=thickness;c.shadowColor=color;c.shadowBlur=23;
    c.stroke();c.restore();
  }
  const dark=c.createRadialGradient(480,225,140,480,225,585);
  dark.addColorStop(0,'#120f2900');dark.addColorStop(1,'#0a132890');
  c.fillStyle=dark;c.fillRect(0,0,960,540);
  switch(k){
    case 'vault':
    case 'tide':
      item(k==='vault'?2:3,716,265,367);
      item(1,291,273,410);
      break;
    case 'prism':{
      c.fillStyle='#051c3a4d';c.fillRect(0,0,960,540);
      glow(132,205,190,'#ffaf35d9');glow(754,172,257,'#f502bcaf');
      const path=[[130,204],[348,204],[348,394],[544,394],[544,174],[748,174]];
      beam(path,'#ff8aeb',24);beam(path,'#fff9e4',9);
      item(1,132,369,441);
      for(const [i,[x,y]] of path.slice(1,-1).entries())item(2,x,y,146,i<2?.78:-.78);
      item(3,754,174,296);sparkle(823,115,30);sparkle(713,213,13);
      break;
    }
    case 'burrow':
      item(4,18,419,285,-.15);item(4,918,414,194,.12);
      glow(523,254,328,'#fff18bc0');item(2,740,350,279);
      item(1,252,283,412,-.09);item(3,504,232,212,.42);
      sparkle(571,155,18);sparkle(611,230,11);break;
    case 'batter':
      item(2,139,221,280);glow(502,302,298,'#56032fd1');
      beam([[366,325],[675,325]],'#ffefac',10,true);
      item(1,260,317,379,-.08);item(3,737,297,354,-.16);
      item(4,587,117,187,.18);break;
    case 'corsair':
      glow(491,232,271,'#fffabca1');
      beam([[259,330],[489,258],[711,307]],'#fff4bd',8,true);
      item(2,489,241,275);item(3,764,310,381,.13);
      item(1,223,229,405,-.12);item(4,489,402,144);break;
    case 'kindle':
      for(const [x,y,s] of [[74,142,270],[229,91,169],[925,151,348],[754,82,145]])item(4,x,y,s);
      glow(347,336,281,'#ffaf22fc');item(2,274,283,366);
      item(1,584,270,354,-.04);item(3,802,400,200,.17);
      for(let j=0;j<42;j++)glow((31+j*517)%960,(71+j*107)%540,3+j%6,'#ffffffe8');
      break;
    case 'cinder':
      item(2,184,264,270);item(4,648,310,171);
      glow(343,291,122,'#00e9ffcc');item(3,343,283,129,.12);
      item(1,475,382,275);break;
    case 'trench':
      glow(550,318,182,'#f8bfffea');item(3,551,330,181);
      item(4,780,196,350,.23);item(1,231,229,420,.08);
      for(let j=0;j<14;j++){
        c.strokeStyle='#b1ffffa6';c.lineWidth=2;c.beginPath();
        c.arc(10+(j*53)%145,226-(j*29)%210,4+j%8,0,Math.PI*2);c.stroke();
      }
      break;
    case 'clock':case 'star':
      glow(333,275,226,'#fff9c7df');glow(649,184,171,'#fffcb2fb');
      item(2,675,415,437);item(3,649,190,155);item(1,321,281,278,.14);
      sparkle(720,120,24);sparkle(585,141,14);break;
  }
  return canvas.toDataURL();
}

async function diorama(canvas:HTMLCanvasElement,r:Recipe){
  const k=r.scenario!,base=opening(r),world=await loadWorld(r),scene=new T.Scene();
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  const camera=new T.PerspectiveCamera(38,16/9,.05,170);
  const set=(x:number,y:number,z:number,X:number,Y:number,Z:number,fov=38)=>{
    camera.position.set(x,y,z);camera.lookAt(X,Y,Z);camera.fov=fov;camera.updateProjectionMatrix();
  };
  const moon=k==='trail',cool=moon||['umbra','spirit','lotus'].includes(k);
  const sun=new T.DirectionalLight(cool?0xe0eeff:0xffe5ca,2.25);
  sun.position.set(-12,24,13);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-26,right:26,top:26,bottom:-26,near:.1,far:90});
  sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0003;sun.shadow.normalBias=.02;
  const rim=new T.DirectionalLight(cool?0x72bfff:0xffbe7b,1.6);
  rim.position.set(4,4,-10);
  scene.add(sun,rim,new T.HemisphereLight(0xeffaff,0xb9a8aa,1.52));
  function light(x:number,y:number,z:number,color:number,intensity:number){
    const l=new T.PointLight(color,intensity,14);l.position.set(x,y,z);scene.add(l)
  }
  const slots=catalog(r);
  function place(i:number,x:number,y:number,z:number,scale=1,turn=0){
    const m=world?.models[i]?.clone()??model(r,slots[i].model);
    m.traverse(o=>o.castShadow=true);m.scale.setScalar(scale);m.position.set(x,y,z);m.rotation.y=turn;
    if(i===0&&['rally','harbor','trail','airmail','spirit'].includes(k)){
      for(const piece of firstKit(r).pieces)if(piece[0]==='wake')m.add(ornament(piece));
    }
    scene.add(m);return m;
  }
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  if(moon){
    scene.background=new T.Color('#182d56');scene.fog=new T.FogExp2(0x182d56,.026);
    scene.add(trailLandscape(r));
    for(const side of [-1,1]){
      light(side*3,1.8,side*7,side===1?0x11ffff:0x986eff,61);
      light(0,2.6,side*16,0xff9332,50);
    }
  }else{
    scene.background=world?new T.Color(0x628199):sky(base);
    scene.add(world?.stage??scenery(base));
    const ground=terrain(base);
    const tex=new T.DataTexture(ground.data,ground.size,ground.size);
    tex.colorSpace=T.SRGBColorSpace;tex.flipY=true;tex.needsUpdate=true;
    tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;
    const size=extent(base).land;
    const floor=new T.Mesh(new T.BoxGeometry(size,.5,size),new T.MeshStandardMaterial({map:tex}));
    floor.position.y=-.25;floor.receiveShadow=true;scene.add(floor);
    if(!['post','spirit','harbor','outpost','lotus'].includes(k)){
      for(const [x,z,s] of layout(base).decor)place(1,x,0,z,s);
    }
  }
  switch(k){
    case 'rally':
      set(1.3,2.4,6.2,0,1.1,-1.9,42);
      place(0,-.65,0,.4,1.22,-.33);place(2,1.13,.22,-4.7,1.57);break;
    case 'airmail':
      set(.22,5.3,7,0,3.3,-4,43);
      place(0,-1.42,2.56,.68,1.02,-.31).rotation.z=-.27;
      place(2,3.05,3.04,-4.25,3.73);place(1,-8,0,-14,2);break;
    case 'reactor':
      set(1.4,1.55,5,0,1,0,38);place(2,0,0,0,2,.12);
      light(-2,.5,1,0x00fcff,8);light(1,.5,-1,0xe626ff,11);break;
    case 'swarm':
      set(.46,.72,4.6,0,.72,0,34);place(2,0,0,0,1.65,-.19);
      place(1,-3.1,0,-2,1.1);place(1,3.4,0,-2.7,1.14);break;
    case 'umbra':
      set(0,1.76,5,0,1.37,0,42);place(2,0,.43,0,1);
      light(0,.55,1,0x07eaff,5);break;
    case 'trail':
      set(1.4,2.12,15.9,0,1.5,4,47);
      place(0,-.46,0,10.6,1.16,.12);place(2,.9,.63,4.2,1.95);
      light(.4,1.8,10,0xffac39,24);break;
    case 'lotus':
      set(.1,4.8,5.25,0,.45,0,39);
      place(1,-4.31,0,-2.1,.62);place(0,-1.53,0,.47,1.04,-2.42);
      place(2,1.63,0,.11,1.45,-.31);break;
    case 'spirit':
      set(-.1,3.92,6.2,0,.85,0,39);
      place(1,0,0,-5,.94);place(0,-1.65,0,.57,1.29,-2);
      place(2,1.66,0,.08,1.71,-.36);light(1,1,0,0xff9940,4);break;
    case 'outpost':
      set(.5,3.35,5.7,0,1,0,37);
      place(0,-1.42,0,.29,1.4,-1.91);place(2,1.48,0,-.62,1.4);
      place(1,4.78,0,-4.64,1.45);place(1,-5.5,0,-6,1.16);break;
    case 'post':
      set(.2,3.22,6.36,0,1,0,38);
      place(1,0,0,-4.8,.87);place(0,-1.55,0,.4,1.34,-1.91);
      place(2,1.67,0,.05,1.92,-.70);break;
    case 'harbor':
      set(0,5,6,0,.72,0,41);
      place(1,-4.29,0,-3.7,.83);place(0,-1.05,.02,.85,1.21,-1.11);
      place(2,1.63,0,-1.1,2.24);break;
    default:throw Error('Missing portrait '+k);
  }
  renderer.render(scene,camera);
  const data=canvas.toDataURL();
  if(scene.background instanceof T.Texture)scene.background.dispose();
  dispose(scene);world?.release();renderer.dispose();renderer.forceContextLoss();
  return data;
}
