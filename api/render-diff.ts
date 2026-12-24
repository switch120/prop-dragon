import sharp from 'sharp';
import {join} from 'node:path';

export async function difference(original:string,folder:string,view:'front'|'side'){
  const [a,b]=await Promise.all([original,folder].map(dir=>sharp(join(dir,view+'.png'),{limitInputPixels:1024*1024})
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true})));
  const {width,height}=a.info;
  if(b.info.width!==width||b.info.height!==height)throw Error('Mismatched renders');
  const heat=Buffer.alloc(a.data.length);
  let union=0,edges=0,total=0;
  for(let i=0;i<heat.length;i+=4){
    const x=a.data[i+3],y=b.data[i+3];
    if(Math.max(x,y)<128)continue;
    union++;
    const boundary=Math.min(x,y)<128;
    if(boundary)edges++;
    let delta=0;
    for(let c=0;c<3;c++)delta+=Math.abs(x*a.data[i+c]-y*b.data[i+c])/(3*255);
    total+=delta;
    // Cyan marks changed silhouettes. Amber shows amplified shading deltas.
    heat[i]=boundary?56:Math.min(255,33+delta*9);
    heat[i+1]=boundary?224:Math.min(238,38+delta*4);
    heat[i+2]=boundary?255:44;
    heat[i+3]=255;
  }
  if(!union)throw Error('No foreground');
  await sharp(heat,{raw:{width,height,channels:4}}).png().toFile(join(folder,view+'-diff.png'));
  return {outline:100*edges/union,mae:total/union};
}
export type Differences=Record<'front'|'side',Awaited<ReturnType<typeof difference>>>;
