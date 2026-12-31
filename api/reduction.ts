import {parse,serialize} from './glb';
import {renderThumbnail} from './thumbnail-image';
import {checkOptimization,type OptimizationCheck} from './optimization-check';
import {Worker,parentPort,workerData} from 'node:worker_threads';

export const levels=[{title:'Detail',ratio:.4},{title:'Balanced',ratio:.15},{title:'Distance',ratio:.05}];
export type Profile={triangles:number;uniqueFaces:number;vertices:number;geometry:number;bytes:number;previewMs:number|null;rasterMs:number|null};
type Output={profile:Profile;bytes?:Uint8Array;regression?:OptimizationCheck};
type Stream={bufferView:number;count:number;componentType:number;type:string;byteOffset?:number;normalized?:boolean;min?:number[];max?:number[]};
function requireMesh(ok:unknown):asserts ok {
  if(!ok)throw Error('Unsupported mesh');
}

// Blender removes duplicate faces on import, including reversed winding.
// Sort numeric keys in two words to avoid one string allocation per triangle.
export function uniqueFaces(indices:Uint32Array){
  const keys=new BigUint64Array(indices.length/3);
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    requireMesh(a!==b&&b!==c&&a!==c);
    const lo=Math.min(a,b,c),hi=Math.max(a,b,c);
    // Vertex cap is below 2^20. This key is independent of face order.
    keys[i/3]=(BigInt(lo)<<40n)+BigInt((a+b+c-lo-hi)*1048576+hi);
  }
  keys.sort();
  let count=0;
  for(let i=0;i<keys.length;i++)if(i===0||keys[i]!==keys[i-1])count++;
  return count;
}

// Restrict rewriting to independent, tightly packed attribute streams. All
// vertex data comes from retained source vertices, including split UV seams.
export async function reduce(source:Buffer,ratio=1):Promise<Output>{
  const {doc,views,meshes,bin,nodes,buffer,accessors,clips}=parse(source);
  const primitives=meshes[0].primitives as {attributes:Record<string,number>;indices:number;mode?:number;targets?:unknown}[];
  const p=primitives[0], streams=accessors as Stream[];
  const attrs=p.attributes, pos=streams[attrs.POSITION], idx=streams[p.indices];
  requireMesh(meshes.length===1&&nodes.filter(n=>n.mesh!==undefined).length===1&&primitives.length===1&&
    !clips.length&&!(doc.skins as unknown[]|undefined)?.length&&!p.targets&&(p.mode??4)===4&&pos&&idx&&
    idx.type==='SCALAR'&&[5125,5123,5121].includes(idx.componentType)&&idx.count%3===0&&idx.count<=4_500_000&&
    pos.count<=900_000&&ratio>0&&ratio<=1);
  const ids=[...Object.values(attrs),p.indices];
  const images=(doc.images??[]) as {bufferView?:number}[];
  const used=[...streams.map(a=>a.bufferView),...images.flatMap(i=>i.bufferView===undefined?[]:[i.bufferView])];
  requireMesh(new Set(ids).size===ids.length&&streams.length===ids.length&&used.length===views.length&&
    new Set(used).size===views.length&&views.length<=64);
  let total=0;
  const data=views.map(v=>{
    const offset=Number(v.byteOffset??0), n=Number(v.byteLength);
    total+=n;
    requireMesh(total<=bin.length&&!v.byteStride);
    return bin.subarray(offset,offset+n);
  });
  const raw=(a:Stream,width:number)=>{
    const bytes=data[a.bufferView];
    requireMesh(!a.byteOffset&&!a.normalized&&bytes.length===width*a.count);
    return bytes;
  };
  const Type=idx.componentType===5125?Uint32Array:idx.componentType===5123?Uint16Array:Uint8Array;
  const ib=raw(idx,Type.BYTES_PER_ELEMENT);
  requireMesh(ib.buffer instanceof ArrayBuffer);
  const indices=Uint32Array.from(new Type(ib.buffer,ib.byteOffset,idx.count));
  requireMesh(indices.every(i=>i<pos.count&&i<2**(8*Type.BYTES_PER_ELEMENT)-1));
  const values=new Map<string,Float32Array>();
  for(const [key,id] of Object.entries(attrs)){
    const width=key==='POSITION'||key==='NORMAL'?3:key==='TANGENT'?4:key==='TEXCOORD_0'?2:0;
    const a=streams[id];
    requireMesh(width&&a.componentType===5126&&a.type==='VEC'+width&&a.count===pos.count);
    const bytes=raw(a,width*4), floats=new Float32Array(bytes.buffer,bytes.byteOffset,width*a.count);
    requireMesh(floats.every(Number.isFinite));
    values.set(key,floats);
  }
  let result=source,faces=indices;
  if(ratio<1){
    const {MeshoptSimplifier:m}=await import('meshoptimizer');
    await m.ready;
    const positions=values.get('POSITION')!,normal=values.get('NORMAL'),uv=values.get('TEXCOORD_0');
    const weights=[...(normal?[.25,.25,.25]:[]),...(uv?[1,1]:[])], stride=weights.length;
    const features=new Float32Array(pos.count*stride);
    for(let i=0;i<pos.count;i++){
      if(normal)features.set(normal.subarray(i*3,i*3+3),i*stride);
      if(uv)features.set(uv.subarray(i*2,i*2+2),i*stride+stride-2);
    }
    const target=3*Math.max(1,Math.floor(idx.count/3*ratio));
    const [out]=stride?m.simplifyWithAttributes(indices,positions,3,features,stride,weights,null,target,.03)
      :m.simplify(indices,positions,3,target,.03);
    requireMesh(out.length>0&&out.length<indices.length);
    faces=Uint32Array.from(out);
    const [remap,count]=m.compactMesh(out);
    const packed=count<65536?Uint16Array.from(out):out;
    data[idx.bufferView]=Buffer.from(packed.buffer,packed.byteOffset,packed.byteLength);
    idx.count=out.length;idx.componentType=packed.BYTES_PER_ELEMENT===2?5123:5125;
    idx.min=[0];idx.max=[count-1];
    for(const [key,floats] of values){
      const a=streams[attrs[key]], width=floats.length/a.count;
      const compact=new Float32Array(count*width);
      const lo=Array(width).fill(Infinity),hi=Array(width).fill(-Infinity);
      for(let i=0;i<remap.length;i++){
        const dest=remap[i];
        if(dest>=count)continue;
        for(let j=0;j<width;j++){
          const v=floats[i*width+j];
          compact[dest*width+j]=v;
          lo[j]=Math.min(lo[j],v);hi[j]=Math.max(hi[j],v);
        }
      }
      a.count=count;a.min=lo;a.max=hi;
      data[a.bufferView]=Buffer.from(compact.buffer);
    }
    const chunks:Buffer[]=[];
    let offset=0;
    for(const [i,bytes] of data.entries()){
      views[i].byteOffset=offset;views[i].byteLength=bytes.length;
      const pad=(4-bytes.length%4)%4;
      chunks.push(bytes,Buffer.alloc(pad));offset+=bytes.length+pad;
    }
    buffer.byteLength=offset;
    result=serialize(source,doc,chunks);
    parse(result);
  }
  // Wall time for the actual thumbnail pipeline, including texture decode
  // and PNG encode. The worker is fresh for every profile.
  let previewMs:number|null=null,rasterMs:number|null=null;
  try{
    const samples:number[]=[],raster:number[]=[];
    for(let i=0;i<7;i++){
      const start=performance.now();
      await renderThumbnail(result,ms=>{if(i>=2)raster.push(ms);});
      if(i>=2)samples.push(performance.now()-start);
    }
    rasterMs=Number(raster.sort((a,b)=>a-b)[2].toFixed(2));
    previewMs=Number(samples.sort((a,b)=>a-b)[2].toFixed(2));
  }catch{ /* Rasterizer limits are independent of Blender review. */ }
  const profile={uniqueFaces:uniqueFaces(faces),triangles:idx.count/3,vertices:pos.count,bytes:result.length,
    geometry:streams.reduce((n,a)=>n+data[a.bufferView].length,0),previewMs,rasterMs};
  // Keep matched renders off the main thread and outside the timing samples.
  if(ratio===1)return {profile};
  return {profile,bytes:result,regression:await checkOptimization(source,result)};
}

if(parentPort&&workerData?.reduction){
  reduce(Buffer.from(workerData.bytes),workerData.ratio).then(result=>parentPort!.postMessage(result));
}

export function profileMesh(bytes:Buffer,ratio:number,signal:AbortSignal):Promise<Output>{
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{reduction:true,bytes,ratio},env:{}});
    const abort=()=>{void worker.terminate();reject(Error('Stopped'));};
    const timer=setTimeout(abort,45000);
    signal.addEventListener('abort',abort,{once:true});
    worker.once('message',resolve);
    worker.once('error',reject);
    worker.once('exit',()=>{
      clearTimeout(timer);signal.removeEventListener('abort',abort);
      reject(Error('Worker exited without a result'));
    });
  });
}
