import {nightCue,type BonusSound} from './atlas-parts';
import type {Expansion} from './foundation';

export type StageSound=BonusSound|Expansion;
const shapes={
  airmail:[.93,180,710,.12,.7],rally:[.43,164,41,.46,.8],
  umbra:[.84,53,65,.51,.16],swarm:[.55,312,173,.22,.56],
  reactor:[.69,1820,416,.01,.89],harbor:[.98,169,149,.54,.09],
  post:[.62,1060,998,.56,.1],spirit:[.63,89,102,.28,.37],
  lotus:[.46,426,926,.16,.41],outpost:[.19,832,186,.4,.49],
  star:[.31,2700,910,.32,.71],clock:[.24,718,359,.44,.57]
} as const;
// Seeded effects keep previews, part downloads and Godot audio byte-identical.
export function stageCue(id:StageSound){
  if(!Object.hasOwn(shapes,id))return nightCue(id as BonusSound);
  const [duration,start,end,tone,noise]=shapes[id as keyof typeof shapes];
  const hz=22050,n=Math.round(duration*hz);
  const wav=new Uint8Array(44+n*2),v=new DataView(wav.buffer);
  function tag(offset:number,name:string){
    for(let i=0;i<name.length;i++)wav[offset+i]=name.charCodeAt(i);
  }
  tag(0,'RIFF');v.setUint32(4,36+n*2,true);tag(8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,hz,true);v.setUint32(28,hz*2,true);v.setUint16(32,2,true);
  v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n*2,true);
  let seed=4979,phase=0,low=0;
  const air=id==='airmail'||id==='reactor',smooth=air||id==='harbor'||id==='spirit'||id==='swarm'||id==='umbra';
  for(let i=0;i<n;i++){
    const t=i/hz,u=i/n;
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const rand=seed/2147483648-1;
    low+=(rand-low)*(air ? .24 : .13);
    const pulse=id==='spirit'||id==='swarm' ? .62+.36*Math.sin(t*(id==='spirit'?151:191)):1;
    const a=smooth?Math.sin(u*Math.PI)**.65:Math.exp(-(id==='post'?4:6)*u);
    const tick=id==='clock'||id==='outpost'?Math.exp(-24*Math.abs(u-.36)):0;
    const pitch=start+(end-start)*u;
    phase+=Math.PI*2*(pitch+(id==='lotus'?145*Math.sin(t*57):0))/hz;
    const body=tone*(Math.sin(phase)+.28*Math.sin(phase*(id==='post'?2.56:2)));
    const rustle=noise*(id==='star'||id==='reactor'?rand-low:low*2.6);
    const sample=(body+rustle)*a*pulse+tick*rand*.73;
    v.setInt16(44+i*2,Math.round(22500*Math.tanh(sample)*Math.min(1,i/21,(n-i)/65)),true);
  }
  return wav;
}
