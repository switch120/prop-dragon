import type {FileHandle} from 'node:fs/promises';
import type {Matrix4} from 'three';
import {parse} from './glb';

type FacePair={node:string;face:'+Z'|'-Z';x:[number,number];y:number;z:number};
type Primitive={indices?:number;mode?:number;attributes:{POSITION:number};targets?:unknown};
const round=(v:number)=>Number(v.toFixed(6))||0;
function check(ok:unknown):asserts ok {
  if(!ok)throw Error('Unsupported static geometry.');
}

// Measure end slices in model space, independent of mesh pivots. A pair of
// mirrored extents suggests possible anchors, without assigning game semantics.
function endCaps(node:string,points:Float64Array,length:number,lo:number,hi:number){
  const pairs:{support:number;planar:boolean;pair:FacePair}[]=[];
  const epsilon=Math.max(1e-7,(hi-lo)*1e-5);
  const planar=hi-lo<=epsilon;
  for(const face of ['+Z','-Z'] as const){
    // Emit one slice. Its initial direction only breaks ties at the scene midpoint.
    if(planar && (face==='+Z')!==(hi>=0))continue;
    const z=face==='+Z'?hi:lo;
    const sides=[-1,1].map(()=>({minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity,count:0}));
    for(let i=0;i<length;i+=3){
      if(Math.abs(points[i+2]-z)>epsilon)continue;
      const x=points[i],y=points[i+1],s=sides[x<0?0:1];
      s.minX=Math.min(s.minX,x);s.maxX=Math.max(s.maxX,x);
      s.minY=Math.min(s.minY,y);s.maxY=Math.max(s.maxY,y);
      s.count++;
    }
    const [l,r]=sides;
    if(sides.some(s=>s.count<3||s.minX===s.maxX||s.minY===s.maxY))continue;
    const tolerance=Math.max(epsilon,(r.maxX-l.minX)*.001);
    if(l.maxX>=-tolerance||r.minX<=tolerance||
      Math.max(Math.abs(l.minX+r.maxX),Math.abs(l.maxX+r.minX),
        Math.abs(l.minY-r.minY),Math.abs(l.maxY-r.maxY))>tolerance)continue;
    pairs.push({support:Math.min(l.count,r.count),planar,pair:{node,face,
      x:[round((l.minX+l.maxX)/2),round((r.minX+r.maxX)/2)],
      y:round((l.minY+l.maxY+r.minY+r.maxY)/4),z:round(z)}});
  }
  return pairs;
}

// Optional, all-or-nothing detail for small static props. Reuse the editor's
// embedded-buffer, accessor and hierarchy validation. Never resolve a URI.
export async function geometryEvidence(fd:FileHandle,bytes:number,doc:unknown){
  const header=doc as {skins?:unknown[];animations?:unknown[]}|undefined;
  if(!header||header.skins?.length||header.animations?.length||
    !Number.isSafeInteger(bytes)||bytes<28||bytes>8*1024*1024)return;
  try{
    const data=Buffer.alloc(bytes);
    if((await fd.read(data,0,bytes,0)).bytesRead!==bytes||data.readUInt32LE(12)>512*1024)return;
    const model=parse(data);
    const {nodes,meshes,accessors,bin,views,scenes}=model;
    check(!model.bones.size&&!model.clips.length&&nodes.length<=2048);
    const {Matrix4,Quaternion,Vector3,Box3}=await import('three');
    const bounds=new Box3(),v=new Vector3();
    const candidates:ReturnType<typeof endCaps>=[];
    let vertices=0,indices=0,parts=0;
    function measure(p:Primitive,world:Matrix4,name:string){
      const a=accessors[p.attributes.POSITION],count=Number(a.count);
      vertices+=count;
      check(++parts<=2048&&vertices<=200_000&&(p.mode??4)===4&&!p.targets&&
        a.type==='VEC3'&&a.componentType===5126&&!a.normalized);
      const view=views[Number(a.bufferView)],stride=Number(view.byteStride??12);
      const start=Number(view.byteOffset??0)+Number(a.byteOffset??0);
      const used=new Uint8Array(count);
      if(p.indices===undefined){
        check(count%3===0);
        used.fill(1);
      }else{
        const idx=accessors[p.indices],n=Number(idx.count);
        indices+=n;
        check(indices<=1_000_000&&n%3===0&&idx.type==='SCALAR'&&!idx.normalized&&
          (idx.componentType===5121||idx.componentType===5123||idx.componentType===5125));
        const iv=views[Number(idx.bufferView)],offset=Number(iv.byteOffset??0)+Number(idx.byteOffset??0);
        const width=idx.componentType===5121?1:idx.componentType===5123?2:4;
        check(iv.byteStride===undefined);
        for(let i=0;i<n;i++){
          const id=bin.readUIntLE(offset+i*width,width);
          check(id<count&&id<2**(8*width)-1);
          used[id]=1;
        }
      }
      const points=new Float64Array(count*3);
      let length=0,lo=Infinity,hi=-Infinity;
      for(let i=0;i<count;i++){
        if(!used[i])continue;
        const j=start+i*stride;
        v.set(bin.readFloatLE(j),bin.readFloatLE(j+4),bin.readFloatLE(j+8)).applyMatrix4(world);
        check(Number.isFinite(v.lengthSq()));
        v.toArray(points,length);
        length+=3;
        bounds.expandByPoint(v);
        lo=Math.min(lo,v.z);hi=Math.max(hi,v.z);
      }
      candidates.push(...endCaps(name,points,length,lo,hi));
    }
    function vector(value:unknown,defaults:number[]):number[]{
      if(value===undefined)return defaults;
      check(Array.isArray(value)&&value.length===defaults.length&&value.every(Number.isFinite));
      return value;
    }
    function visit(id:number,parent:Matrix4,depth:number){
      check(depth<64);
      const node=nodes[id],local=new Matrix4();
      if(node.matrix!==undefined){
        check(node.rotation===undefined&&node.translation===undefined&&node.scale===undefined);
        const m=vector(node.matrix,local.elements);
        check(m[3]===0&&m[7]===0&&m[11]===0&&m[15]===1);
        local.fromArray(m);
      }else{
        const q=new Quaternion().fromArray(vector(node.rotation,[0,0,0,1]));
        check(Math.abs(q.lengthSq()-1)<1e-4);
        local.compose(new Vector3().fromArray(vector(node.translation,[0,0,0])),q.normalize(),
          new Vector3().fromArray(vector(node.scale,[1,1,1])));
      }
      const world=local.premultiply(parent);
      check(world.elements.every(Number.isFinite));
      if(node.mesh!==undefined){
        const name=typeof node.name==='string'?node.name.slice(0,64).replace(/[\x00-\x1f\x7f]/g,' '):'Node '+id;
        for(const p of meshes[Number(node.mesh)].primitives as Primitive[])measure(p,world,name);
      }
      for(const child of (node.children??[]) as number[])visit(child,world,depth+1);
    }
    const scene=scenes[Number(model.doc.scene??0)];
    for(const root of scene.nodes as number[])visit(root,new Matrix4(),0);
    if(bounds.isEmpty())return;
    const centerZ=(round(bounds.min.z)+round(bounds.max.z))/2;
    for(const {planar,pair} of candidates){
      if(planar&&pair.z!==centerZ)pair.face=pair.z>centerZ?'+Z':'-Z';
    }
    return {
      bounds:{min:bounds.min.toArray().map(round),max:bounds.max.toArray().map(round)},
      facePairs:candidates.sort((a,b)=>b.support-a.support).slice(0,6).map(c=>c.pair),
      limits:'GLB scene coordinates before import. Up to six candidate mirrored Z-end vertex groups per model. Verify intended anchors and effect alignment in game.'
    };
  }catch{return;}
}
