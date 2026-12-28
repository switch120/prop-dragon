import {scenarioSky,scenarioScenery,scenarioTerrain} from './scenario-world';
import {scenarioBackdrop} from './scenario-sprites';
import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {zlibSync} from 'three/examples/jsm/libs/fflate.module.js';
import {curatedTerrain} from './curated';
import {featured,palettes,opening,type Recipe} from './foundation';
import {horizon} from './foundation-sprites';
import {valleyTerrain,valleySky,valleyScenery} from './foundation-landscape';
import pickup from './foundation-audio/pickup.wav';
import jump from './foundation-audio/jump.wav';
import pulse from './foundation-audio/pulse.wav';
export const effects={pickup,jump,pulse};

function random(seed:number){return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);}
const rgb=(color:string)=>color.slice(1).match(/../g)!.map(c=>parseInt(c,16));
const blend=(a:number[],b:number[],f:number)=>a.map((x,i)=>x+(b[i]-x)*f);
const styles={
  forest:['#8bb654','#dbbb7d','#436d49','#6283a2','#ffe8be'],
  dusk:['#775583','#c18484','#433755','#433464','#ffbf98'],
  desert:['#eaac63','#f5cb8b','#a55e45','#6ba0ca','#ffdea7'],
  snow:['#ebf6ff','#adcfe0','#556996','#477aaf','#fff6df']
};
export function terrain(recipe:Recipe){
  const r=opening(recipe);
  const key=featured(r);
  if(key)return curatedTerrain(r,key,recipe.v===3);
  if(r.scenario)return scenarioTerrain(r,recipe.v===3);
  if(r.v===2)return valleyTerrain(r);
  const [a,b]=styles[r.theme].map(rgb),rnd=random(r.seed),size=r.pixel?64:512;
  const data=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=38*(i/size-.5),z=38*(j/size-.5),d=Math.hypot(x,z);
    const mottling=Math.sin(x*2+Math.cos(z*2))+Math.sin(z*1.7-x)+Math.cos((z+x)*5)*.35;
    const trail=Math.min(Math.abs(x-Math.sin(z*.52)*.6),Math.abs(z+.6*Math.sin(x*.5)),Math.abs(d-8.8));
    const c=blend(a,b,Math.min(1,Math.max(0,1.8-trail*1.25+(rnd()-.5)*.4+mottling*.12)));
    const shift=mottling*6+(rnd()-.5)*23-12*Math.max(0,Math.min(3,d-12));
    data.set([...c.map(v=>Math.round(Math.min(255,Math.max(0,v+shift)))),255],4*(j*size+i));
  }
  return {data,size};
}
// Lossless terrain map, usable in the standalone browser and Node build.
export function png({data,size}:ReturnType<typeof terrain>){
  const u32=(n:number)=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255];
  function chunk(type:string,bytes:Uint8Array){
    const name=new TextEncoder().encode(type);
    let crc=-1;
    for(const block of [name,bytes])for(const b of block){
      crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    const out=new Uint8Array(12+bytes.length);
    out.set([...u32(bytes.length),...name]);out.set(bytes,8);out.set(u32(~crc),8+bytes.length);return out;
  }
  const rows=new Uint8Array(size*(size*4+1));
  for(let y=0;y<size;y++)rows.set(data.subarray(y*size*4,(y+1)*size*4),y*(size*4+1)+1);
  const blocks=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',new Uint8Array([...u32(size),...u32(size),8,6,0,0,0])),
    chunk('IDAT',zlibSync(rows,{level:3})),chunk('IEND',new Uint8Array())];
  const bytes=new Uint8Array(blocks.reduce((n,b)=>n+b.length,0));
  let off=0;for(const block of blocks){bytes.set(block,off);off+=block.length;}return bytes;
}
export function sky(r:Recipe){
  if(r.scenario)return scenarioSky(r);
  if(r.v===2)return valleySky(r);
  const [,,,top,edge]=styles[r.theme],tex=new Uint8Array(4*256);
  for(let i=0;i<256;i++)tex.set([...blend(rgb(edge),rgb(top),Math.min(1,i/220)),255],i*4);
  const t=new T.DataTexture(tex,1,256);t.colorSpace=T.SRGBColorSpace;t.magFilter=T.LinearFilter;t.needsUpdate=true;return t;
}
// Batch static scenery by finish. Hundreds of tufts share a draw call.
export function scenery(recipe:Recipe){
  const r=opening(recipe);
  if(r.scenario)return scenarioScenery(r,recipe.v===3&&recipe.scenario==='post');
  if(r.v===2)return valleyScenery(r,recipe.v===3&&recipe.scenario==='outpost');
  const rnd=random(r.seed+330),group=new T.Group(),buckets=new Map<string,T.BufferGeometry[]>();
  const [,,land,dark,gold,accent,light]=palettes[r.theme], [grass,,rock]=styles[r.theme];
  const add=(g:T.BufferGeometry,c:string,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    g.scale(w,h,d);g.rotateY(rnd()*6.28);g.translate(x,y,z);
    const list=buckets.get(c)??[];list.push(g.index?g.toNonIndexed():g);buckets.set(c,list);
  };
  for(let i=0;i<42;i++){
    const a=i*2.4,d=32+rnd()*14,x=Math.sin(a)*d,z=Math.cos(a)*d,h=8+rnd()*15;
    const ridge=new T.ConeGeometry(1,1,7,3);
    const p=ridge.attributes['position'];
    for(let j=0;j<p.count;j++)p.setX(j,p.getX(j)+.25*p.getY(j));
    add(ridge,i%2?rock:dark,x,h*.38-2,z,9,h,12);
    if(r.theme!=='desert')add(new T.ConeGeometry(1,1,7),'#e5ebef',x+h*.055,h*.77-2,z,2.8,h*.27,3);
  }
  for(let i=0;i<160;i++){
    const a=rnd()*6.28,d=14+rnd()*5,k=.3+rnd()*1.5;
    add(new T.DodecahedronGeometry(1),i%3?rock:dark,d*Math.sin(a),-.12,d*Math.cos(a),k,k*.7,k);
  }
  for(let i=0;i<980;i++){
    const x=rnd()*34-17,z=rnd()*34-17;
    if(Math.min(Math.abs(x),Math.abs(z),Math.abs(Math.hypot(x,z)-9))<1.35)continue;
    const h=.07+rnd()*.2,flower=i%6===0;
    for(let j=-1;j<=1;j++){
      const blade=new T.ConeGeometry(1,1,3);blade.scale(.047,h,.045);blade.rotateZ(-j*.5);
      add(blade,j===1?land:i%2?grass:dark,x+j*.055,h*.39,z,1,1,1);
    }
    if(flower)add(new T.IcosahedronGeometry(1),[gold,accent,light][Math.floor(rnd()*3)],x,h*.95,z,.085,.06,.085);
    if(i%5===0)add(new T.DodecahedronGeometry(1),rock,x+.3,.008,z,.12,.055,.17);
  }
  for(const [color,items] of buckets){
    const merged=mergeGeometries(items);merged.computeVertexNormals();
    const mesh=new T.Mesh(merged,new T.MeshStandardMaterial({color,flatShading:true}));
    mesh.name='Landscape '+color.slice(1);mesh.receiveShadow=true;mesh.castShadow=true;group.add(mesh);
    items.forEach(g=>g.dispose());
  }
  group.name='Landscape';return group;
}
export function backdrop(r:Recipe){
  if(r.scenario)return scenarioBackdrop(r);
  if(r.v===2)return horizon(r);
  const rnd=random(r.seed),[,,,top,edge]=styles[r.theme],[,,land,dark]=palettes[r.theme];
  const layers=[top,dark,land,dark].map((color,k)=>{
    const p=Array.from({length:26},(_,i)=>[i*40-20,130+k*70+rnd()*(k<2?110:45)]);
    return `<g opacity="${.45+k*.16}" fill="${color}"><path d="M-20 540 L${p.map(v=>v.join(' ')).join(' L')} V540Z"/>`+
     (k>1?p.map(([x,y])=>`<path d="M${x} ${y-28-rnd()*65} L${x-25} ${y+24} h50Z"/>`).join(''):'')+'</g>';
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><defs><linearGradient id="a" x2="0%" y2="100%"><stop stop-color="${top}"/><stop offset=".66" stop-color="${edge}"/></linearGradient></defs><rect fill="url(#a)" width="960" height="540"/><circle cx="728" cy="125" r="57" fill="#ffedbd"/>${layers.join('')}<path fill="${land}" d="M0 486h960v54H0z"/><path fill="${dark}" d="M0 503h960v37H0z"/></svg>`;
}
