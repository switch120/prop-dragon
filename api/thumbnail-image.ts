import sharp from 'sharp';
import { Matrix4, Quaternion, Vector3 } from 'three';

// Static contact-sheet render. Read just the embedded mesh and base colour,
// never follow a URI, run scripts, or open the model in an interactive renderer.
type Primitive = {
  mode?: number; material?: number; indices?: number; attributes: Record<string,number>;
};
interface Document {
  scene?: number;
  scenes: {nodes:number[]}[];
  nodes: {mesh?:number; children?:number[]; matrix?:number[]; translation?:number[]; rotation?:number[]; scale?:number[]}[];
  meshes: {primitives:Primitive[]}[];
  accessors: {bufferView:number; byteOffset?:number; count:number; type:string; componentType:number; normalized?:boolean; sparse?:unknown}[];
  bufferViews: {buffer:number; byteOffset?:number; byteLength:number; byteStride?:number}[];
  buffers: {uri?:string; byteLength:number}[];
  materials?: {alphaMode?:string; alphaCutoff?:number; pbrMetallicRoughness?:{baseColorFactor?:number[]; baseColorTexture?:{index:number; texCoord?:number;extensions?:unknown}}}[];
  textures?: {source:number;sampler?:number}[];
  samplers?: {wrapS?:number;wrapT?:number}[];
  images?: {bufferView:number; uri?:string; mimeType?:string}[];
  extensionsRequired?:string[];
}
type Stream = {array:Float32Array|Uint32Array|Uint16Array|Uint8Array; stride:number; count:number; scale:number};
type Part = {primitive:Primitive; world:Matrix4; vertices:Stream};
type Texture = {data:Buffer; width:number; height:number};
const size = 288;
const texSize = 512;
// Maps repeat the same tree or rock thousands of times. Bound the largest
// individual position allocation separately from total transformed work.
const maxPartVertices = 3_000_000;
const maxSceneVertices = 12_000_000;

function ensure(ok:unknown):asserts ok {
  if(!ok) throw new Error('Unsupported thumbnail source');
}
function natural(value:number) { return Number.isSafeInteger(value) && value>=0; }
function parse(bytes:Buffer) {
  ensure(bytes.length>=28 && bytes.readUInt32LE(0)===0x46546c67 && bytes.readUInt32LE(4)===2 &&
    bytes.readUInt32LE(8)===bytes.length && bytes.readUInt32LE(16)===0x4e4f534a);
  const length=bytes.readUInt32LE(12), start=28+length;
  ensure(length<=16*1024*1024 && start<=bytes.length && length%4===0 && bytes.readUInt32LE(start-4)===0x004e4942);
  const binaryLength=bytes.readUInt32LE(start-8);
  ensure(binaryLength%4===0 && binaryLength<=bytes.length-start);
  // A GLB can carry additional opaque chunks, including provenance records.
  // Skip them only for display and never allow buffer views into their bytes.
  for(let offset=start+binaryLength;offset<bytes.length;){
    ensure(offset+8<=bytes.length);
    const n=bytes.readUInt32LE(offset), tag=bytes.readUInt32LE(offset+4);
    ensure(tag!==0x004e4942 && tag!==0x4e4f534a && n%4===0 && offset+8+n<=bytes.length);
    offset+=8+n;
  }
  const model:Document=JSON.parse(bytes.toString('utf8',20,20+length));
  const bin=model.buffers[0];
  ensure(model.buffers.length===1 && bin.uri===undefined && natural(bin.byteLength) && bin.byteLength<=binaryLength);
  ensure(!model.extensionsRequired?.some(name=>/compression|instancing|quantization/.test(name)));
  function view(id:number) {
    const v=model.bufferViews[id], offset=v.byteOffset??0;
    ensure(natural(id) && v.buffer===0 && natural(offset) && natural(v.byteLength) && offset+v.byteLength<=bin.byteLength);
    return bytes.subarray(start+offset,start+offset+v.byteLength);
  }
  function stream(id:number, width:number):Stream {
    const a=model.accessors[id];
    ensure(natural(id) && !a.sparse && a.type===['','SCALAR','VEC2','VEC3'][width] && natural(a.count) && a.count>0);
    const ArrayType=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array} as const)[a.componentType as 5121|5123|5125|5126];
    ensure(ArrayType && (width===3?a.componentType===5126:width===1?a.componentType!==5126:true));
    const data=view(a.bufferView), unit=ArrayType.BYTES_PER_ELEMENT;
    const offset=a.byteOffset??0, stride=(model.bufferViews[a.bufferView].byteStride??width*unit)/unit;
    ensure(data.buffer instanceof ArrayBuffer && natural(offset) && natural(stride) && stride>=width && offset+((a.count-1)*stride+width)*unit<=data.length);
    return {array:new ArrayType(data.buffer,data.byteOffset+offset,Math.floor((data.length-offset)/unit)),stride,count:a.count,
      scale:a.normalized && unit<4?1/(unit===1?255:65535):1};
  }
  return {model,view,stream};
}
type Source=ReturnType<typeof parse>;

function geometry({model,stream}:Source, forThumbnail=true) {
  const visited=new Set<number>(), parts:Part[]=[];
  let count=0;
  const lo=new Vector3(Infinity,Infinity,Infinity), hi=lo.clone().negate(), v=new Vector3();
  function visit(id:number, parent:Matrix4, depth:number) {
    ensure(natural(id) && !visited.has(id) && visited.size<25000 && depth<128);
    visited.add(id);
    const node=model.nodes[id];
    const local=node.matrix?new Matrix4().fromArray(node.matrix):new Matrix4().compose(
      new Vector3().fromArray(node.translation??[0,0,0]),new Quaternion().fromArray(node.rotation??[0,0,0,1]),
      new Vector3().fromArray(node.scale??[1,1,1]));
    const world=local.premultiply(parent);
    ensure(world.elements.every(Number.isFinite));
    if(node.mesh!==undefined){
      for(const primitive of model.meshes[node.mesh].primitives){
        if((primitive.mode??4)!==4)continue;
        const vertices=stream(primitive.attributes.POSITION,3);
        count+=vertices.count;
        ensure(vertices.count<=maxPartVertices && count<=maxSceneVertices && parts.length<16000);
        // Each primitive gets its own mutable view/projection transform.
        parts.push({primitive,world:world.clone(),vertices});
        for(let i=0;i<vertices.count;i++){
          v.fromArray(vertices.array,i*vertices.stride).applyMatrix4(world);
          lo.min(v);hi.max(v);
        }
      }
    }
    for(const child of node.children??[])visit(child,world,depth+1);
  }
  for(const root of model.scenes[model.scene??0].nodes)visit(root,new Matrix4(),0);
  const dims=hi.sub(lo);
  ensure(count>0 && Number.isFinite(dims.length()) && dims.length()>0);
  if(!forThumbnail)return parts;
  // A long prop should show its broad side even when authored along Z.
  project(parts,dims.z>1.4*dims.x?new Vector3(1,.34,.37):new Vector3(.36,.28,1));
  return parts;
}

// One fit for every supplied part, including both sides of an A/B comparison.
function project(parts:Part[],eye:Vector3){
  const view=new Matrix4().lookAt(eye,new Vector3(),new Vector3(0,1,0)).invert();
  const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate(),v=new Vector3();
  for(const part of parts){
    part.world.premultiply(view);
    const {array,stride,count}=part.vertices;
    for(let i=0;i<count;i++){
      v.fromArray(array,i*stride).applyMatrix4(part.world);
      lo.min(v);hi.max(v);
    }
  }
  const scale=.91*size/Math.max(hi.x-lo.x,hi.y-lo.y);
  ensure(Number.isFinite(scale));
  const project=new Matrix4().makeScale(scale,-scale,scale).setPosition(
    (size-scale*(hi.x+lo.x))/2,(size+scale*(hi.y+lo.y))/2,-lo.z*scale);
  for(const part of parts)part.world.premultiply(project);
}

// Only send finite numeric triangles to Godot. Ignore source names, extension
// metadata, materials, scripts, images and all URIs. Run in the GLB child.
export function sceneTriangles(bytes:Buffer){
  const source=parse(bytes), parts=geometry(source,false);
  const vertices=new Float32Array(150_000*9);
  const point=new Vector3();
  let offset=0;
  for(const {primitive,world,vertices:stream} of parts){
    const indices=primitive.indices===undefined?null:source.stream(primitive.indices,1);
    const count=indices?.count??stream.count;
    ensure(count%3===0 && offset+count*3<=vertices.length);
    for(let i=0;i<count;i++){
      // Reverse winding from glTF (CCW) to Godot (CW).
      const j=i%3===0?i:i%3===1?i+1:i-1;
      const index=indices?indices.array[j*indices.stride]:j;
      ensure(index<stream.count);
      point.fromArray(stream.array,index*stream.stride).applyMatrix4(world);
      ensure(point.lengthSq()<1e12);
      point.toArray(vertices,offset);
      offset+=3;
    }
  }
  ensure(offset>0);
  return Buffer.from(vertices.buffer,0,offset*4);
}

// Limit input pixels and accept only embedded raster formats. Do not feed
// arbitrary image types (for example SVG with references) into the decoder.
export async function decodeRaster(data:Buffer,edge=texSize):Promise<Texture|undefined> {
  if(!(data.length>8 && (data.readUInt32BE(0)===0x89504e47 && data.readUInt32BE(4)===0x0d0a1a0a ||
    data[0]===0xff && data[1]===0xd8 && data[2]===0xff)))return;
  try{
    // JPEG supports shrinking during decode, so an 8K color map can feed
    // a small thumbnail without raising the full-resolution PNG budget.
    const limitInputPixels=data[0]===0xff?8192*8192:4096*4096;
    const result=await sharp(data,{limitInputPixels}).resize(edge,edge,{fit:'inside',withoutEnlargement:true})
      .toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
    return {data:result.data,width:result.info.width,height:result.info.height};
  }catch{return;}
}

export async function renderThumbnail(bytes:Buffer,recordRaster?:(ms:number)=>void):Promise<Buffer> {
  const source=parse(bytes), parts=geometry(source);
  const pixels=await raster(source,parts,new Map(),false,recordRaster);
  return sharp(pixels,{raw:{width:size,height:size,channels:4}}).resize(144,144).png().toBuffer();
}

type Textures=Map<number,Texture|undefined>;
// Render embedded base color and material factors in authored geometry, without
// lighting, normal maps, skinning or playback. Reject unsupported color inputs
// rather than accidentally comparing two thumbnail fallback colors.
export type Focus={view:string;x:number;y:number};
export async function matchedBaseColorViews(original:Buffer,candidate:Buffer,focus?:Focus){
  const models=[original,candidate].map(bytes=>{
    const source=parse(bytes);
    ensure(!source.model.extensionsRequired?.length);
    ensure(source.model.meshes.every(m=>m.primitives.every(p=>(p.mode??4)===4)));
    const textures:Textures=new Map();
    return {source,parts:geometry(source,false),textures};
  });
  const views=[];
  for(const [name,eye] of [
    ['Front',new Vector3(0,0,1)],['Back',new Vector3(0,0,-1)],
    ['Right',new Vector3(1,.42,.5)],['Left',new Vector3(-1,.42,-.5)]
  ] as const){
    if(focus&&focus.view!==name)continue;
    const sides=models.map(({parts})=>parts.map(p=>({...p,world:p.world.clone()})));
    project(sides.flat(),eye);
    if(focus){
      // Reproject the same region on both meshes, with a larger texture budget.
      const zoom=new Matrix4().makeScale(4,4,1).setPosition(size/2-4*focus.x,size/2-4*focus.y,0);
      for(const part of sides.flat())part.world.premultiply(zoom);
    }
    const render=(i:number)=>raster(models[i].source,sides[i],models[i].textures,true,undefined,focus?1024:texSize);
    views.push({name,size,original:await render(0),candidate:await render(1)});
  }
  return views;
}

function texel(x:number,n:number,wrap?:number){
  if(wrap===33071)return Math.min(n-1,Math.max(0,Math.floor(x*n)));
  const i=Math.floor(x),fraction=x-i;
  return Math.min(n-1,Math.floor((wrap===33648 && i%2!==0 ? 1-fraction : fraction)*n));
}

async function raster(source:Source,parts:Part[],textures:Textures,unlit:boolean,recordRaster?:(ms:number)=>void,edge=texSize){
  const {model,stream}=source;
  const pixels=Buffer.alloc(size*size*4), depth=new Float32Array(size*size).fill(-Infinity);
  let faces=0, work=0, coverage=0;
  const point=new Vector3();
  for(const {primitive,world,vertices} of parts){
    const pos=new Float32Array(vertices.count*3);
    for(let i=0;i<vertices.count;i++){
      point.fromArray(vertices.array,i*vertices.stride).applyMatrix4(world).toArray(pos,i*3);
    }
    const indices=primitive.indices===undefined?undefined:stream(primitive.indices,1);
    const count=indices?.count??vertices.count;
    faces+=count/3;
    ensure(faces<=10_000_000 && count%3===0);
    const material=primitive.material===undefined?undefined:model.materials?.[primitive.material];
    const pbr=material?.pbrMetallicRoughness;
    const color=(pbr?.baseColorFactor??[1,1,1,1]).map(x=>Math.pow(x,1/2.2));
    const ref=pbr?.baseColorTexture;
    const binding=ref && model.textures?.[ref.index];
    const imageId=binding?.source;
    const sampler=unlit && binding?.sampler!==undefined?model.samplers?.[binding.sampler]:undefined;
    const image=imageId===undefined?undefined:model.images?.[imageId];
    const uvIndex=primitive.attributes['TEXCOORD_'+(ref?.texCoord??0)];
    let texture:Texture|undefined, uv:Stream|undefined;
    if(image && !image.uri && uvIndex!==undefined && natural(image.bufferView)){
      if(!textures.has(image.bufferView) && textures.size<24)
        textures.set(image.bufferView,await decodeRaster(source.view(image.bufferView),edge));
      texture=textures.get(image.bufferView);
      uv=stream(uvIndex,2);
      ensure(uv.count===vertices.count);
    }
    if(unlit){
      ensure(primitive.material===undefined||material);
      ensure(material?.alphaMode===undefined||['OPAQUE','MASK','BLEND'].includes(material.alphaMode));
      ensure(material?.alphaCutoff===undefined||(Number.isFinite(material.alphaCutoff)&&material.alphaCutoff>=0));
      ensure(!model.accessors[primitive.attributes.POSITION].normalized);
      ensure(primitive.indices===undefined||!model.accessors[primitive.indices].normalized);
      ensure(color.length===4&&color.every(c=>c>=0&&c<=1));
      ensure(primitive.attributes.COLOR_0===undefined);
      ensure(!ref||(texture&&uv&&!ref.extensions));
      ensure(binding?.sampler===undefined||sampler);
      ensure([sampler?.wrapS,sampler?.wrapT].every(w=>w===undefined||[10497,33071,33648].includes(w)));
      if(uv){
        const accessor=model.accessors[uvIndex];
        ensure(uv.array instanceof Float32Array?!accessor.normalized:
          (accessor.componentType===5121||accessor.componentType===5123)&&accessor.normalized===true);
        for(let i=0;i<uv.count;i++)ensure(Number.isFinite(uv.array[i*uv.stride])&&Number.isFinite(uv.array[i*uv.stride+1]));
      }
    }
    const alpha=pbr?.baseColorFactor?.[3]??1;
    // Approximate blended surfaces with a binary mask at half opacity.
    const threshold=unlit&&material?.alphaMode==='MASK'?(material.alphaCutoff??.5):.5;
    const masked=material?.alphaMode&&material.alphaMode!=='OPAQUE';
    const start=performance.now();
    const at=(i:number)=>indices?indices.array[i*indices.stride]:i;
    for(let i=0;i<count;i+=3){
      const a=at(i),b=at(i+1),c=at(i+2);
      ensure(a<vertices.count && b<vertices.count && c<vertices.count);
      const x=pos[a*3],y=pos[a*3+1],z=pos[a*3+2];
      const dx=pos[b*3]-x,dy=pos[b*3+1]-y,dz=pos[b*3+2]-z;
      const ex=pos[c*3]-x,ey=pos[c*3+1]-y,ez=pos[c*3+2]-z;
      const det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-7)continue;
      const x0=Math.max(0,Math.ceil(x+Math.min(0,dx,ex))),x1=Math.min(size-1,Math.floor(x+Math.max(0,dx,ex)));
      const y0=Math.max(0,Math.ceil(y+Math.min(0,dy,ey))),y1=Math.min(size-1,Math.floor(y+Math.max(0,dy,ey)));
      if(x0>x1 || y0>y1)continue;
      work+=(x1-x0+1)*(y1-y0+1);
      ensure(work<=32_000_000);
      // Diffuse studio key from the top-left and a soft ambient fill.
      const nx=dy*ez-dz*ey, ny=dz*ex-dx*ez;
      const light=Math.sign(det)*(-.38*nx-.59*ny+.71*det)/Math.sqrt(nx*nx+ny*ny+det*det);
      const shade=unlit?1:.66+.60*Math.max(0,light);
      for(let row=y0;row<=y1;row++)for(let col=x0;col<=x1;col++){
        const u=((col-x)*ey-(row-y)*ex)/det, v=((row-y)*dx-(col-x)*dy)/det;
        if(u<0 || v<0 || u+v>1)continue;
        const p=row*size+col, distance=z+u*dz+v*ez;
        if(distance<=depth[p])continue;
        let r=unlit?255:238,g=unlit?255:241,blue=unlit?255:245;
        if(texture && uv){
          const {array,stride,scale}=uv;
          const s=((1-u-v)*array[a*stride]+u*array[b*stride]+v*array[c*stride])*scale;
          const t=((1-u-v)*array[a*stride+1]+u*array[b*stride+1]+v*array[c*stride+1])*scale;
          const offset=4*(texel(s,texture.width,sampler?.wrapS)+texel(t,texture.height,sampler?.wrapT)*texture.width);
          const data=texture.data;
          if(masked&&(unlit?data[offset+3]*alpha<threshold*255:data[offset+3]<95))continue;
          r=data[offset];g=data[offset+1];blue=data[offset+2];
        }else if(unlit&&masked&&alpha<threshold)continue;
        depth[p]=distance;
        pixels[p*4]=Math.min(255,shade*color[0]*r);
        pixels[p*4+1]=Math.min(255,shade*color[1]*g);
        pixels[p*4+2]=Math.min(255,shade*color[2]*blue);
        pixels[p*4+3]=255;
        coverage++;
      }
    }
    recordRaster?.(performance.now()-start);
  }
  ensure(unlit||coverage>10);
  return pixels;
}
