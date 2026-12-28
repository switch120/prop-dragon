import {maxPacket} from '../api/motion-data';
import {Quaternion, Vector3} from 'three';

export type GuidedTrack = {
  index:number; axis:'x'|'y'|'z'; keys:readonly {time:number; degrees:number}[];
};
type BoundTrack = GuidedTrack & {node?:number; name:string; base:number[]};

const JSON_CHUNK=0x4e4f534a, BIN_CHUNK=0x004e4942, MAGIC=0x46546c67;
const align=(n:number)=>Math.ceil(n/4)*4;
function check(condition:unknown):asserts condition {
  if(!condition)throw new Error('Unsupported GLB or performance track');
}

// Share container validation and binary packing across both trial writers.
export function readEmbedded(source:ArrayBuffer) {
  check(source.byteLength>=28 && source.byteLength<=maxPacket);
  const input=new DataView(source);
  const u32=(offset:number)=>input.getUint32(offset,true);
  check(u32(0)===MAGIC && u32(4)===2 && u32(8)===source.byteLength && u32(16)===JSON_CHUNK);
  const jsonLength=u32(12), binStart=28+jsonLength;
  check(jsonLength%4===0 && jsonLength<=16*1024*1024 && binStart<=source.byteLength && u32(binStart-4)===BIN_CHUNK);
  const binaryLength=u32(binStart-8);
  check(binaryLength%4===0 && binStart+binaryLength===source.byteLength);
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(source,20,jsonLength)));
  const buf=doc.buffers?.[0];
  check(doc.asset?.version==='2.0' && doc.buffers?.length===1 && buf && buf.uri===undefined &&
    Number.isInteger(buf.byteLength) && buf.byteLength>0 && binaryLength===align(buf.byteLength));
  check(Array.isArray(doc.nodes) && Array.isArray(doc.bufferViews) && Array.isArray(doc.accessors));
  for(const image of doc.images??[])check(image.uri===undefined || /^data:/i.test(image.uri));
  function pack(data:number[]){
    buf.byteLength=binaryLength+data.length*4;
    const json=new TextEncoder().encode(JSON.stringify(doc));
    const start=28+align(json.length);
    const bytes=new Uint8Array(start+buf.byteLength);
    const output=new DataView(bytes.buffer);
    [MAGIC,2,bytes.length,align(json.length),JSON_CHUNK].forEach((value,i)=>output.setUint32(i*4,value,true));
    bytes.set(json,20);
    bytes.fill(32,20+json.length,start-8);
    output.setUint32(start-8,buf.byteLength,true);
    output.setUint32(start-4,BIN_CHUNK,true);
    bytes.set(new Uint8Array(source,binStart,binaryLength),start);
    data.forEach((value,i)=>output.setFloat32(start+binaryLength+4*i,value,true));
    return bytes.buffer;
  }
  return {doc,binaryLength,pack};
}

export function animatedGlb(source:ArrayBuffer, tracks:BoundTrack[], duration:number):ArrayBuffer {
  const {doc,binaryLength,pack}=readEmbedded(source);
  check(Array.isArray(doc.skins));
  doc.animations??=[];
  check(Array.isArray(doc.animations) && Number.isFinite(duration) && duration>0 && duration<=86400);
  const names=new Set(doc.animations.map((a:{name?:string})=>a.name));
  let name='Perform';
  for(let n=2;names.has(name);n++)name='Perform '+n;
  const samplers:{input:number;output:number;interpolation:string}[]=[];
  const channels:{sampler:number;target:{node:number;path:string}}[]=[];
  const joints=new Set<number>();
  for(const skin of doc.skins)for(const node of skin.joints)joints.add(node);
  const used=new Set<number>();
  const data:number[]=[];
  function accessor(values:number[],type:'SCALAR'|'VEC4') {
    const bufferView=doc.bufferViews.length;
    doc.bufferViews.push({buffer:0,byteOffset:binaryLength+4*data.length,byteLength:4*values.length});
    for(const v of values)data.push(v);
    return doc.accessors.push({bufferView,componentType:5126,type,
      ...(type==='SCALAR'?{count:values.length,min:[values[0]],max:[values.at(-1)]}:{count:values.length/4}),
    })-1;
  }
  let remaining=100000;
  check(tracks.length<=1024);
  for(const track of tracks) {
    if(track.keys.length<2)continue;
    let node=track.node;
    if(node===undefined) {
      check(track.name.length);
      for(let i=0;i<doc.nodes.length;i++)if(doc.nodes[i].name===track.name){
        check(node===undefined);
        node=i;
      }
    }
    check(node!==undefined && Number.isInteger(node) && joints.has(node) && !used.has(node) &&
      doc.nodes[node] && doc.nodes[node].matrix===undefined);
    used.add(node);
    check(track.base.length===4 && track.base.every(Number.isFinite) && Math.abs(Math.hypot(...track.base)-1)<0.001);
    check(['x','y','z'].includes(track.axis));
    const axis=new Vector3();
    axis[track.axis]=1;
    const base=new Quaternion().fromArray(track.base).normalize();
    const delta=new Quaternion(), result=new Quaternion();
    const times:number[]=[], rotations:number[]=[];
    const sample=(time:number,degrees:number)=>{
      const t=Math.fround(time);
      check(--remaining>=0 && t>(times.at(-1)??-1));
      times.push(t);
      result.copy(base).multiply(delta.setFromAxisAngle(axis,degrees*Math.PI/180)).toArray(rotations,rotations.length);
    };
    for(let i=0;i<track.keys.length;i++) {
      const key=track.keys[i];
      check(Number.isFinite(key.degrees) && Math.abs(key.degrees)<=360000 && key.time>=0 && key.time<=duration);
      if(!i){
        if(key.time>0)sample(0,key.degrees);
        sample(key.time,key.degrees);
        continue;
      }
      const prev=track.keys[i-1];
      // glTF interpolates quaternions on the shortest arc. Subdivide large
      // changes so high or reversed gain preserves the preview's direction.
      const change=key.degrees-prev.degrees, steps=Math.max(1,Math.ceil(Math.abs(change)/120));
      for(let j=1;j<=steps;j++)sample(prev.time+(key.time-prev.time)*j/steps,prev.degrees+change*j/steps);
    }
    if(Math.fround(duration)>times.at(-1)!)sample(duration,track.keys.at(-1)!.degrees);
    channels.push({sampler:samplers.length,target:{node,path:'rotation'}});
    samplers.push({input:accessor(times,'SCALAR'),output:accessor(rotations,'VEC4'),interpolation:'LINEAR'});
  }
  check(channels.length);
  doc.animations.push({name,channels,samplers});
  return pack(data);
}

// A non-destructive trial for a single rigid mesh. Keep the source node,
// materials, encoded textures and binary payload intact under a new pivot.
export function rigidGlb(source:ArrayBuffer,points:{name:string;translation:number[]}[],
  clips:{name:string;times:number[];positions:number[];rotations:number[];events:{name:string;time:number}[]}[]){
  const {doc,binaryLength,pack}=readEmbedded(source);
  check(doc.scenes?.length===1&&doc.nodes.length===1&&doc.nodes[0].mesh===0&&
    doc.scenes[0].nodes?.length===1&&doc.scenes[0].nodes[0]===0&&!doc.animations?.length&&!doc.skins?.length);
  const data:number[]=[];
  function append(values:number[],width:number){
    check(values.every(Number.isFinite)&&values.length%width===0);
    const bufferView=doc.bufferViews.push({buffer:0,byteOffset:binaryLength+data.length*4,byteLength:values.length*4})-1;
    data.push(...values);
    return doc.accessors.push({bufferView,componentType:5126,count:values.length/width,
      type:width===1?'SCALAR':'VEC'+width,...(width===1?{min:[values[0]],max:[values.at(-1)]}:{})})-1;
  }
  doc.nodes.push({name:'ActionPivot',children:[0,...points.map((_,i)=>i+2)]});
  for(const point of points)doc.nodes.push({name:'Socket_'+point.name.replaceAll(' ','_'),translation:point.translation});
  doc.scenes[0].nodes=[1];
  doc.animations=clips.map(({name,times,positions,rotations,events})=>{
    const input=append(times,1);
    return {name,extras:{events},samplers:[append(positions,3),append(rotations,4)].map(output=>({input,output,interpolation:'LINEAR'})),
      channels:['translation','rotation'].map((path,sampler)=>({sampler,target:{node:1,path}}))};
  });
  return pack(data);
}
