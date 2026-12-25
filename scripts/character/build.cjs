'use strict';
// Offline benchmark for a static Copper loft GLB. Preserve original indices,
// materials and map bytes except for the two projected eye surfaces.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {Vector3:V,Box3,Matrix4}=require('three');
const {rig,pose,validate}=require('./biped.cjs');
const {optics,fitEye}=require('./optics.cjs');
const fill=(b,pad=0)=>Buffer.concat([b,Buffer.alloc((4-b.length%4)%4,pad)]);
async function build(bytes,p){
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  const end=20+bytes.readUInt32LE(12),g=JSON.parse(bytes.toString('utf8',20,end));
  assert(!g.skins&&!g.animations&&g.buffers.length===1&&!g.buffers[0].uri);
  validate(p,g.meshes.length);
  const blob=Buffer.from(bytes.subarray(end+8)),chunks=[fill(blob)];
  let offset=chunks[0].length;
  function append(data){
    const id=g.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length})-1;
    const chunk=fill(data);chunks.push(chunk);offset+=chunk.length;return id;
  }
  function attr(array,type,componentType=5126,extra={}){
    const a=componentType===5126?new Float32Array(array):new Uint16Array(array);
    assert(a.every(Number.isFinite));
    const count=a.length/({VEC3:3,VEC4:4,SCALAR:1,MAT4:16})[type];
    return g.accessors.push({bufferView:append(Buffer.from(a.buffer)),componentType,type,count,...extra})-1;
  }
  const nodes=g.meshes.map((_,i)=>g.nodes.find(n=>n.mesh===i));
  const transform=nodes[0].matrix;
  assert.deepEqual(transform.slice(0,12),new Matrix4().toArray().slice(0,12));
  const parts=g.meshes.map((m,i)=>{
    assert.equal(m.primitives.length,1);assert.deepEqual(nodes[i].matrix,transform);
    const prim=m.primitives[0],a=g.accessors[prim.attributes.POSITION],v=g.bufferViews[a.bufferView];
    assert.equal(a.componentType,5126);assert(!v.byteStride||v.byteStride===12);
    const points=new Float32Array(blob.buffer,blob.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*3);
    return {points,a,prim,role:p.roles[i],center:new Box3().setFromArray(points).getCenter(new V())};
  });
  const left=parts.find(x=>x.role==='eyeL'),right=parts.find(x=>x.role==='eyeR');
  const across=right.center.clone().sub(left.center).setY(0).normalize(),mid=left.center.clone().lerp(right.center,.5);
  const eyes={};
  for(const part of [left,right]){
    const {points,prim,a}=part,side=part===left?-1:1;
    const {uv,pivot}=fitEye(p.eyes,side,points,mid,across);
    eyes[side===-1?'L':'R']=pivot;
    const bounds=new Box3().setFromArray(points);
    a.min=bounds.min.toArray();a.max=bounds.max.toArray();
    const u=g.accessors[prim.attributes.TEXCOORD_0],view=g.bufferViews[u.bufferView];
    assert((!view.byteStride||view.byteStride===8)&&u.componentType===5126);
    new Float32Array(blob.buffer,blob.byteOffset+(view.byteOffset||0)+(u.byteOffset||0),uv.length).set(uv);
    u.min=[0,0];u.max=[1,1];
    const mat=g.materials[prim.material].pbrMetallicRoughness;
    const tex=g.textures[mat.baseColorTexture.index];
    const image=g.images[tex.source];
    image.bufferView=append(await optics(p.eyes,side));image.mimeType='image/png';
    mat.roughnessFactor=p.eyes.roughness;
  }
  // Changes above must survive Buffer alignment and copying.
  blob.copy(chunks[0]);
  const r=rig(p,eyes),base=g.nodes.length;
  const ibm=[];
  for(const b of r.bones){
    const t=b.local.clone();
    if(!b.parent)t.add(new V().fromArray(transform,12));
    const id=g.nodes.push({name:b.name,translation:t.toArray()})-1;
    const parent=b.parent?base+b.parent.id:0;
    (g.nodes[parent].children??=[]).push(id);
    ibm.push(...new Matrix4().makeTranslation(-b.point.x,-b.point.y,-b.point.z).toArray());
  }
  g.skins=[{name:'Biped',skeleton:base,joints:r.bones.map(b=>base+b.id),inverseBindMatrices:attr(ibm,'MAT4')}];
  for(const [i,{points,prim,role}] of parts.entries()){
    const js=[],ws=[];
    const point=new V();
    for(let j=0;j<points.length;j+=3){
      const weights=r.skin(role,point.fromArray(points,j));
      assert(Math.abs(weights.reduce((v,w)=>v+w[1],0)-1)<1e-6);
      for(let k=0;k<4;k++){
        js.push(weights[k]?r.byName.get(weights[k][0]).id:0);ws.push(weights[k]?.[1]||0);
      }
    }
    delete nodes[i].matrix;nodes[i].skin=0;
    prim.attributes.JOINTS_0=attr(js,'VEC4',5123);prim.attributes.WEIGHTS_0=attr(ws,'VEC4');
  }
  g.animations=[];
  for(const walking of [false,true]){
    const seconds=(walking?p.walk:p.idle).seconds;
    const frames=walking?48:Math.round(seconds*30);
    const times=Array.from({length:frames+1},(_,i)=>i*seconds/frames);
    const sample=times.map((_,i)=>pose(p,r,walking,i===frames?0:i/frames));
    const input=attr(times,'SCALAR',5126,{min:[0],max:[Math.fround(seconds)]});
    const clip={name:walking?'Walk':'Idle',channels:[],samplers:[]};
    const track=(name,path,fn)=>{
      const output=attr(sample.flatMap(fn),path==='rotation'?'VEC4':'VEC3');
      clip.channels.push({sampler:clip.samplers.push({input,output,interpolation:'LINEAR'})-1,target:{node:base+r.byName.get(name).id,path}});
    };
    track('Hips','translation',frame=>r.at('Hips').clone().add(frame.offset).toArray());
    for(const name of Object.keys(sample[0].rot))track(name,'rotation',frame=>frame.rot[name].toArray());
    if(!walking)for(const eye of ['EyeL','EyeR'])track(eye,'scale',({blink})=>[1-.07*blink,1-.94*blink,1-.35*blink]);
    g.animations.push(clip);
  }
  g.buffers[0].byteLength=offset;
  const json=fill(Buffer.from(JSON.stringify(g)),32);
  const header=new Uint32Array([0x46546c67,2,28+json.length+offset,json.length,0x4e4f534a]);
  return Buffer.concat([Buffer.from(header.buffer),json,Buffer.from(new Uint32Array([offset,0x004e4942]).buffer),...chunks]);
}
module.exports={build};
if(require.main===module){
  const [source,plan,target]=process.argv.slice(2);
  build(fs.readFileSync(source),JSON.parse(fs.readFileSync(plan))).then(bytes=>fs.writeFileSync(target,bytes,{flag:'wx'}));
}
