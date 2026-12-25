import type {Point, Track} from './performance-motion';

export type Body = 'Biped' | 'Quadruped' | 'Custom';
export type Joint = Point & {name:string; parent:number};
type Skeleton = [string,number,number,number][];
const shapes:Record<Body,Skeleton>={
  Biped:[
    ['Hip',.5,.54,-1],['Chest',.5,.3,0],['Neck',.5,.2,1],['Head',.5,.08,2],
    ['Left shoulder',.32,.25,1],['Left elbow',.22,.42,4],['Left wrist',.08,.53,5],
    ['Right shoulder',.68,.25,1],['Right elbow',.78,.42,7],['Right wrist',.92,.53,8],
    ['Left knee',.36,.72,0],['Left ankle',.32,.92,10],
    ['Right knee',.64,.72,0],['Right ankle',.68,.92,12]
  ],
  Quadruped:[
    ['Hip',.71,.45,-1],['Spine',.5,.43,0],['Chest',.29,.42,1],['Neck',.22,.22,2],['Head',.08,.29,3],
    ['Tail base',.83,.36,0],['Tail tip',.92,.14,5],
    ['Far elbow',.38,.63,2],['Far paw',.42,.87,7],['Near elbow',.25,.7,2],['Near paw',.16,.92,9],
    ['Far knee',.57,.63,0],['Far heel',.61,.78,11],['Far foot',.56,.88,12],
    ['Near knee',.68,.64,0],['Near heel',.79,.78,14],['Near foot',.74,.92,15]
  ],
  Custom:[['Root',.5,.5,-1]]
};
export const bodies=Object.keys(shapes) as Body[];
export const skeleton=(type:Body):Joint[]=>shapes[type].map(([name,x,y,parent])=>({name,x,y,parent}));
const unit=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;
const point=(p:Point)=>p&&unit(p.x)&&unit(p.y);
export const validJoints=(j:unknown):j is Joint[]=>Array.isArray(j)&&j.length>0&&j.length<=128&&
  j.every((p,i)=>point(p)&&typeof p.name==='string'&&p.name.length<=64&&Number.isInteger(p.parent)&&
    (i===0?p.parent===-1:p.parent>=0&&p.parent<i));

// Estimate the non-background area of a sketch and nudge suggested joints onto nearby strokes.
// A photograph with variation along the edges gets a plain template instead.
export function fitDrawing(type:Body, pixels:Uint8ClampedArray,w:number,h:number):Joint[]|null {
  if(w<12||h<12||pixels.length!==w*h*4)return null;
  const luma=(i:number)=>{
    const a=pixels[i*4+3]/255;
    return 255*(1-a)+a*(pixels[i*4]+2*pixels[i*4+1]+pixels[i*4+2])/4;
  };
  const edge:number[]=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(!x||!y||x===w-1||y===h-1)edge.push(luma(y*w+x));
  edge.sort((a,b)=>a-b);
  const q=(n:number)=>edge[Math.floor(n*edge.length)];
  if(q(.9)-q(.1)>40)return null;
  const bg=q(.5), ink:Point[]=[];
  let left=w,top=h,right=0,bottom=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(Math.abs(luma(y*w+x)-bg)<50)continue;
    left=Math.min(x,left);top=Math.min(y,top);right=Math.max(x,right);bottom=Math.max(y,bottom);
    ink.push({x,y});
  }
  if(right-left<5 || bottom-top<5 || ink.length<16 || ink.length>w*h*.6)return null;
  const joints=skeleton(type);
  return joints.map(j=>{
    const x=left+(right-left)*(j.x-.08)/.84,y=top+(bottom-top)*(j.y-.08)/.84;
    let nearest={x,y},best=(Math.min(right-left,bottom-top)*.12)**2;
    for(const p of ink){
      const dist=(x-p.x)**2+(y-p.y)**2;
      if(dist<best){nearest=p;best=dist;}
    }
    return {...j,x:(nearest.x+.5)/w,y:(nearest.y+.5)/h};
  });
}

export function removeBranch(joints:Joint[],index:number){
  if(index<=0)return joints;
  const kept:Joint[]=[],map=new Map<number,number>();
  joints.forEach((j,i)=>{
    if(i===index||(i!==0&&!map.has(j.parent)))return;
    map.set(i,kept.length);
    kept.push({...j,parent:map.get(j.parent)??-1});
  });
  return kept;
}

export const motions=[
  {title:'Wave',notes:'Choose a forearm or wrist. Use negative gain to mirror the wave.',bone:'Forearm',seconds:1.6,angles:[0,45,15,50,15,45,0]},
  {title:'Nod',notes:'Choose the head or neck and check the local X axis.',bone:'Head',seconds:1,angles:[0,18,4,15,0]},
  {title:'Tail swish',notes:'Choose the base of a tail or a flexible stem. Keep the base still.',bone:'Tail',seconds:2,angles:[0,24,36,24,0,-24,-36,-24,0]}
];
export function motionTrack(m:typeof motions[number]):Track {
  return {index:-1,bone:m.bone,axis:m.bone==='Head'?'x':'z',gain:1,
    poses:m.angles.map((a,i)=>{
      const angle=a*Math.PI/180;
      return {time:i/(m.angles.length-1)*m.seconds,pivot:{x:.5,y:.5},
        tip:{x:.5+.36*Math.cos(angle),y:.5-.36*Math.sin(angle)}};
    })};
}
export function readTracks(value:unknown,duration:number):Track[] {
  if(!Number.isFinite(duration)||duration<=0||duration>86400||!Array.isArray(value)||value.length>1024)return [];
  let budget=100000;
  return value.filter((t:Track)=>t&&typeof t.bone==='string'&&t.bone.length<=512&&
    ['x','y','z'].includes(t.axis)&&Number.isFinite(t.gain)&&Math.abs(t.gain)<=2&&
    Array.isArray(t.poses)&&t.poses.length>0&&(budget-=t.poses.length)>=0&&
    t.poses.every((p,i)=>p&&Number.isFinite(p.time)&&p.time>=0&&p.time<=duration&&
      (!i||p.time>t.poses[i-1].time)&&point(p.pivot)&&point(p.tip)));
}
// Never assume that a numerical bone index carries over to a different rig.
export function matchBones(tracks:Track[],bones:string[]){
  const matched:Track[]=[],unbound:Track[]=[];
  const used=new Set<number>();
  for(const t of tracks){
    const index=bones.indexOf(t.bone);
    if(!t.bone||index<0||bones.lastIndexOf(t.bone)!==index||used.has(index)){
      unbound.push(t);continue;
    }
    used.add(index);
    matched.push({...t,index});
  }
  return {matched,unbound};
}

export function motionPose(template:unknown,angle:number){
  const tail=template==='Tail swish';
  const list=skeleton(tail?'Quadruped':'Biped');
  const end=tail?6:template==='Nod'?3:9;
  const tip=list[end],pivot=list[tip.parent],theta=angle*Math.PI/180;
  if(end===9){pivot.x=.77;pivot.y=.26;tip.x=.89;tip.y=.12;}
  const x=tip.x-pivot.x,y=tip.y-pivot.y;
  tip.x=pivot.x+x*Math.cos(theta)+y*Math.sin(theta);
  tip.y=pivot.y+y*Math.cos(theta)-x*Math.sin(theta);
  return list;
}
