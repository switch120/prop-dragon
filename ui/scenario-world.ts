import {grade} from './scenario-palette';
import * as T from 'three';
import {layout,type Recipe} from './foundation';

const tau=2*Math.PI;
const random=(s:number)=>()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t);};
const skies={
  airmail:['#ffe4b5','#428ed2'],harbor:['#eaffef','#4ba3cd'],
  post:['#ffe3af','#8bc1dc'],spirit:['#6253a0','#101735'],
  swarm:['#fff5c0','#47babe'],reactor:['#19233d','#070c1e']
} as const;
export function scenarioColors(r:Recipe){
  const id=r.scenario;
  const colors=id&&Object.hasOwn(skies,id)?skies[id as keyof typeof skies]:skies.airmail;
  const tint=grade(r);
  return colors.map(c=>'#'+tint(parseInt(c.slice(1),16)).toString(16).padStart(6,'0'));
}

export function scenarioSky(r:Recipe):T.Texture{
  const [horizon,zenith]=scenarioColors(r).map(c=>new T.Color(c));
  const data=new Uint8Array(256*4),color=new T.Color();
  for(let i=0;i<256;i++){
    color.lerpColors(horizon,zenith,smooth((i/255-.46)*2.2)).convertLinearToSRGB();
    data.set([color.r*255,color.g*255,color.b*255,255],i*4);
  }
  const map=new T.DataTexture(data,1,256);
  map.colorSpace=T.SRGBColorSpace;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// Shared world coordinates for the browser DataTexture and the exported PNG.
// Paint the courier roads from the actual delivery addresses. Curves soften
// the radial routes, with a wider cobbled square around the sorting office.
function roads(r:Recipe,size:number){
  const field=new Float32Array(size*size),scale=size/76;
  function dab(x:number,z:number,radius:number){
    const u=(x+38)*scale,v=(z+38)*scale,w=radius*scale;
    for(let j=Math.floor(v-w);j<v+w;j++)for(let i=Math.floor(u-w);i<u+w;i++){
      const k=j*size+i;
      field[k]=Math.max(field[k],1-((i-u)**2+(j-v)**2)/(w*w));
    }
  }
  dab(0,0,3.95);
  layout(r).pads.forEach(([x,z],i)=>{
    dab(x,z,2.45);
    for(let n=0;n<=80;n++){
      const t=n/80,bend=(i%2?1:-1)*Math.sin(t*Math.PI)*.126;
      dab(x*t+z*bend,z*t-x*bend,1.53);
    }
  });
  return field;
}

export function scenarioTerrain(r:Recipe,firstAct=false){
  const size=r.pixel?256:768,data=new Uint8Array(size*size*4);
  const rnd=random(r.seed+231),s=r.scenario;
  const paths=s==='post'?roads(r,size):null;
  const lattice=Float32Array.from({length:65536},rnd);
  function noise(x:number,z:number){
    const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
    // Wrap each axis independently. Crossing x = 0 from column 255 must
    // interpolate against column 0 of the same row, not the row below.
    const left=i&255,right=(i+1)&255,top=(j&255)<<8,bottom=((j+1)&255)<<8;
    return ((1-u)*lattice[top+left]+u*lattice[top+right])*(1-v)+
      ((1-u)*lattice[bottom+left]+u*lattice[bottom+right])*v;
  }
  const tone=grade(r);
  // Integers below are sRGB swatches. Keep the inner loop allocation-free.
  function paint(k:number,a:number,b:number,t:number,tint:number){
    const mix=clamp(t);
    a=tone(a);b=tone(b);
    for(let h=0;h<3;h++){
      const shift=16-h*8;
      const channel=(a>>shift&255)*(1-mix)+(b>>shift&255)*mix+tint;
      data[k*4+h]=Math.max(0,Math.min(255,Math.round(channel)));
    }
    data[k*4+3]=255;
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=j*size+i,x=76*i/size-38,z=76*j/size-38;
    const a=noise(.13*x,.13*z),b=noise(.49*x,.49*z),f=noise(2*x,2*z),grain=rnd()-.5;
    const edge=Math.max(Math.abs(x),Math.abs(z));
    if(s==='airmail'){
      // Swirling banks with a cool underside and a sunlit upper lip.
      const cloud=.64*a+.24*b+.12*noise(.87*x,1.2*z);
      const curl=noise(.15*x+b,.44*z+a*.72);
      const rim=smooth(1-Math.abs(cloud+.17*curl-.68)*16);
      paint(k,0x6797d7,0xfff0d2,smooth((cloud+.17*curl-.42)*3.75),19*rim+8*f+5*grain);
    }else if(s==='harbor'||s==='spirit'){
      const day=s==='harbor';
      const ripple=noise(.72*x+b,3.8*z+a);
      const foam=smooth((ripple-.72)*4)*smooth((b-.32)*2.3);
      const shoal=day?smooth((edge-16+a*8)*.071):0;
      const wave=.46*a+.26*b+.16*f+.12*ripple;
      paint(k,day?0x075893:0x131332,day?0x71f6ce:0x465b97,wave+.63*shoal,
        (day?52:28)*foam+grain*6+(day?0:11*Math.sin(z*1.63+4*a)));
    }else if(paths){
      const path=paths[k]+.15*(f-.5);
      const brick=Math.min(Math.abs((z+38)%.59-.3),Math.abs((x+76+Math.floor((z+38)/.59)*.49)%1-.5));
      const texture=((a-.5)*34+(f-.5)*20+grain*12)*(firstAct ? .68:1);
      if(path>.29)paint(k,0xb67049,firstAct?0xffdf98:0xffd592,path,texture*.6-(brick<.055?13:0));
      else if(firstAct)paint(k,0x835731,0xe7ab48,.78*a+.36*b,texture-(path>.1?21:0)-smooth((edge-16)*.08)*24);
      else paint(k,0x967135,0xf0b743,.78*a+.36*b,texture-(path>.1?21:0));
    }else if(s==='swarm'){
      // Speckles of pollen catch the light in soft, cool beds of moss.
      const moss=smooth((a+.35*b-.48)*3),pollen=smooth((noise(x*4,z*4)-.74)*6);
      const crumb=grain*11+(f-.5)*34+29*pollen;
      paint(k,0x715148,0x71aa48,moss,crumb+24*b-24*smooth((edge-20)*.11));
    }else{
      // Inlaid circuits, recessed plate seams and a segmented central ring.
      const u=Math.abs((x+42)%6-3),v=Math.abs((z+42)%6-3);
      const seam=Math.max(u,v),d=Math.hypot(x,z),ring=Math.abs(d-8);
      const line=Math.min(Math.abs(u-.94),Math.abs(v-.94),ring);
      const circuit=(line<.078&&seam<2.52)||(ring<.19&&Math.sin(Math.atan2(z,x)*20)>-.4);
      if(circuit)paint(k,0x42dadf,0x82f4ff,b,0);
      else paint(k,0x0a1428,0x415679,seam>2.87?.05:seam>2.7?.77:.36+a*.34,
        grain*6+26*clamp(1-line*2.9)+(ring<.55?12:0));
    }
  }
  return {size,data};
}

type V=[number,number,number];
type Band=[height:number,radius:number,color:number];
// Indexed batches share a single material per lighting treatment. All
// pigments are linear vertex colours and survive the GLB round trip.
class Batch{
  constructor(private tone:ReturnType<typeof grade>){}
  private xyz:number[]=[];
  private rgb:number[]=[];
  private triangles:number[]=[];
  private colors=new Map<number,T.Color>();
  point([x,y,z]:V,c:number,shade=1){
    let color=this.colors.get(c);
    if(!color){color=new T.Color(this.tone(c));this.colors.set(c,color);}
    this.rgb.push(color.r*shade,color.g*shade,color.b*shade);
    return this.xyz.push(x,y,z)/3-1;
  }
  tri(i:number,j:number,k:number){this.triangles.push(i,j,k);}
  quad(i:number,j:number,k:number,l:number){this.tri(i,j,k);this.tri(k,l,i);}
  panel(a:V,b:V,c:V,d:V,color:number,top=color){
    this.quad(this.point(a,color),this.point(b,color),this.point(c,top),this.point(d,top));
  }
  // Turn a cross section around Y. Offset the cap to lean a stem or cliff.
  lathe(x:number,y:number,z:number,bands:Band[],n=8,depth=1,lean=0){
    const base=bands[0][0],height=bands[bands.length-1][0]-base;
    let last:number[]=[];
    for(const [h,r,c] of bands){
      const row=Array.from({length:n},(_,i)=>{
        const a=tau*i/n;
        return this.point([x+r*Math.cos(a)+lean*(h-base)/height,y+h,z+r*Math.sin(a)*depth],c,i%3===0?.91:1);
      });
      if(last.length)for(let i=0;i<n;i++){
        const j=(i+1)%n;this.quad(last[i],row[i],row[j],last[j]);
      }
      else for(let i=1;i<n-1;i++)this.tri(row[0],row[i],row[i+1]);
      last=row;
    }
    for(let i=1;i<n-1;i++)this.tri(last[0],last[i+1],last[i]);
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,top=c){
    const ring=(a:number,color:number)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
      this.point([x+u*w*.5,y+a*h*.5,z+v*d*.5],color));
    const b=ring(-1,c),t=ring(1,top);
    this.quad(b[0],b[1],b[2],b[3]);this.quad(t[3],t[2],t[1],t[0]);
    for(let i=0;i<4;i++){const j=(i+1)%4;this.quad(b[i],t[i],t[j],b[j]);}
  }
  finish(group:T.Group,name:string,lit:boolean,shadow:boolean){
    if(!this.triangles.length)return;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    geo.setIndex(this.triangles);geo.computeVertexNormals();
    const base={vertexColors:true,side:T.DoubleSide};
    const material=lit?new T.MeshStandardMaterial({...base,flatShading:true,roughness:.93}):new T.MeshBasicMaterial(base);
    const mesh=new T.Mesh(geo,material);
    mesh.name=name;mesh.castShadow=shadow;mesh.receiveShadow=lit;group.add(mesh);
  }
}

function cloudways(body:Batch,sky:Batch,light:Batch,rnd:()=>number){
  const ivory=0xffefd2,red=0xdb5143,wood=0x593444;
  function island(x:number,y:number,z:number,w:number,mill:boolean){
    body.lathe(x,y,z,[[-1.85*w,.08*w,0x55507f],[-.84*w,.72*w,0xa16969],
      [-.42*w,w,0xe4a070],[-.25*w,.93*w,0x97574b],[-.17*w,1.04*w,0x67933d],
      [0,.95*w,0xbfe263]],9,.84,-w*.27);
    for(let i=0;i<6;i++){
      const a=i*tau/6,u=x+Math.sin(a)*w*.72,v=z+Math.cos(a)*w*.58,h=(.13+rnd()*.22)*w;
      body.lathe(u,y-.12,v,[[0,h*.42,0x22726a],[h*.53,h*.31,0x67a944],[h,.04,0xe0e765]],6);
    }
    if(!mill)return;
    const h=w*1.55;
    // Whitewashed lookout towers with tiled eaves, timber galleries
    // and striped canvas tips. Place the sails forward of the galleries.
    body.lathe(x,y,z,[[0,.35*w,wood],[.13*h,.32*w,red],[.16*h,.29*w,ivory],
      [.54*h,.24*w,ivory],[.55*h,.31*w,wood],[.59*h,.31*w,wood],
      [.6*h,.23*w,ivory],[.79*h,.2*w,ivory],[.81*h,.32*w,wood],
      [.86*h,.29*w,red],[h,.035*w,0xff9249]],10);
    for(const sign of [-1,1])body.box(x+sign*w*.118,y+.32*h,z+w*.245,.082*w,.26*w,.08*w,wood,0x277578);
    const rotor=(a:number,d:number,b:number):V=>[x+w*(d*Math.cos(a)-b*Math.sin(a)),
      y+.69*h+w*(d*Math.sin(a)+b*Math.cos(a)),z+w*.36];
    for(let i=0;i<4;i++){
      const a=i*tau/4+.42+x*.081;
      body.panel(rotor(a,.05,-.023),rotor(a,.98,-.023),rotor(a,.98,.026),rotor(a,.05,.026),wood);
      const points=[.21,.69,.765,.88,.975];
      for(let j=1;j<points.length;j++){
        const l=points[j-1],r=points[j];
        body.panel(rotor(a,l,.026),rotor(a,r,.026),rotor(a,r,.08+r*.135),rotor(a,l,.08+l*.135),j%2?ivory:red);
      }
    }
    body.box(x,y+.69*h,z+w*.37,.2*w,.2*w,.13*w,wood,0xffb234);
    body.panel([x,y+h,z],[x,y+h+.35*w,z],[x+.67*w,y+h+.22*w,z],[x+.36*w,y+h+.12*w,z],red);
  }
  island(-15,.017,-26,2.65,false);
  island(14,5.1,-36,4.9,true);
  island(-31,4.2,-40,6.2,true);
  for(let i=1;i<10;i++){
    const a=i*tau/10;
    island(Math.sin(a)*49,2+rnd()*7,-Math.cos(a)*49,2.5+rnd()*3.8,i%3!==0);
  }
  for(let i=0;i<65;i++){
    const a=i*2.4,d=34/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
    const x=d*Math.sin(a),z=d*Math.cos(a);
    const elevated=i%4===0&&z>-24;
    const y=elevated?10+rnd()*6:-1.35;
    if(Math.hypot(x+15,z+26)<10)continue;
    for(let j=-1;j<=1;j++){
      const w=2.5+rnd()*4,h=w*(j===0?.85:.53);
      sky.lathe(x+j*w*.73,y,z,[[0,.55*w,0x7995cf],[h*.29,w,0xaacdea],
        [.64*h,.968*w,0xe3eeff],[.89*h,.62*w,0xffefd6],[h,.16*w,0xfffbef]],8,.82);
      if(j===0)sky.lathe(x+w*.31,y+h*.26,z+w*.3,[[0,.37*w,0xcce3ef],
        [h*.39,.61*w,0xe4f2ff],[h*.76,.46*w,0xfff6e4],[h*.91,.12*w,0xfffcf4]],8,.91);
    }
  }
  // Balloon gores taper to the wicker basket. Keep the middle of the
  // approach clear so neither a vane nor a balloon can be read as a gate.
  for(const [x,y,z,w] of [[-18.9,7.6,-44,2.3],[35,8,29,2.9],[-39,7,34,2.1]]){
    const rows=[[0,.18],[.66,.71],[1.25,1],[1.87,.89],[2.27,.51],[2.39,.052]];
    for(let i=0;i<14;i++){
      const at=(n:number,k:number):V=>{
        const [h,r]=rows[k],a=tau*n/14;
        return [x+w*r*Math.sin(a),y+w*h,z+w*r*Math.cos(a)];
      };
      for(let k=0;k<rows.length-1;k++){
        const fabric=i%2?ivory:0xc55435;
        body.panel(at(i,k),at(i+1,k),at(i+1,k+1),at(i,k+1),k?fabric:wood,fabric);
      }
    }
    body.lathe(x,y,z,[[-.69*w,.2*w,wood],[-.4*w,.26*w,0xe9a451],[-.33*w,.26*w,wood]],8);
    for(const u of [-1,1])body.box(x+w*.17*u,y-w*.18,z,.027*w,.48*w,.027*w,wood);
  }
  light.lathe(-11,9,-53,[[0,.35,ivory],[.7,2.1,ivory],[2.9,3.15,0xfffaa6],
    [5.1,2.1,ivory],[5.8,.35,ivory]],16,.15);
}

function harbor(r:Recipe,body:Batch,lights:Batch,rnd:()=>number){
  const wood=0x653b37,sand=0xffd390;
  // Side wharves project in from the borders, clear of the work sites.
  for(const sign of [-1,1]){
    for(let i=0;i<12;i++){
      const x=sign*(34+rnd()*2),z=i*5-29,w=3+rnd()*3;
      body.lathe(x,-.7,z,[[0,w*1.3,0xebaa62],[.96,w,sand],[1.21,.85*w,0xffeabe]],9,1.3);
      body.lathe(x,.4,z,[[0,w*.61,0x196969],[.34*w,w*.49,0x64ac52],[.49*w,.2*w,0xbce566]],7);
    }
    for(const z of [-15,3,19]){
      for(let i=0;i<11;i++){
        body.box(sign*(27+.72*i),.27,z,.67,.26,2.92,wood,i%3?0xe49856:0xffbc71);
        if(i%4===0)for(const k of [-1,1]){
          body.lathe(sign*(27+.72*i),0,z+k*1.42,[[0,.2,wood],[.82,.18,0x854c39],[.88,.19,sand]],6);
        }
      }
    }
    for(const z of [-8,10]){
      const x=sign*28;
      body.lathe(x,-.15,z,[[0,.74,wood],[.6,1.1,0x8a4935],[.74,1.12,0xffecb7]],8,2.36);
      body.box(x,2.32,z,.13,4.1,.14,wood);
      for(let i=0;i<2;i++){
        const side=i===0?-1:1,y=i===0?4.18:3.37;
        body.panel([x,1,z],[x,1,z+side*2],[x+.43,1.91,z+side*1.1],[x,y,z],i?0xeb5543:0xffe7b3,i?0xff985b:0xffffff);
      }
    }
  }
  const [[lx,lz]]=layout(r).decor;
  body.lathe(lx,-.12,lz,[[0,4,0xc07e4d],[.18,3.62,sand],[.22,2.85,0xffebb0]],11);
  for(let i=0;i<325;i++){
    const x=rnd()*62-31,z=rnd()*58-29,l=.24+rnd()**2*1.46;
    lights.panel([x-l,.022,z],[x,.022,z-.08],[x+l,.022,z+.05],[x,.022,z+.062],0x80e7ec,i%4?0x77e5de:0xfffcdd);
  }

}

function village(r:Recipe,body:Batch,lights:Batch,rnd:()=>number,clearing:boolean){
  const bark=0x6c3d36,flame=[0xd84327,0xff962e,0xb43722,0x9da338];
  function maple(x:number,z:number,w:number){
    body.lathe(x,0,z,[[0,.26*w,bark],[1.78*w,.1*w,0x926439]],6);
    for(let i=-1;i<=1;i++){
      const u=x+i*w*.43,y=(1.53-.4*Math.abs(i))*w,color=flame[Math.floor(rnd()*4)];
      body.lathe(u,y,z,[[0,.48*w,0x862e1d],[.51*w,.75*w,color],
        [1.2*w,.54*w,color],[1.41*w,.16*w,0xffda6e]],7,.93,i*w*.16);
    }
  }
  function cottage(x:number,z:number,roof:number){
    body.box(x,1.36,z,4.8,2.76,3.7,0xc47550,0xffe8b2);
    for(const sign of [-1,1]){
      const e=x+sign*2.7;
      body.panel([e,2.58,z-2.24],[e,2.58,z+2.24],[x,4.56,z+2.24],[x,4.56,z-2.24],roof,roof===0x363b5b?0x688f87:0xf17b38);
      const wall=z+sign*1.85;
      body.tri(body.point([x-2.5,2.68,wall],bark),body.point([x+2.5,2.68,wall],bark),
        body.point([x,4.54,wall],0xf9b870));
      body.box(x+sign*1.42,1.64,z+1.87,.89,1.16,.12,bark);
      lights.box(x+sign*1.42,1.64,z+1.97,.65,.86,.08,0xffc740,0xffee95);
    }
    body.box(x,1,z+1.92,1.14,2,.21,0x693537,0x923f28);
    body.box(x+1.45,3.72,z-.75,.73,1.96,.75,bark,0x9f4f34);
    body.box(x+1.45,4.73,z-.75,.95,.24,.94,0x623633);
  }
  for(const sign of [-1,1]){
    // Leave a gap in the foreground canopy and a clear view down the lane.
    // Only the sorting house has a vermilion roof in this district.
    if(clearing){
      for(const z of [-15,1,17]){
        cottage(29.75*sign,z+sign*2,0x363b5b);
        maple(28.7*sign,z+sign*2+5,1.6+rnd()*.6);
        maple(31.4*sign,z+sign*2+8,1.34+rnd()*.5);
      }
      for(let i=0;i<6;i++){
        const x=sign*(11+3.6*i);
        maple(x,29+rnd()*2,1.44+rnd()*1.2);
        maple(x+sign*2,-29-rnd()*2,1.55+rnd());
      }
      continue;
    }
    for(let i=0;i<5;i++){
      const z=-19+i*9;
      cottage(29.6*sign,z,i%2?0x8d3028:0x363b5b);
      maple(28.5*sign,z+4.5,1.3+rnd()*.58);
      for(let p=0;p<4;p++)body.box(26.7*sign,.61,z-2+p*.83,.23,1.22,.23,bark,0xf6cb88);
      body.box(26.7*sign,.76,z-.73,.15,.24,3.52,0xe4a45d);
    }
    for(let i=0;i<14;i++)maple(i*4.24-27.5,sign*(28.5+rnd()*2),1.2+rnd());
  }
  const {pads}=layout(r);
  for(const [x,z] of pads){
    const k=23/Math.max(Math.abs(x),Math.abs(z));
    if(Math.hypot(x*(k-1),z*(k-1))>4)maple(x*k,z*k,1.24);
  }
  for(let i=0;i<540;i++){
    const x=rnd()*54-27,z=rnd()*54-27,w=.084+rnd()*.21;
    body.panel([x-w,.026,z],[x,.05,z-w*.64],[x+w,.07,z+w*.42],[x,.086,z+w*.4],flame[i%4],0xffce51);
  }
}

function marsh(r:Recipe,body:Batch,lights:Batch,rnd:()=>number){
  const {pads}=layout(r);
  function star(x:number,y:number,z:number,w:number){
    for(let i=0;i<4;i++){
      const a=tau*i/4;
      const ray=(u:number,v:number):V=>[x+w*(u*Math.cos(a)-v*Math.sin(a)),y,z+w*(u*Math.sin(a)+v*Math.cos(a))];
      lights.panel(ray(0,0),ray(.19,-.19),ray(i%2?1.62:1,0),ray(.19,.19),0xfffcea,0xa0f8ff);
    }
  }
  for(let i=0;i<250;i++){
    const x=rnd()*66-33,z=rnd()*60-30;
    if(Math.hypot(x,z)<4||pads.some(([a,b])=>Math.hypot(x-a,z-b)<3.1))continue;
    const w=.45+rnd()*.65;
    if(i%3){
      star(x,.04,z,w*(i%8?.13:.33));
      continue;
    }
    for(let k=0;k<3;k++){
      const u=x+Math.sin(k*2.4)*w,v=z+Math.cos(k*2.4)*w,h=w*(.95-k*.22);
      body.lathe(u,0,v,[[0,h,0x143256],[.08,h*.92,0x1a9483]],8,.91);
    }
    if(i%2)continue;
    for(let j=0;j<8;j++){
      const a=j*tau/8;
      const petal=(u:number,v:number,h:number):V=>[x+w*(u*Math.cos(a)-v*Math.sin(a)),h*w+.11,z+w*(u*Math.sin(a)+v*Math.cos(a)+1)];
      lights.panel(petal(0,0,0),petal(.43,-.19,.12),petal(.68,0,.49),petal(.43,.19,.12),0xffd3eb,0xf768d8);
    }
    lights.lathe(x,.11,z+w,[[0,.23*w,0xff9d42],[.4*w,.12*w,0xfffca4]],6);
  }
  // Weeping willow curtains and luminous seed pods, away from the cats.
  for(let i=0;i<18;i++){
    const x=(i%2?1:-1)*(28.5+rnd()*3),z=(i>>1)*6.8-27;
    body.lathe(x,0,z,[[0,1.2,0x0e203c],[2.2,.45,0x492965],[4,.62,0x205689]],7,1,.56);
    body.lathe(x,3.28,z,[[0,2.8,0x231942],[1.52,3.32,0x17446e],[2.95,1.43,0x18898b]],9);
    for(let j=0;j<13;j++){
      const a=j*tau/13,u=x+Math.sin(a)*2.71,v=z+Math.cos(a)*2.71,h=.67+rnd()*2.82;
      body.lathe(u,h,v,[[0,.07,0x78f6d9],[.64,.38,0x216989],[4.47-h,.19,0x242658]],5);
      if(j%3===1)star(u,h-.1,v,.28);
    }
  }
}

function garden(body:Batch,lights:Batch,rnd:()=>number){
  for(let i=0;i<550;i++){
    const a=i*2.4,x=Math.sin(a),z=-Math.cos(a);
    // A low sweep in the meadow behind the opening flight path keeps
    // the dark trajectory dots silhouetted against sky, even in remixes.
    const growth=z<0?smooth((Math.abs(x)-.29)*5.3):1;
    const radius=(32+rnd()*8)/Math.max(Math.abs(x),Math.abs(z)),height=2+rnd()**2*(1.6+9.4*growth);
    const green=i%3?0x4c922b:0x13785a;
    const leaf=(u:number,v:number,h:number):V=>[x*(radius-u)+z*v,h,z*(radius-u)-x*v];
    const base=body.point(leaf(0,-.46,-.36),0x154629),root=body.point(leaf(0,.46,-.36),0x254d2b);
    const l=body.point(leaf(.89,-.92,height*.49),green);
    const mid=body.point(leaf(1.32,0,height*.53),0x87bf48),q=body.point(leaf(.9,.9,height*.58),green);
    const tip=body.point(leaf(.76+rnd()*4.67,rnd()*6-3,height),0xbde678);
    body.tri(base,l,mid);body.tri(mid,l,tip);body.tri(base,mid,root);body.tri(root,mid,q);body.tri(mid,tip,q);
  }
  // Lean the flower heads toward the player. Each petal curves up along
  // its centre rib and folds back at the tip.
  for(let i=0;i<19;i++){
    const a=(i+.43)*tau/19,s=Math.sin(a),c=-Math.cos(a),d=34/Math.max(Math.abs(s),Math.abs(c));
    const h=8+rnd()*6.1,x=s*(d-3),z=c*(d-3),w=3.4+rnd()*2;
    if(i===0||i===18)continue;
    const color=[0xe65573,0xff7722,0xffb29b,0xc95783][i%4];
    body.lathe(x,0,z,[[0,.82,0x124339],[h*.7,.49,0x458c36],[h,.69,0x99c346]],8);
    const at=(u:number,v:number,b:number):V=>[x+c*u-s*b,h+v,z-s*u-c*b];
    // One closed disk behind the seed heads prevents gaps against the sky.
    const petals=7+i%4,center=body.point(at(0,0,.31*w),0xdb7823);
    for(let j=0;j<petals;j++){
      const rim=(a:number)=>body.point(at(.327*w*Math.cos(a),.327*w*Math.sin(a),w*.162),0x91371c);
      body.tri(center,rim(j*tau/petals),rim((j+1)*tau/petals));
    }
    for(let j=0;j<petals;j++){
      const t=j*tau/petals+i*.93;
      const petal=(u:number,v:number,b:number)=>at(w*(u*Math.cos(t)-v*Math.sin(t)),w*(u*Math.sin(t)+v*Math.cos(t)),w*b);
      for(const sign of [-1,1]){
        const rib=petal(.66,0,.16),tip=petal(1,0,.025);
        const rim=petal(.88,.21*sign,.012),edge=petal(.61,.27*sign,.079);
        body.panel(petal(.16,0,.08),rib,edge,petal(.3,.08*sign,.087),0xa13235,color);
        body.panel(rib,tip,rim,edge,color,0xffdfb2);
      }
      body.lathe(...petal(.215,0,.32),[[0,.033*w,0xdb7029],[.064*w,.054*w,0xffde77]],5);
    }
  }
  // Low folded clover clusters frame the play area without introducing
  // another golden target or breaking a shot at eye height.
  for(let i=2;i<215;i++){
    const x=(rnd()-.5)*49,z=(rnd()-.5)*49,w=.13+rnd()*.27;
    if(Math.hypot(x,z)<8)continue;
    for(let j=0;j<3;j++){
      const angle=i*1.44+j*tau/3,cs=Math.cos(angle),sn=Math.sin(angle);
      const p=(u:number,v:number,h:number):V=>[x+w*(u*cs-v*sn),w*h,z+w*(u*sn+v*cs)];
      for(const side of [-1,1]){
        const edge=p(.57,.35*side,.38),tip=p(1,.13*side,.46);
        body.panel(p(0,0,-.13),p(.54,0,.28),p(.88,0,.42),edge,side>0?0x126855:0x368546,0xa5d950);
        body.tri(body.point(p(.88,0,.42),0x44964c),body.point(tip,0xa4d852),body.point(edge,0x98d954));
      }
    }
  }
  // Uneven hedgerow at soil level, below the giant grass and stems.
  for(let i=0;i<96;i++){
    const a=i*tau/96,c=Math.cos(a),s=Math.sin(a),d=34/Math.max(Math.abs(c),Math.abs(s));
    const h=1.7+rnd()*2.7;
    body.lathe(c*d,-.7,s*d,[[0,2.6,0x543428],[h*.48,3.3,0x286340],[h,1.76,0x76af37]],7);
  }
  for(let i=0;i<320;i++){
    const x=rnd()*50-25,z=rnd()*50-25,w=.04+rnd()**2*.14;
    body.lathe(x,0,z,[[0,w,0x4e362b],[w*.5,w*.7,0xb6905d]],5,.8);
  }
  for(let i=0;i<700;i++){
    const x=rnd()*54-27,z=rnd()*54-27,h=.06+rnd()*.18;
    body.panel([x-h,.008,z],[x,.014,z+h],[x+h*.65,h,z+.8*h],[x+.03,h*.7,z-h*.3],0x38642c,0xcde74f);
    if(i%7===0){
      const y=1.6+rnd()*5;
      lights.panel([x-.047,y,z],[x,y-.09,z],[x+.047,y,z],[x,y+.09,z],0xffe990,0xfffcb4);
    }
  }
}

function reactor(body:Batch,lights:Batch){
  const ink=0x0a1327,steel=0x344968,cyan=0x47f4ff,red=0xff5371;
  body.box(0,20,0,74,.6,74,ink);
  for(let side=0;side<4;side++){
    const axis=side%2,sign=side<2?-1:1;
    function block(u:number,y:number,d:number,w:number,h:number,t:number,color:number,glow=false){
      const b=glow?lights:body;
      if(axis)b.box(sign*d,y,u,t,h,w,color);
      else b.box(u,y,sign*d,w,h,t,color);
    }
    block(0,9.7,36,73,20,1,ink);
    for(let i=-3;i<=3;i++){
      const x=i*10;
      block(x,6,35.22,9.69,12,.31,0x1c2a46);
      block(x,3.98,34.89,8,6,.37,steel);
      block(x,4,34.65,7.66,5.44,.28,ink);
      for(let j=0;j<6;j++)block(x,2+j*.76,34.21,6.7,.53,.34,0x233450);
      block(x,7.7,34.97,6.1,.23,.34,cyan,true);
      for(const k of [-1,1]){
        block(x+k*3.77,4.13,34.16,.17,4.68,.18,cyan,true);
        block(x+k*3.39,1,34.23,.3,.6,.45,red,true);
      }
      block(x+5,8,34,1.41,16,3.1,steel);
      block(x+5,6.2,32.3,.5,12.4,.6,0x506383);
      block(x+5,6,31.97,.16,11,.12,red,true);
      block(x,12,34,10,.63,4.1,steel);
      block(x,11.62,31.86,9.4,.19,.17,cyan,true);
      if(axis)continue;
      block(x,18,17,.85,1.43,34,steel);
      block(x,17.24,17,.38,.16,32,cyan,true);
      // Inward diagonal knee braces support the roof trusses.
      const p=(dx:number,y:number,d:number):V=>[x+dx,y,d*sign];
      body.panel(p(-.66,12,34),p(.66,12,34),p(.66,18,24),p(-.66,18,24),steel,0x809ab2);
      lights.panel(p(-.1,12,33.8),p(.1,12,33.8),p(.1,18,23.8),p(-.1,18,23.8),cyan);
    }
  }
  for(let i=0;i<64;i++){
    const a=i*tau/64,b=a+tau*.012;
    const rim=(t:number,h:number):V=>[12*Math.cos(t),h,12*Math.sin(t)];
    lights.panel(rim(a,12),rim(b,12),rim(b,12.5),rim(a,12.5),i%8===0?red:cyan);
    body.panel(rim(a,12.5),rim(b,12.5),rim(b,13.75),rim(a,13.75),steel,ink);
  }
}

export function scenarioScenery(r:Recipe,clearing=false):T.Group{
  const tone=grade(r),group=new T.Group(),rnd=random(r.seed+1281);
  const body=new Batch(tone),sky=new Batch(tone),lights=new Batch(tone);
  group.name='Scenery '+r.scenario;
  switch(r.scenario){
    case 'airmail':cloudways(body,sky,lights,rnd);break;
    case 'harbor':harbor(r,body,lights,rnd);break;
    case 'post':village(r,body,lights,rnd,clearing);break;
    case 'spirit':marsh(r,body,lights,rnd);break;
    case 'swarm':garden(body,lights,rnd);break;
    case 'reactor':reactor(body,lights);break;
  }
  body.finish(group,'Surroundings',true,r.scenario!=='reactor');
  sky.finish(group,'Clouds',true,false);
  lights.finish(group,'Light accents',false,false);
  return group;
}
