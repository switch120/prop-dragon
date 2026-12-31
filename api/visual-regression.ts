import sharp from 'sharp';
import {matchedBaseColorViews,type Focus} from './thumbnail-image';

export type VisualView={name:string;outline:number;changed:number;mae:number;pixels:number};
export type VisualReport={status:'pass'|'hold'|'unavailable';reason:string;views:VisualView[]};
type Frame=Awaited<ReturnType<typeof matchedBaseColorViews>>[number];

// Conservative review thresholds, not a measure of perceptual quality. Outline
// and color have different denominators so missing geometry never dilutes a
// texture defect. Compare local RGB means to de-emphasize single-pixel jitter.
export const visualLimits={outline:5,changed:8,mae:12,strongDelta:28} as const;
const round=(n:number)=>Math.round(n*100)/100;
function compare({original:a,candidate:b,size,name}:Frame,proof:boolean){
  const heat=proof?Buffer.alloc(a.length):undefined;
  let union=0,boundary=0,changed=0,error=0;
  for(let i=0;i<a.length;i+=4){
    if(!a[i+3]&&!b[i+3])continue;
    union++;
    if(heat)heat[i+3]=255;
    if(!a[i+3]||!b[i+3]){
      boundary++;
      if(heat){heat[i]=54;heat[i+1]=222;heat[i+2]=255;}
      continue;
    }
    const x=i/4%size,y=Math.floor(i/4/size);
    let r=0,g=0,blue=0,n=0;
    for(let v=Math.max(0,y-1);v<=Math.min(size-1,y+1);v++)
      for(let u=Math.max(0,x-1);u<=Math.min(size-1,x+1);u++){
        const j=4*(v*size+u);
        if(!a[j+3]||!b[j+3])continue;
        r+=a[j]-b[j];g+=a[j+1]-b[j+1];blue+=a[j+2]-b[j+2];
        n++;
      }
    const delta=(Math.abs(r)+Math.abs(g)+Math.abs(blue))/(3*n);
    error+=delta;
    if(delta>=visualLimits.strongDelta)changed++;
    if(heat){
      heat[i]=Math.min(255,38+delta*8);
      heat[i+1]=Math.min(205,52+delta*2);
      heat[i+2]=55;
    }
  }
  // A nearly edge-on plane can project to a line. Skip only views with
  // negligible *combined* coverage. A vanished candidate still scores 100%.
  if(union<256)return;
  const overlap=union-boundary;
  const view:VisualView={name,pixels:union,outline:round(100*boundary/union),
    changed:overlap?round(100*changed/overlap):0,mae:overlap?round(error/overlap):0};
  return {view,heat};
}

export type DetailReport={
  status:'pass'|'hold'|'unavailable';reason:string;
  focus?:Focus;changed?:number;
};
export type DetailProof=(a:Buffer,b:Buffer,size:number)=>void;

// Use a sliding window so a mark crossing a tile boundary isn't lost. Only
// overlapping surfaces contribute here. Outline changes have a separate gate.
function strongest(frame:Frame,edge:number,centerOnly=false){
  const {size,original:a,candidate:b}=frame;
  const stride=size+1,sums=new Uint32Array(stride*stride);
  let count=0,x=0,y=0;
  for(let row=1;row<=size;row++)for(let col=1;col<=size;col++){
    const p=4*((row-1)*size+col-1),i=row*stride+col;
    const delta=Math.abs(a[p]-b[p])+Math.abs(a[p+1]-b[p+1])+Math.abs(a[p+2]-b[p+2]);
    sums[i]=sums[i-1]+sums[i-stride]-sums[i-stride-1]+(a[p+3]&&b[p+3]&&delta>=3*55?1:0);
    if(row<edge||col<edge)continue;
    if(centerOnly&&(col!==(size+edge)/2||row!==(size+edge)/2))continue;
    const n=sums[i]-sums[i-edge]-sums[i-edge*stride]+sums[i-edge*stride-edge];
    if(n>count){count=n;x=col-edge/2;y=row-edge/2;}
  }
  return {count,focus:{view:frame.name,x,y}};
}

export async function inspectAppearance(original:Buffer,candidate:Buffer,proof?:DetailProof){
  const detail:DetailReport={status:'unavailable',reason:'Close-up comparison incomplete.'};
  const {report:visual,focus}=await assess(original,candidate,false,true);
  if(visual.status==='unavailable')return {visual,detail};
  if(!focus||focus.count<6){
    detail.status='pass';detail.reason='No concentrated high-contrast change in sampled views.';
    return {visual,detail};
  }
  try{
    const [frame]=await matchedBaseColorViews(original,candidate,focus.focus);
    const {count}=strongest(frame,64,true);
    detail.focus=focus.focus;
    detail.changed=round(count*100/(64*64));
    detail.status=detail.changed>=4?'hold':'pass';
    detail.reason=detail.status==='hold'?'Local detail changed in the 4× '+frame.name+' close-up. Inspect the mark or surface.':
      'The 4× close-up stayed below the local change limit.';
    proof?.(frame.original,frame.candidate,frame.size);
  }catch{
    // Preserve other findings if the close-up exceeds the raster budget.
  }
  return {visual,detail};
}

async function assess(original:Buffer,candidate:Buffer,proof:boolean,locate=false){
  let focus:ReturnType<typeof strongest>|undefined;
  const report:VisualReport={status:'unavailable',reason:'Cannot verify enough matched base-color views. Inspect the candidate manually.',views:[]};
  const frames:{frame:Frame;heat:Buffer}[]=[];
  try{
    const captured=await matchedBaseColorViews(original,candidate);
    for(const frame of captured){
      const result=compare(frame,proof);
      if(!result)continue;
      if(locate){
        const region=strongest(frame,16);
        if(!focus||region.count>focus.count)focus=region;
      }
      report.views.push(result.view);
      if(result.heat)frames.push({frame,heat:result.heat});
    }
  }catch{
    report.views=[];
    return {report,frames:[]};
  }
  const outline=report.views.some(v=>v.outline>=visualLimits.outline);
  const color=report.views.some(v=>v.changed>=visualLimits.changed||v.mae>=visualLimits.mae);
  if(outline||color){
    report.status='hold';
    report.reason=outline&&color?'Silhouette and base color changed. Check the mesh, UV mapping and textures.':
      outline?'Silhouette changed. Inspect the geometry and texture transparency.':
      'Base color changed. Inspect the UV mapping and texture alignment.';
  }else if(report.views.length>=2){
    report.status='pass';
    report.reason='No large silhouette or base-color change detected in the sampled static views.';
  }
  return {report,frames,focus};
}

export async function visualRegression(original:Buffer,candidate:Buffer):Promise<VisualReport>{
  return (await assess(original,candidate,false)).report;
}

// Optional local proof for reviewers. Never include pixels in the MCP report.
export async function visualProof(original:Buffer,candidate:Buffer):Promise<{report:VisualReport;png?:Buffer}>{
  const {report,frames}=await assess(original,candidate,true);
  if(!frames.length)return {report};
  const cell=frames[0].frame.size,pad=16,w=3*cell+4*pad,h=74+(cell+42)*frames.length;
  const layers:sharp.OverlayOptions[]=[];
  // All text comes from static labels, internal view names and numeric metrics.
  const labels=['Original','Candidate','Difference'].map((s,i)=>
    '<text x="'+(pad+i*(cell+pad))+'" y="32" font-size="20">'+s+'</text>');
  labels.push('<text x="16" y="57" fill="#adbfc8">Unlit base color · Cyan shows silhouette changes. Amber shows color error.</text>');
  frames.forEach(({frame,heat},i)=>{
    const v=report.views[i],y=74+i*(cell+42);
    labels.push('<text x="16" y="'+(y+16)+'">'+v.name+'   ·   '+v.outline+'% silhouette   ·   '+v.changed+'% strong color change   ·   RGB error '+v.mae+'</text>');
    [frame.original,frame.candidate,heat].forEach((input,j)=>layers.push({input,
      raw:{width:cell,height:cell,channels:4},top:y+23,left:pad+j*(cell+pad)}));
  });
  layers.push({input:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><g font-family="sans-serif" font-size="15" fill="#f6ede1">'+labels.join('')+'</g></svg>')});
  const png=await sharp({create:{width:w,height:h,channels:3,background:'#142024'}}).composite(layers).png().toBuffer();
  return {report,png};
}
