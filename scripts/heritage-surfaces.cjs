'use strict';
// Prop Dragon materials. Coordinates wrap on both axes so cylindrical parts
// join at the seam. All three surfaces start from a blank sRGB buffer.
const size=256,tau=Math.PI*2;
function noise(columns,rows,seed){
  const grid=Array.from({length:columns*rows},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/2147483648-1;
  });
  const sample=(x,y)=>grid[(y%rows)*columns+x%columns];
  const smooth=t=>t*t*(3-2*t);
  return (u,v)=>{
    const x=u*columns,y=v*rows,i=Math.floor(x),j=Math.floor(y);
    const a=smooth(x-i),b=smooth(y-j);
    const row=k=>sample(i,k)*(1-a)+sample(i+1,k)*a;
    return row(j)*(1-b)+row(j+1)*b;
  };
}
const cloud=noise(5,5,73),patch=noise(13,11,91),tooth=noise(47,47,45),sand=noise(256,256,82);
const board=noise(3,6,235),grain=noise(7,86,481),fiber=noise(23,177,213);
function fir(u,v){
  const radius=Math.hypot(1.3*Math.sin(Math.PI*(u-.29)),2*Math.sin(Math.PI*(v-.62)));
  const knot=Math.exp(-radius*radius*14);
  const warp=v+.03*board(u,v)+.05*knot;
  const rings=Math.cos(tau*(11*warp+.13*grain(u,v)));
  const tone=21*board(u,v)+12*grain(u,v)+6*fiber(u,v)+4*sand(u,v)
    -28*Math.pow((1+rings)/2,5)-knot*(34+16*Math.cos(53*radius));
  return [189+tone,115+tone,65+tone*.78];
}
function plaster(u,v){
  const trowel=cloud(u,v)+.52*patch(u,v)+.24*tooth(u,v);
  const grit=sand(u,v),tone=12*trowel+6*grit-(grit<-.94?12:0);
  return [234+tone*.8,219+tone,187+tone];
}
function slab(u,v){
  const strata=cloud(u,v)+.5*patch(u,v)+.19*tooth(u,v);
  const seam=Math.abs(Math.sin(tau*(u+v+strata*.35)));
  const fleck=sand(u,v),tone=18*strata+9*tooth(u,v)+8*fleck+
    20*Math.max(0,1-seam*6)+(Math.abs(fleck)>.96?23*fleck:0);
  return [116+tone,136+tone,153+tone];
}
function surface(paint){
  const rgb=Buffer.alloc(size*size*3);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const color=paint(x/size,y/size);
    for(let i=0;i<3;i++)rgb[(y*size+x)*3+i]=Math.max(0,Math.min(255,Math.round(color[i])));
  }
  return rgb;
}
module.exports=()=>({fir:surface(fir),plaster:surface(plaster),slab:surface(slab)});
