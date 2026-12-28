// Pure data shared by folder scanning, the local inspector and Copper Perform.
// Node names are exact GLB names. A dot denotes the sole scene root.
export const maxPacket=160*1024*1024;
export type MotionTrack={node:string;path:'translation'|'rotation'|'scale';values:number[];step?:boolean;times?:number[]};
export type MotionEvent={name:string;time:number;label?:string;cue?:string;offset?:number;rate?:number;stop?:boolean};
export type Take={name:string;times:number[];tracks:MotionTrack[];events:MotionEvent[];godotLocal?:boolean};
export type ImportRun={hz:number;optimizer:boolean;prune:boolean;samples:number;
  jointMM:number;propMM:number;angle:number;misses:number};
export type RuntimePath={meanUS:number;p95US:number;failed:number;peakMM:number;cueDifferences:number;visibilityDifferences:number;
  interruptedFailures:number};
export type RuntimeCheck={
  revision:string;importHz:number;optimizer:boolean;prune:boolean;hz:number;trials:number;frames:number;cases:number;
  toleranceMM:number;interruptions:number;current:RuntimePath;glb:RuntimePath;hybrid?:RuntimePath;decision:'retain'|'review-glb'|'review-hybrid';
  draws?:{poses:number;current:number;glb:number};
};
export type ImportChecks={engine:string;sha256:string;runs:ImportRun[];runtime?:RuntimeCheck};
export type Capture={format:'copper-motion-1';source:string;revision:string;coverage:'rig'|'body'|'tracks';
  actions:Take[];checks?:ImportChecks;rig?:string;mount?:{translation:number[];rotation:number[];scale:number[]};
  view?:{target:number[];eye:number[];fov:number}};

// Godot 4 text resources store transform keys as [time, transition, ...value].
// A partial clip could silently omit constraints or sound, so decline mixed
// tracks, nonlinear easing, blends and targets outside the local tree.
export function resourceTake(block:string,name:string):Take|undefined{
  if(block.length>512*1024||/^loop_mode\s*=\s*[1-9]/m.test(block))return;
  const parts=block.split(/^tracks\/(\d+)\/type\s*=\s*"/m);
  if(parts.length<3||parts.length>257||!name||name==='RESET')return;
  const tracks:MotionTrack[]=[];
  let duration=Number(block.match(/^length\s*=\s*([\d.eE+-]+)/m)?.[1]??1);
  if(!Number.isFinite(duration)||duration<=0||duration>600)return;
  for(let i=1;i<parts.length;i+=2){
    const n=parts[i],row=parts[i+1];
    const prop=row.split('"',1)[0];
    const path=prop==='position_3d'?'translation':prop==='rotation_3d'?'rotation':prop==='scale_3d'?'scale':undefined;
    const get=(key:string)=>row.split('\n').find(line=>line.startsWith('tracks/'+n+'/'+key+' '))?.split('=')[1]?.trim();
    const target=get('path')?.match(/^NodePath\("([^"]+)"\)$/)?.[1];
    // A leaf name alone cannot identify a node in a different scene branch.
    const node=target?.replace(/^\.\//,'');
    const packed=get('keys')?.match(/^PackedFloat32Array\(([\d+., eE-]+)\)$/)?.[1];
    const interp=get('interp')??'1';
    if(!path||!node||!packed||node.includes('..')||node.includes(':')||node.includes('/')||
       !['0','1'].includes(interp)||get('enabled')==='false'||get('imported')==='true')return;
    const a=packed.split(',').map(Number),stride=path==='rotation'?6:5;
    if(a.length%stride||a.length>stride*8192||!a.every(Number.isFinite))return;
    const values:number[]=[],times:number[]=[];
    for(let j=0;j<a.length;j+=stride){
      if(a[j]<0||a[j]>duration||a[j]<=(times.at(-1)??-1)||a[j+1]!==1)return;
      times.push(a[j]);values.push(...a.slice(j+2,j+stride));
    }
    tracks.push({node,path,times,values,step:interp==='0'});
  }
  return {name,times:[0,duration],events:[],tracks,godotLocal:true};
}
