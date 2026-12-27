import {gunzipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {layout,originalThemes,type Recipe,type Role} from './foundation';
import {grade} from './scenario-palette';
import rally_pilot from './games/curated/rally-pilot.gz';
import rally_objective from './games/curated/rally-objective.gz';
import rally_landmark from './games/curated/rally-landmark.gz';
import rally_landscape from './games/curated/rally-landscape.gz';
import rally_scenery from './games/curated/rally-scenery.gz';
import rally_ground from './games/curated/rally-ground.gz';
import lotus_pilot from './games/curated/lotus-pilot.gz';
import lotus_objective from './games/curated/lotus-objective.gz';
import lotus_landmark from './games/curated/lotus-landmark.gz';
import lotus_landscape from './games/curated/lotus-landscape.gz';
import lotus_scenery from './games/curated/lotus-scenery.gz';
import lotus_ground from './games/curated/lotus-ground.gz';
import umbra_pilot from './games/curated/umbra-pilot.gz';
import umbra_objective from './games/curated/umbra-objective.gz';
import umbra_landmark from './games/curated/umbra-landmark.gz';
import umbra_landscape from './games/curated/umbra-landscape.gz';
import umbra_scenery from './games/curated/umbra-scenery.gz';
import umbra_ground from './games/curated/umbra-ground.gz';

const packs={
  rally:{pilot:rally_pilot,objective:rally_objective,landmark:rally_landmark,landscape:rally_landscape,scenery:rally_scenery,ground:rally_ground},
  lotus:{pilot:lotus_pilot,objective:lotus_objective,landmark:lotus_landmark,landscape:lotus_landscape,scenery:lotus_scenery,ground:lotus_ground},
  umbra:{pilot:umbra_pilot,objective:umbra_objective,landmark:umbra_landmark,landscape:umbra_landscape,scenery:umbra_scenery,ground:umbra_ground}
};
type Pack=keyof typeof packs;

// Only the built-in GLBs pass through here. Keep every mesh, image and
// accessor byte intact. A fork can tint its own copy of the material table.
export function curatedFile(r:Recipe,key:Pack,role:Role|'landscape'|'scenery'){
  const bytes=gunzipSync(packs[key][role]);
  if(r.theme===originalThemes[key])return bytes;
  const size=new DataView(bytes.buffer,bytes.byteOffset).getUint32(12,true);
  const scene=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+size)));
  const gain={forest:[.72,1,.8],dusk:[.93,.65,1],desert:[1,.79,.59],snow:[.7,.88,1]}[r.theme];
  for(const material of scene.materials){
    const surface=material.pbrMetallicRoughness??={};
    const color=surface.baseColorFactor??[1,1,1,1];
    surface.baseColorFactor=[...gain.map((value,i)=>value*color[i]),color[3]];
  }
  const json=new TextEncoder().encode(JSON.stringify(scene)),padded=Math.ceil(json.length/4)*4;
  const output=new Uint8Array(bytes.length-size+padded),header=new DataView(output.buffer);
  output.set(bytes.subarray(0,20));
  header.setUint32(8,output.length,true);header.setUint32(12,padded,true);
  output.set(json,20);output.fill(32,20+json.length,20+padded);
  output.set(bytes.subarray(20+size),20+padded);
  return output;
}

// Render the roads and target markers from the actual pad coordinates so
// changing the seed or count in a fork cannot leave misleading baked trails.
export function curatedTerrain(r:Recipe,key:Pack){
  const base=gunzipSync(packs[key].ground),tint=grade(r),{pads}=layout(r);
  const size=r.pixel?256:768,data=new Uint8Array(size*size*4);
  const tile=(v:number)=>{
    const i=Math.floor(v*384*(key==='umbra'?4:2)/size)%768;
    return i<384?i:767-i;
  };
  const paths=pads.map(([x,z])=>[x,z,x*x+z*z]);
  let red=0,green=0,blue=0;
  function mix(color:number,f:number){
    red+=((color>>16)-red)*f;green+=((color>>8&255)-green)*f;blue+=((color&255)-blue)*f;
  }
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const idx=3*(tile(row)*384+tile(col)),x=((col+.5)/size-.5)*76,z=((row+.5)/size-.5)*76;
    red=base[idx];green=base[idx+1];blue=base[idx+2];
    if(key==='lotus')mix(0x032746,.68);
    if(key==='umbra'){
      mix(0x05132c,.28);
      if(z<=4&&z>=-9&&Math.abs(Math.abs(x)-1.64)<.067)mix(0x00ecff,.95);
    }
    for(const [px,pz,length] of paths){
      const dist=(x-px)**2+(z-pz)**2;
      if(key==='umbra'){
        if(dist<10)mix(0x00b7e5,Math.min(.55,1-dist/10));
        if(Math.abs(dist-2.69)<.24)mix(0x8dfbff,1);
        continue;
      }
      const t=Math.min(1,Math.max(0,(x*px+z*pz)/length));
      const width=key==='rally'&&px===0&&z<7&&z>pz?Math.abs(x):Math.hypot(x-t*px,z-t*pz);
      if(key==='rally'){
        if(width<2.65)mix(width>2.35?0x582214:width>1.7?0xffad57:0xffce7d,.74);
        if(dist<5.76)mix(0x7b2a1c,.6);
      }else if(width<.65)mix(0x85eee9,width<.16&&t*17%1<.32?.68:.15);
    }
    const pixel=tint(Math.round(red)<<16|Math.round(green)<<8|Math.round(blue)),offset=(row*size+col)*4;
    data[offset]=pixel>>16;data[offset+1]=pixel>>8;data[offset+2]=pixel;data[offset+3]=255;
  }
  return {size,data};
}
