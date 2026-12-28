import {maxPacket,type Capture,type ImportChecks,type MotionTrack,type Take,type RuntimeCheck} from '../api/motion-data';
import {readEmbedded} from './perform-export';


function check(value:unknown,message='Unsupported motion data. Check the format, keys and node names.'):asserts value{
  if(!value)throw Error(message);
}
const vector=(v:number[],n:number)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<1e7);
const label=(v:string)=>typeof v==='string'&&v.length>0&&v.length<=160&&!/[\x00-\x1f]/.test(v);
async function digest(data:ArrayBuffer){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function unpackMotion(source:ArrayBuffer,packet:ArrayBuffer){
  check(packet.byteLength>4&&packet.byteLength<=maxPacket);
  const size=new DataView(packet).getUint32(0,true);
  check(size<=32*1024*1024&&size+4<=packet.byteLength);
  const c:Capture=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(new Uint8Array(packet,4,size)));
  check(c?.format==='copper-motion-1'&&label(c.revision)&&['rig','body','tracks'].includes(c.coverage));
  check(c.source===await digest(source),'This capture belongs to a different model or revision. Open the matching GLB.');
  let rig=source;
  if(c.rig){
    check(!c.mount);
    rig=packet.slice(4+size);
    check(c.rig===await digest(rig),'The supplied rig is incomplete or changed.');
  }else check(size+4===packet.byteLength);
  if(c.view){
    const {target,eye,fov}=c.view;
    check(vector(target,3)&&vector(eye,3)&&Number.isFinite(fov)&&fov>=10&&fov<=120);
  }
  return {rig,capture:c};
}

// A local measurement is evidence only for the exact bytes that were
// tested. Never forward free text from an imported file to Copper chat.
export async function importChecks(bytes:ArrayBuffer,checks?:ImportChecks,revision?:string){
  if(!checks||!label(checks.engine)||!Array.isArray(checks.runs)||!checks.runs.length||checks.runs.length>16||
    checks.sha256!==await digest(bytes))return;
  const samples=checks.runs[0]?.samples;
  for(const r of checks.runs){
    if(!r||!Number.isInteger(r.hz)||r.hz<1||r.hz>1000||!Number.isInteger(r.samples)||r.samples<1||
       r.samples!==samples||typeof r.optimizer!=='boolean'||typeof r.prune!=='boolean'||
       !Number.isInteger(r.misses)||r.misses<0||![r.angle,r.jointMM,r.propMM].every(x=>Number.isFinite(x)&&x>=0))return;
  }
  const [best,...other]=[...checks.runs].sort((a,b)=>a.misses-b.misses||Math.max(a.jointMM,a.propMM)-Math.max(b.jointMM,b.propMM)||a.angle-b.angle);
  const runtime=runtimeEvidence(checks,revision);
  return {engine:checks.engine,best,other,runtime,summary:runtime&&runtimeSummary(runtime)};
}

// Labs owns the decision. Display only fixed categories and aggregate figures.
// No benchmark script, weights or game-specific thresholds run in the editor.
function runtimeEvidence(checks:ImportChecks,revision?:string){
  const r=checks.runtime;
  if(!r||!revision||r.revision!==revision||!checks.runs.some(x=>x.hz===r.importHz&&x.optimizer===r.optimizer&&x.prune===r.prune))return;
  const positive=(v:number)=>Number.isFinite(v)&&v>0&&v<=1e9;
  if(![r.trials,r.frames,r.cases,r.hz].every(x=>positive(x)&&Number.isInteger(x))||r.hz>1000||!positive(r.toleranceMM))return;
  if(!Number.isInteger(r.interruptions)||r.interruptions<0||r.interruptions>r.cases)return;
  if(r.draws!==undefined&&(!r.draws||!Number.isInteger(r.draws.poses)||![r.draws.poses,r.draws.current,r.draws.glb].every(positive)))return;
  const rows=[r.current,r.glb];
  if(r.hybrid!==undefined)rows.push(r.hybrid);
  for(const row of rows){
    if(!row||!positive(row.meanUS)||!positive(row.p95US)||!(row.peakMM===0||positive(row.peakMM))||
       ![row.failed,row.cueDifferences,row.visibilityDifferences].every(n=>Number.isInteger(n)&&n>=0&&n<=r.cases)||
       !Number.isInteger(row.interruptedFailures)||row.interruptedFailures<0||row.interruptedFailures>Math.min(row.failed,r.interruptions)||
       row.failed-row.interruptedFailures>r.cases-r.interruptions||
       row.failed<Math.max(row.cueDifferences,row.visibilityDifferences)||(!row.failed&&row.peakMM>r.toleranceMM))return;
  }
  if(r.current.failed||r.current.peakMM!==0)return;
  if(r.decision==='retain'||(r.decision==='review-glb'&&!r.glb.failed)||(r.decision==='review-hybrid'&&r.hybrid?.failed===0))return r;
  return;
}

function runtimeSummary(r:RuntimeCheck){
  const describe=(name:string,path:RuntimeCheck['glb'])=>name+' '+path.meanUS.toFixed(1)+' µs mean, '+path.p95US.toFixed(1)+' µs p95, '+path.failed+'/'+r.cases+' failed cases ('+path.interruptedFailures+' interrupted), '+path.peakMM.toFixed(1)+' mm peak.';
  return [
    'View CPU at '+r.hz+' Hz, '+r.trials+' paired runs. Check poses within '+r.toleranceMM+' mm, visibility and cues.',
    describe('Current',r.current),describe('GLB',r.glb),r.hybrid?describe('Hybrid',r.hybrid):'',
    r.draws?'Mean draws over '+r.draws.poses+' poses, current '+r.draws.current.toFixed(1)+', GLB '+r.draws.glb.toFixed(1)+'.':'',
    'Copper Labs recommends '+(r.decision==='retain'?'keeping the current implementation':r.decision==='review-glb'?'reviewing GLB playback':'reviewing the hybrid')+'. No device FPS measurement.'
  ].filter(Boolean).join(' ');
}

function validateTimes(t:number[]){
  check(Array.isArray(t)&&t.length>0&&t.length<=100000&&t.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=3600&&(!i||Math.fround(v)>Math.fround(t[i-1]))));
}
type Node={name?:string;matrix?:number[];children?:number[]};
export type Bound=MotionTrack&{target:number;times:number[]};
export type BoundTake=Omit<Take,'tracks'>&{tracks:Bound[]};
export type Bake={bytes:ArrayBuffer;takes:BoundTake[];inputKeys:number;outputKeys:number};
export function bakeMotion(rig:ArrayBuffer,actions:Take[],mount?:Capture['mount']):Bake{
  const {doc,pack,binaryLength}=readEmbedded(rig);
  const nodes:Node[]=doc.nodes;
  const roots:number[]=doc.scenes?.[doc.scene??0]?.nodes;
  check(Array.isArray(roots)&&roots.length&&Array.isArray(actions)&&actions.length>0&&actions.length<=128);
  if(mount){
    const {translation,rotation,scale}=mount;
    check(vector(translation,3)&&vector(rotation,4)&&Math.abs(Math.hypot(...rotation)-1)<.001&&vector(scale,3));
    const base=nodes.length;
    doc.nodes.push({translation,rotation,scale,children:roots},{name:'MotionRoot',children:[base]});
    doc.scenes[doc.scene??0].nodes=[base+1];
  }
  const ids=new Map<string,number>();
  nodes.forEach((n,i)=>{if(n.name)ids.set(n.name,ids.has(n.name)?-1:i);});
  const alive=new Set<number>(),pending=[...doc.scenes[doc.scene??0].nodes];
  while(pending.length){
    const id=pending.pop()!;
    check(Number.isInteger(id)&&nodes[id]&&!alive.has(id));
    alive.add(id);
    for(const child of nodes[id].children??[])pending.push(child);
  }
  doc.animations??=[];
  const names=new Set(doc.animations.map((a:{name?:string})=>a.name));
  let inputKeys=0,outputKeys=0;
  const data:number[]=[],inputs=new Map<string,number>();
  function append(values:number[],width:number){
    const v=doc.bufferViews.push({buffer:0,byteOffset:binaryLength+data.length*4,byteLength:values.length*4})-1;
    for(const n of values)data.push(n);
    return doc.accessors.push({bufferView:v,componentType:5126,count:values.length/width,
      type:width===1?'SCALAR':'VEC'+width,...(width===1?{min:[Math.fround(values[0])],max:[Math.fround(values.at(-1)!)]}:{})})-1;
  }
  const takes=actions.map(a=>{
    check(label(a.name)&&Array.isArray(a.events)&&a.events.length<=1024&&Array.isArray(a.tracks)&&a.tracks.length>0&&a.tracks.length<=2048);
    validateTimes(a.times);
    const duration=a.times.at(-1)!;
    check(duration>0);
    let name=a.name;
    for(let i=1;names.has(name);i++)name=a.name+' · Copper '+i;
    names.add(name);
    const events=a.events.map(({name,time,cue,label:text,rate=1,offset=0,stop=false})=>{
      check(label(name)&&Number.isFinite(time)&&time>=0&&time<=duration+1e-6&&
        (cue===undefined||label(cue))&&(text===undefined||label(text))&&typeof stop==='boolean'&&
        Number.isFinite(rate)&&rate>=.1&&rate<=4&&Number.isFinite(offset)&&offset>=0&&offset<=3600);
      return {name,time,cue,label:text,rate,offset,stop};
    }).sort((a,b)=>a.time-b.time);
    const seen=new Set<string>(),samplers:{input:number;output:number;interpolation:string}[]=[];
    const tracks=a.tracks.map(({node,path,values,times=a.times,step=false})=>{
      check(label(node)&&['translation','rotation','scale'].includes(path)&&typeof step==='boolean');
      const target=node==='.'&&roots.length===1?roots[0]:ids.get(node);
      check(target!==undefined&&alive.has(target)&&!nodes[target].matrix,
        'Cannot bind “'+node+'” to one transform on this rig. Review the node mapping.');
      if(a.godotLocal)check(roots.length===1&&(node==='.'||nodes[roots[0]].children?.includes(target)),
        'Cannot bind “'+node+'” to a direct child of this model. Review the scene in Godot.');
      const key=target+'/'+path;
      check(!seen.has(key),'Multiple tracks drive the same transform. Review this action in Godot.');
      seen.add(key);
      validateTimes(times);
      const w=path==='rotation'?4:3;
      check(times.at(-1)!<=duration+1e-6&&vector(values,w*times.length)&&(inputKeys+=times.length)<=1500000);
      const t:number[]=[],v:number[]=[];
      for(let i=0;i<times.length;i++){
        const x=values.slice(i*w,(i+1)*w);
        if(w===4)check(Math.abs(Math.hypot(...x)-1)<.001,'Rotation keys must contain unit quaternions.');
        // Preserve both edges of every plateau and every discontinuity.
        if(i&&i<times.length-1&&x.every((n,k)=>n===values[(i-1)*w+k]&&(step||n===values[(i+1)*w+k])))continue;
        t.push(times[i]);v.push(...x);
      }
      if(Math.fround(t.at(-1)!)<Math.fround(duration)){t.push(duration);v.push(...v.slice(-w));}
      outputKeys+=t.length;
      const seq=t.join(',');
      if(!inputs.has(seq))inputs.set(seq,append(t,1));
      samplers.push({input:inputs.get(seq)!,output:append(v,w),interpolation:step?'STEP':'LINEAR'});
      return {node,path,values,times,step,target};
    });
    doc.animations.push({name,extras:{events},samplers,channels:tracks.map(({target:node,path},sampler)=>({sampler,target:{node,path}}))});
    return {name,times:a.times,events,tracks};
  });
  return {bytes:pack(data),takes,inputKeys,outputKeys};
}
