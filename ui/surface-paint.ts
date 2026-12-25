import * as T from 'three';
import type {Surface} from './sculpture';

export type Mark={
  kind:'band'|'patch';color:string;u:number;v:number;
  width:number;height:number;softness:number;
};
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const rgb=(hex:string)=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));

// U wraps around the loft. V is physical axial distance, independent of how
// many control sections the artist placed near the ends.
export function coverage(mark:Mark,u:number,v:number){
  const du=Math.abs(u-mark.u);
  const dx=mark.kind==='band'?0:2*Math.min(du,1-du)/mark.width;
  const dy=2*(v-mark.v)/mark.height;
  const distance=Math.sqrt(dx*dx+dy*dy);
  const t=clamp(.5+(1-distance)/Math.max(.01,mark.softness));
  return t*t*(3-2*t);
}

// Periodic value noise. Long strokes follow the stack, shorter ones break
// up the edges of markings. No external resources or per-frame randomness.
function grain(seed:number){
  const field=Float32Array.from({length:65536},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296-.5;
  });
  return (u:number,v:number,w:number,h:number)=>{
    const x=u*w,y=v*h,i=Math.floor(x),j=Math.floor(y);
    const a=x-i,b=y-j,left=i&(w-1),right=(i+1)&(w-1);
    const top=(j&255)*256,bottom=((j+1)&255)*256;
    return (1-b)*((1-a)*field[top+left]+a*field[top+right])+
      b*((1-a)*field[bottom+left]+a*field[bottom+right]);
  };
}
// Bake tapered strokes in two layers. Each lock has a shared direction and
// several fine strands. Wrapping X keeps the back of the coat continuous.
export function fibers(size:number,seed:number){
  const field=new Float32Array(size*size);
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const flow=grain(seed);
  for(const layer of [0,1]){
    const length=size*(layer===0 ? .105 : .056);
    const count=Math.ceil(size*size/(length*2));
    for(let i=0;i<count;i++){
      const x=random()*size,y=random()*(size+length)-length;
      const tilt=.65*flow(x/size,y/size,8,5)+.19*(random()-.5);
      const bend=(random()-.5)*.14;
      const tint=random()-.5;
      for(let j=0;j<6;j++){
        const start=x+(random()-.5)*7,top=Math.floor(y+random()*length*.24);
        const h=Math.max(3,Math.round(length*(.45+.55*random())));
        const wind=tilt+(random()-.5)*.17;
        const value=(random()-.5)*1.25+tint*.52;
        for(let k=0;k<h;k++){
          const row=top+k;
          if(row<0||row>=size)continue;
          const t=k/h,u=start+k*(wind+bend*t),left=Math.floor(u),f=u-left;
          const weight=Math.min(1,t*5,(1-t)*1.7);
          const a=row*size+(left&(size-1)),b=row*size+((left+1)&(size-1));
          field[a]+=(value-field[a])*weight*(1-f);
          field[b]+=(value-field[b])*weight*f;
        }
      }
    }
  }
  return field;
}
function texture(data:Uint8ClampedArray,size:number,name:string,color:boolean){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d')!;
  const pixels=ctx.createImageData(size,size);
  pixels.data.set(data);ctx.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(canvas);
  map.name=name;map.wrapS=T.RepeatWrapping;map.anisotropy=4;
  if(color)map.colorSpace=T.SRGBColorSpace;
  return map;
}
export function painted(s:Surface){
  const fur=s.finish==='fur';
  const layers=(s.marks??[]).map(mark=>({mark,color:rgb(mark.color),edge:Math.min(1,mark.width*9,mark.height*5)}));
  if(!fur&&!layers.length)return null;
  const radius=Math.max(...s.sections.map(p=>Math.max(p[3],p[4])));
  const size=radius>.2?512:radius>.105||layers.some(l=>l.edge<.35)?256:128;
  const seed=Array.from(s.name).reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0)|0,19433);
  const strands=fur?fibers(size,seed):null;
  const color=new Uint8ClampedArray(size*size*4).fill(255);
  const height=new Float32Array(size*size);
  const noise=grain(19433),base=rgb(s.color);
  for(let y=0;y<size;y++){
    const v=1-(y+.5)/size;
    for(let x=0;x<size;x++){
      const u=(x+.5)/size,index=y*size+x;
      let grainU=0,grainV=0,gain=1;
      if(strands){
        const flow=u+.025*noise(u,v,8,4);
        const locks=noise(flow,v,64,12),strand=strands[index];
        const mottling=noise(flow,v,16,6);
        height[index]=.19*strand+.05*locks;
        grainU+=.013*strand+.006*locks;
        grainV+=.054*strand+.032*locks;
        gain+=.45*strand+.14*locks+.14*mottling;
      }
      let r=base[0],g=base[1],b=base[2];
      for(const layer of layers){
        const a=coverage(layer.mark,u+grainU*layer.edge,v+grainV*layer.edge);
        r+=a*(layer.color[0]-r);g+=a*(layer.color[1]-g);b+=a*(layer.color[2]-b);
      }
      color[4*index]=r*gain;color[4*index+1]=g*gain;color[4*index+2]=b*gain;
    }
  }
  const map=texture(color,size,s.name+' paint',true);
  let normalMap=null;
  if(fur){
    const normal=new Uint8ClampedArray(color.length).fill(255);
    for(let i=0;i<height.length;i++){
      const x=i%size;
      const dx=height[i+(x===0?size-1:-1)]-height[i+(x===size-1?1-size:1)];
      const dy=height[i+size<height.length?i+size:i]-height[i>=size?i-size:i];
      const scale=127/Math.hypot(dx,dy,1);
      normal[4*i]=128+dx*scale;normal[4*i+1]=128+dy*scale;normal[4*i+2]=128+scale;
    }
    normalMap=texture(normal,size,s.name+' fibers',false);
  }
  return new T.MeshStandardMaterial({map,normalMap,roughness:Math.max(fur ? .82 : .16,s.rough),metalness:s.metal});
}
