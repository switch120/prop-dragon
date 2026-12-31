import {parse} from './glb';

/** Static UV0 measurements, in mesh-local units and fractions of surface area.
 * Compare like-for-like optimization copies. Repacking an atlas or rebaking
 * its textures requires a separate review. No scene instancing or animation.
 */
export type UVStats={
  triangles:number; longEdgeTriangles:number; longEdgeAreaShare:number;
  stretchP95:number; stretchedAreaShare:number; collapsedAreaShare:number;
};
export type UVRegression={
  applicable:boolean; status:'pass'|'hold'|'unavailable'; reason:string;
  original:UVStats|null; candidate:UVStats|null; stretchRatio:number|null;
};
type Model=ReturnType<typeof parse>;
type Primitive={mode?:number;indices?:number;material?:number;attributes:Record<string,number>};
const maxCorners=4_500_000, maxParts=16_384;
function ensure(value:unknown):asserts value {
  if(!value)throw Error('Unsupported UV input');
}

// parse() has already bounded and validated the accessor spans, offsets and
// strides. Read directly from the binary chunk, including interleaved streams.
function stream(m:Model,id:number,width:1|2|3) {
  const a=m.accessors[id], view=m.views[Number(a.bufferView)];
  const type=Number(a.componentType), integer=type===5121||type===5123;
  ensure(a.type===(width===1?'SCALAR':'VEC'+width));
  if(width===1)ensure((integer||type===5125)&&!a.normalized);
  else ensure((type===5126&&!a.normalized)||(width===2&&integer&&a.normalized===true));
  const unit=type===5121?1:type===5123?2:4;
  const step=Number(view.byteStride??unit*width);
  const start=Number(view.byteOffset??0)+Number(a.byteOffset??0);
  const scale=a.normalized?1/(unit===1?255:65535):1;
  const bin=m.bin;
  const read=type===5126?(i:number)=>bin.readFloatLE(i):
    unit===1?(i:number)=>bin.readUInt8(i):unit===2?(i:number)=>bin.readUInt16LE(i):(i:number)=>bin.readUInt32LE(i);
  return {count:Number(a.count),limit:2**(unit*8)-1,
    get:(i:number,j=0)=>read(start+i*step+j*unit)*scale};
}

function parts(m:Model) {
  const output:(Primitive|null)[]=[];
  let corners=0;
  for(const mesh of m.meshes)for(const p of mesh.primitives as Primitive[]){
    ensure(output.length<maxParts);
    const mat=p.material===undefined?{}:m.materials[p.material];
    const pbr=mat.pbrMetallicRoughness as Record<string,unknown>|undefined;
    const mapped=[pbr?.baseColorTexture,pbr?.metallicRoughnessTexture,mat.normalTexture,
      mat.occlusionTexture,mat.emissiveTexture].filter(Boolean) as {texCoord?:number;extensions?:unknown}[];
    const uv=p.attributes.TEXCOORD_0!==undefined;
    // Do not silently clear an unsupported UV set or texture transform.
    ensure(mapped.every(info=>(info.texCoord??0)===0&&!info.extensions));
    ensure(uv||(!mapped.length&&!Object.keys(p.attributes).some(k=>k.startsWith('TEXCOORD_'))));
    if(uv){
      ensure((p.mode??4)===4);
      corners+=Number(m.accessors[p.indices??p.attributes.POSITION].count);
      ensure(corners<=maxCorners);
    }
    output.push(uv?p:null);
  }
  return output;
}

// Weight stretch by triangle area. Quantize in 1/16 octaves so the histogram
// is bounded by the float exponent range rather than the triangle count.
function totals(){
  return {triangles:0,longEdgeTriangles:0,area:0,longArea:0,collapsed:0,stretched:0,
    bins:new Map<number,number>()};
}
type Totals=ReturnType<typeof totals>;
function p95(t:Totals) {
  let area=0;
  for(const key of [...t.bins.keys()].sort((a,b)=>a-b)){
    area+=t.bins.get(key)!;
    if(area>=.95*t.area)return key;
  }
  throw Error('No measurable surface');
}
function measure(m:Model,p:Primitive) {
  const pos=stream(m,p.attributes.POSITION,3),uv=stream(m,p.attributes.TEXCOORD_0,2);
  const idx=p.indices===undefined?null:stream(m,p.indices,1);
  const n=idx?.count??pos.count;
  ensure(pos.count===uv.count&&n%3===0);
  const t=totals();
  t.triangles=n/3;
  const point=(i:number)=>{
    const v=idx?idx.get(i):i;
    ensure(v<pos.count&&(!idx||v!==idx.limit));
    return v;
  };
  for(let i=0;i<n;i+=3){
    const a=point(i),b=point(i+1),c=point(i+2);
    const x=pos.get(a),y=pos.get(a,1),z=pos.get(a,2);
    const dx=pos.get(b)-x,dy=pos.get(b,1)-y,dz=pos.get(b,2)-z;
    const ex=pos.get(c)-x,ey=pos.get(c,1)-y,ez=pos.get(c,2)-z;
    const area=Math.sqrt((dy*ez-dz*ey)**2+(dz*ex-dx*ez)**2+(dx*ey-dy*ex)**2)/2;
    const u=uv.get(a),v=uv.get(a,1);
    const du=uv.get(b)-u,dv=uv.get(b,1)-v,eu=uv.get(c)-u,ev=uv.get(c,1)-v;
    const ab=du*du+dv*dv,ac=eu*eu+ev*ev,bc=(eu-du)**2+(ev-dv)**2;
    ensure(Number.isFinite(area+ab+ac+bc));
    if(Math.max(ab,ac,bc)>.25**2){t.longEdgeTriangles++;t.longArea+=area;}
    if(!area)continue;
    t.area+=area;
    if(du*ev===dv*eu)t.collapsed+=area;
    const ratio2=Math.max(ab/(dx*dx+dy*dy+dz*dz),ac/(ex*ex+ey*ey+ez*ez),
      bc/((ex-dx)**2+(ey-dy)**2+(ez-dz)**2));
    ensure(Number.isFinite(ratio2));
    const key=ratio2===0?0:2**(Math.ceil(8*Math.log2(ratio2))/16);
    t.bins.set(key,(t.bins.get(key)??0)+area);
  }
  ensure(t.area>0);
  return t;
}

function include(sum:Totals,t:Totals,sourceP95:number) {
  for(const [key,area] of t.bins){
    sum.bins.set(key,(sum.bins.get(key)??0)+area);
    if(key>4*sourceP95)t.stretched+=area;
  }
  sum.triangles+=t.triangles;sum.longEdgeTriangles+=t.longEdgeTriangles;
  sum.area+=t.area;sum.longArea+=t.longArea;sum.collapsed+=t.collapsed;sum.stretched+=t.stretched;
}
function stats(t:Totals):UVStats {
  return {triangles:t.triangles,longEdgeTriangles:t.longEdgeTriangles,
    longEdgeAreaShare:t.longArea/t.area,stretchP95:p95(t),
    stretchedAreaShare:Math.min(1,t.stretched/t.area),collapsedAreaShare:t.collapsed/t.area};
}

export function compareUV(source:Buffer,candidate:Buffer):UVRegression {
  const empty={original:null,candidate:null,stretchRatio:null};
  try{
    const a=parse(source),b=parse(candidate),before=parts(a),after=parts(b);
    if(!before.some(Boolean)&&!after.some(Boolean))
      return {...empty,applicable:false,status:'unavailable',reason:'No texture maps or UV coordinates on either mesh.'};
    ensure(before.length===after.length);
    const left=totals(),right=totals();
    let stretch=false,collapse=false;
    for(let i=0;i<before.length;i++){
      const src=before[i],dst=after[i];
      if(!src&&!dst)continue;
      ensure(src&&dst);
      const original=measure(a,src),copy=measure(b,dst),baseline=p95(original);
      include(left,original,baseline);include(right,copy,baseline);
      // Long UV edges occur naturally on tiled and simplified surfaces.
      // Hold on a *new* area increase at extreme density or zero UV area.
      // Compare each primitive against its own scale so a small material
      // cannot disappear statistically behind a large body.
      if(copy.stretched/copy.area-original.stretched/original.area>=.03)stretch=true;
      if(copy.collapsed/copy.area-original.collapsed/original.area>=.03)collapse=true;
    }
    const original=stats(left),result=stats(right);
    return {applicable:true,status:stretch||collapse?'hold':'pass',
      reason:stretch?'New extreme UV stretch. Check texture seams and mapping before using this copy.':
        collapse?'More surface maps to zero UV area. Check for collapsed texture coordinates.':
        'No substantial increase in extreme UV stretch or collapse.',
      original,candidate:result,stretchRatio:original.stretchP95?result.stretchP95/original.stretchP95:null};
  }catch{
    return {...empty,applicable:true,status:'unavailable',reason:'Unsupported or mismatched UV data. Inspect the texture mapping manually.'};
  }
}
