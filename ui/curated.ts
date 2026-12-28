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
export function curatedTerrain(r:Recipe,key:Pack,firstAct=false){
  const base=gunzipSync(packs[key].ground),tint=grade(r),{pads}=layout(r);
  const size=r.pixel?256:768,data=new Uint8Array(size*size*4);
  const tile=(v:number)=>{
    const i=Math.floor(v*384*(key==='umbra'?4:2)/size)%768;
    return i<384?i:767-i;
  };
  // A signed distance of one ground texel spans the transition across an ink edge.
  const cover=(distance:number)=>Math.max(0,Math.min(1,.5+distance*size/76));
  const paths=pads.map(([x,z])=>[x,z,x*x+z*z]);
  let red=0,green=0,blue=0;
  function mix(color:number,f:number){
    red+=((color>>16)-red)*f;green+=((color>>8&255)-green)*f;blue+=((color&255)-blue)*f;
  }
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const idx=3*(tile(row)*384+tile(col)),x=((col+.5)/size-.5)*76,z=((row+.5)/size-.5)*76;
    red=base[idx];green=base[idx+1];blue=base[idx+2];
    if(key==='lotus'){
      mix(0x032746,.68);
      // Open water between the banks. Ink the trails over the reflection.
      if(firstAct)mix(0x042140,.64*Math.max(0,1-(x*x+(z-4)**2)/300));
    }
    if(key==='umbra'){
      mix(0x071027,.47);
      // Chamfered service tiles with captive fasteners and a recessed
      // runway. Keep saturated amber for the breaker's live strike plate.
      // Align the panel repeat to the mirrored base tile for PNG compression.
      const u=Math.abs((x+38)%3.8-1.9),v=Math.abs((z+38)%(19/6)-19/12);
      const panel=Math.min(1.9-u,19/12-v,(3.08-u-v)*.71);
      mix(0x071328,.87*cover(.07-panel));
      mix(0x8eacd0,.27*cover(.055-Math.abs(panel-.17)));
      if(u>1.42&&v>.91){
        const bolt=Math.sqrt((u-1.61)**2+(v-1.1)**2);
        mix(0x06152a,.94*cover(.15-bolt));
        mix(0x9caec3,.8*cover(.069-bolt));
      }
      if(u<.53&&v<.92){
        mix(0x0b1d32,.65*cover(.47-u));
        mix(0x7493ac,.6*cover(.42-u)*cover(.082-Math.abs(v%.37-.18)));
      }
      const rail=Math.abs(Math.abs(x)-1.64);
      if(z<=4&&z>=-9&&rail<.67){
        mix(0x0a182a,.86*cover(.39-rail));
        mix(0x7dacc5,.54*cover(.06-Math.abs(rail-.32)));
        mix(0x008ca8,.36*cover(.14-rail));
        mix(0x39d8f0,.89*cover((r.pixel ? .15 : .062)-rail));
      }
    }
    let lane=Infinity,pad=Infinity;
    for(const [px,pz,length] of paths){
      const dist=(x-px)**2+(z-pz)**2;
      if(key==='umbra'){
        if(dist<10)mix(0x00b7e5,Math.min(.55,1-dist/10));
        if(dist<4)mix(0x8dfbff,cover((r.pixel ? .16 : .09)-Math.abs(Math.sqrt(dist)-1.64)));
        continue;
      }
      const t=Math.min(1,Math.max(0,(x*px+z*pz)/length));
      if(key==='rally'&&!r.pixel){
        // Paint the union once. Spokes meet at an open junction, with no dark
        // end caps crossing the next lane. Keep the pixel-art routes intact.
        lane=Math.min(lane,(x-t*px)**2+(z-t*pz)**2);
        pad=Math.min(pad,dist);
        continue;
      }
      const width=key==='rally'&&px===0&&z<7&&z>pz?Math.abs(x):Math.hypot(x-t*px,z-t*pz);
      if(key==='rally'){
        if(width<2.65)mix(width>2.35?0x582214:width>1.7?0xffad57:0xffce7d,.74);
        if(dist<5.76)mix(0x7b2a1c,.6);
      }else if(width<.65)mix(0x85eee9,width<.16&&t*17%1<.32?.68:.15);
    }
    if(lane<7.4){
      const d=Math.sqrt(lane),hub=Math.sqrt(x*x+z*z),target=Math.sqrt(pad);
      // Burnished sand, a deep clay keyline and a sunlit curb. Mirror the
      // palette of the jump ramp. Fade the wheel ruts into the junction.
      const grain=base[idx+1]/255;
      const curb=cover(.12-Math.abs(d-2.14));
      const stripe=cover(.15-Math.abs(d-2.4));
      mix(0x642b25,.82*cover(2.65-d));
      mix(0xe58139,.89*cover(2.47-d));
      mix(0xffce82,(.78+grain*.22)*cover(1.94-d));
      mix(0xffedb0,.78*curb);
      const along=Math.sqrt(Math.max(0,hub*hub-lane));
      mix(0x933425,.83*stripe*cover(.53-Math.abs(along%2-1)));
      const fade=Math.min(1,Math.max(0,(hub-2.93)*.55));
      const rut=Math.abs(d-.78);
      mix(0xba5c28,(.19+.18*grain)*fade*cover(.17-rut));
      mix(0xffe3a4,.43*fade*cover(.09-Math.abs(d-1.03)));
      // Repeat the goal's turquoise inlay against warm copper, without
      // painting a second pickup icon below the actual moving scarab.
      if(target<2.5){
        mix(0x8c3e22,.77*cover(2.45-target));
        mix(0xffdf83,.93*cover(.13-Math.abs(target-2.21)));
        mix(0x177473,.85*cover(.13-Math.abs(target-1.88)));
        mix(0xe89644,.68*cover(1.6-target));
      }
    }
    const pixel=tint(Math.round(red)<<16|Math.round(green)<<8|Math.round(blue)),offset=(row*size+col)*4;
    data[offset]=pixel>>16;data[offset+1]=pixel>>8;data[offset+2]=pixel;data[offset+3]=255;
  }
  return {size,data};
}
