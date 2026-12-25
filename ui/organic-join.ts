import * as T from 'three';
import type {Surface} from './sculpture';
import {coverage} from './surface-paint';

type Skin=T.Mesh<T.BufferGeometry,T.Material>;
type Face={part:number;tri:T.Triangle;a:T.Vector2;b:T.Vector2;c:T.Vector2};

// Keep attachments, facial landmarks, hard parts and articulation gaps intact.
// A torso and named large limb volumes must actually intersect to be joined.
const trunk=/\b(torso|body|trunk|chest|belly|abdomen|pelvis)\b/i;
const limb=/\b(arms?|legs?|upperarm|forearm|shoulders?|thighs?|haunch(es)?|hips?|hock|neck|calf|shin)\b/i;
function candidate(s:Surface){
  return !s.eyes?.length&&!s.lines?.length&&!/\b(eyes?|head|face|nose|mouth|ears?|tail|paw|hand|wrist|thumb|claw|digit|tuft|fur lock|strap|gear|pad|sleeve|armor|clothing)\b/i.test(s.name)
    &&(trunk.test(s.name)||limb.test(s.name));
}

export function joinBody(root:T.Group,skins:Map<Surface,Skin>){
  const entries=[...skins].filter(([s])=>candidate(s));
  if(entries.length<2||entries.length>12||!entries.some(([s])=>trunk.test(s.name)))return;
  const parts=entries.map(([,mesh])=>mesh);
  const geo=union(parts,entries.map(([s])=>s));
  if(!geo)return;
  const joined=new T.Mesh(geo,parts.map(p=>p.material));
  joined.name='Joined body';
  joined.userData['sources']=parts.map(p=>p.name);
  for(const mesh of parts){root.remove(mesh);mesh.geometry.dispose();}
  root.userData['joined']=parts.length;
  root.add(joined);
}

// Rasterize each closed loft into its own narrow signed distance field.
// Intersections along +Z determine the sign. The closest surface triangle
// carries the original paint coordinates across the new topology.
function union(parts:Skin[],surfaces:Surface[],resolution=40):T.BufferGeometry|undefined{
  const box=new T.Box3();
  for(const mesh of parts){mesh.geometry.computeBoundingBox();box.union(mesh.geometry.boundingBox!);}
  const size=box.getSize(new T.Vector3()),step=Math.max(size.x,size.y,size.z)/resolution;
  if(!(step>0))return;
  const origin=box.min.clone().addScaledVector(new T.Vector3(-3.137,-3.261,-3.383),step);
  const [nx,ny,nz]=size.toArray().map(d=>Math.ceil(d/step)+8),plane=nx*ny,count=plane*nz;
  const owner=new Int16Array(count).fill(-1);
  const field=new Float32Array(count).fill(3),nearest=new Int32Array(count).fill(-1);
  const faces:Face[]=[],point=new T.Vector3(),closest=new T.Vector3(),bounds=new T.Box3();
  const d2=new Float32Array(count),source=new Int32Array(count);
  let probes=0;
  const contacts=parts.map(()=>new Set<number>());
  for(const [part,mesh] of parts.entries()){
    const {position,uv}=mesh.geometry.attributes,indices=mesh.geometry.index!.array;
    const hits=Array.from({length:plane},()=>[] as number[]);
    const vertex=(i:number)=>new T.Vector3().fromBufferAttribute(position,i).sub(origin).divideScalar(step);
    const coord=(i:number)=>new T.Vector2(uv.getX(i),uv.getY(i));
    d2.fill(9);source.fill(-1);
    for(let k=0;k<indices.length;k+=3){
      const i=indices[k],j=indices[k+1],l=indices[k+2];
      const a=vertex(i),b=vertex(j),c=vertex(l),tri=new T.Triangle(a,b,c);
      if(tri.getArea()<1e-9)continue;
      const id=faces.push({part,tri,a:coord(i),b:coord(j),c:coord(l)})-1;
      bounds.setFromPoints([a,b,c]).expandByScalar(1.65);
      const lo=bounds.min.ceil(),hi=bounds.max.floor();
      const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-a.x,vy=c.y-a.y,det=ux*vy-uy*vx;
      probes+=(hi.x-lo.x+1)*(hi.y-lo.y+1)*(hi.z-lo.z+1);
      if(probes>4000000)return;
      for(let y=lo.y;y<=hi.y;y++)for(let x=lo.x;x<=hi.x;x++){
        const p=y*nx+x;
        if(Math.abs(det)>1e-10){
          const u=((x-a.x)*vy-(y-a.y)*vx)/det,v=((y-a.y)*ux-(x-a.x)*uy)/det;
          if(u>=0&&v>=0&&u+v<=1)hits[p].push(a.z+u*(b.z-a.z)+v*(c.z-a.z));
        }
        for(let z=lo.z;z<=hi.z;z++){
          const q=p+z*plane;
          point.set(x,y,z);
          const dist=tri.closestPointToPoint(point,closest).distanceToSquared(point);
          if(dist<d2[q]){d2[q]=dist;source[q]=id;}
        }
      }
    }
    let inside=0;
    for(let p=0;p<plane;p++){
      const list=hits[p].sort((a,b)=>a-b);
      if(list.length%2)return; // ambiguous open input
      let n=0;
      for(let z=0;z<nz;z++){
        while(n<list.length&&list[n]<z)n++;
        const q=p+z*plane;
        const signed=(n%2?-1:1)*Math.sqrt(d2[q]);
        if(signed<0)inside++;
        if(signed<0){
          const other=owner[q];
          if(other>=0){contacts[part].add(other);contacts[other].add(part);}
          owner[q]=part;
        }
        if(signed<field[q])nearest[q]=source[q];
        // Polynomial smooth minimum rounds the crease only where distances
        // are comparable. Check for overlapping interiors before joining.
        const h=Math.max(0,1-Math.abs(signed-field[q])/1.5);
        field[q]=Math.min(field[q],signed)-.375*h*h;
      }
    }
    if(inside<20)return;
  }
  const connected=new Set([0]);
  for(const i of connected)for(const j of contacts[i])connected.add(j);
  if(connected.size!==parts.length)return;
  // Resolve diagonal-only contacts on a grid face. Otherwise four quads
  // can share one edge. Move only the corner nearest the zero crossing.
  const offsets=[1,nx,plane];
  for(let pass=0;pass<3;pass++){
    let changed=false;
    for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){
      const i=x+y*nx+z*plane;
      if(Math.abs(field[i])>1.6)continue;
      for(let k=0;k<3;k++){
        const j=i+offsets[k],l=i+offsets[(k+1)%3],m=j+l-i;
        if((field[i]<0)===(field[m]<0)&&(field[j]<0)===(field[l]<0)&&(field[i]<0)!==(field[j]<0)){
          const p=[i,j,l,m].reduce((a,b)=>Math.abs(field[a])<Math.abs(field[b])?a:b);
          field[p]=field[p]<0?.06:-.06;
          changed=true;
        }
      }
    }
    if(!changed)break;
  }
  const surface=extract(field,nearest,nx,ny,nz);
  if(!surface)return;
  const {vertices,indices,labels}=surface;
  const separate=parts.reduce((n,part)=>n+part.geometry.index!.count,0);
  if(indices.length>2*separate){
    // Surface area scales quadratically with the lattice resolution.
    const reduced=Math.floor(resolution*Math.sqrt(1.7*separate/indices.length));
    return resolution===40&&reduced>=18?union(parts,surfaces,reduced):undefined;
  }
  return transfer(vertices,indices,labels,faces,parts,surfaces,origin,step);
}

// Surface nets. Each lattice edge crossing contributes one quad, shared by
// four cells. Reject non-manifold edge fans and disconnected shells.
function extract(field:Float32Array,nearest:Int32Array,nx:number,ny:number,nz:number){
  const strides=[1,nx,nx*ny],cells=new Int32Array(field.length).fill(-1);
  const vertices:T.Vector3[]=[],indices:number[]=[],labels:number[]=[];
  const neighbors:Set<number>[]=[];
  const edges=new Map<number,number>();
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    const q=x+nx*(y+ny*z);
    let crossings=0,sx=0,sy=0,sz=0;
    const mask=field[q]<0;
    if(strides.every((d,i)=>(field[q+d]<0)===mask&&(field[q+d+strides[(i+1)%3]]<0)===mask)
      &&(field[q+1+nx+nx*ny]<0)===mask)continue;
    for(let k=0;k<8;k++){
      const a=k&1,b=(k>>1)&1,c=k>>2;
      const id=q+a+b*nx+c*nx*ny;
      for(let axis=0;axis<3;axis++){
        if(k&(1<<axis))continue;
        const f=field[id],g=field[id+strides[axis]];
        if((f<0)===(g<0))continue;
        const t=f/(f-g);
        sx+=a+(axis===0?t:0);sy+=b+(axis===1?t:0);sz+=c+(axis===2?t:0);crossings++;
      }
    }
    const index=vertices.length;
    cells[q]=index;neighbors.push(new Set());
    vertices.push(new T.Vector3(x+sx/crossings,y+sy/crossings,z+sz/crossings));
    for(let axis=0;axis<3;axis++){
      const other=q+strides[axis];
      if((field[other]<0)===mask)continue;
      const u=strides[(axis+1)%3],v=strides[(axis+2)%3];
      const ids=[index,cells[q-u],cells[q-u-v],cells[q-v]];
      if(!mask)ids.reverse();
      const label=nearest[Math.abs(field[q])<Math.abs(field[other])?q:other];
      if(label<0||ids.some(i=>i<0))return;
      for(let i=0;i<4;i++){
        const a=ids[i],b=ids[(i+1)%4];
        neighbors[a].add(b);neighbors[b].add(a);
        const key=Math.min(a,b)*field.length+Math.max(a,b);
        edges.set(key,(edges.get(key)||0)+1);
      }
      indices.push(ids[0],ids[1],ids[2],ids[0],ids[2],ids[3]);labels.push(label,label);
    }
  }
  if(!vertices.length||Array.from(edges.values()).some(n=>n!==2))return;
  const seen=new Set([0]);
  for(const i of seen)for(const j of neighbors[i])seen.add(j);
  if(seen.size!==vertices.length)return;
  // Relax only a few local edge lengths. Broad joints become rounder while
  // thin silhouette details remain on their original, separate meshes.
  for(const weight of [.55,.5,.4]){
    const next=vertices.map((v,i)=>{
      const mean=new T.Vector3();
      for(const j of neighbors[i])mean.add(vertices[j]);
      return v.clone().lerp(mean.divideScalar(neighbors[i].size),weight);
    });
    for(let i=0;i<next.length;i++)vertices[i]=next[i];
  }
  return {vertices,indices,labels};
}

// Compute normals before splitting UV seams. Choose a common source map for
// each triangle and project its corners back onto neighboring source faces.
function transfer(vertices:T.Vector3[],indices:number[],labels:number[],faces:Face[],parts:Skin[],surfaces:Surface[],origin:T.Vector3,step:number){
  const normals=vertices.map(()=>new T.Vector3()),near=vertices.map(()=>new Set<number>());
  const groups=Array.from({length:parts.length},()=>[] as number[]);
  const cross=new T.Vector3(),side=new T.Vector3();
  for(let i=0;i<labels.length;i++){
    const a=indices[3*i],b=indices[3*i+1],c=indices[3*i+2];
    cross.subVectors(vertices[b],vertices[a]).cross(side.subVectors(vertices[c],vertices[a]));
    if(cross.lengthSq()<1e-14)return;
    groups[faces[labels[i]].part].push(a,b,c);
    for(const j of [a,b,c]){normals[j].add(cross);near[j].add(labels[i]);}
  }
  for(const n of normals)n.normalize();
  const seams=new Map<number,Map<number,T.Vector2>>();
  const xyz:number[]=[],normal:number[]=[],uv:number[]=[],output:number[]=[];
  const g=new T.BufferGeometry(),closest=new T.Vector3(),weights=new T.Vector3();
  for(const [part,group] of groups.entries()){
    if(group.length<12)return;
    const start=output.length,cache=new Map<number,T.Vector2>(),ids=new Map<number,number>();
    function project(i:number){
      const cached=cache.get(i);if(cached)return cached;
      const p=vertices[i],value=new T.Vector2();
      let best=Infinity;
      for(const index of near[i]){
        const f=faces[index];
        if(f.part!==part)continue;
        const d=f.tri.closestPointToPoint(p,closest).distanceToSquared(p);
        if(d>=best||!f.tri.getBarycoord(closest,weights))continue;
        best=d;
        value.copy(f.a).multiplyScalar(weights.x).addScaledVector(f.b,weights.y).addScaledVector(f.c,weights.z);
      }
      if(best>9)return;
      cache.set(i,value);
      if(!seams.has(i))seams.set(i,new Map());
      seams.get(i)!.set(part,value);
      return value;
    }
    for(let i=0;i<group.length;i+=3){
      const a=project(group[i]),b=project(group[i+1]),c=project(group[i+2]);
      if(!a||!b||!c)return;
      const wrap=Math.max(a.x,b.x,c.x)-Math.min(a.x,b.x,c.x)>.5;
      for(let k=0;k<3;k++){
        const v=group[i+k],coord=cache.get(v)!,shift=wrap&&coord.x<.5?1:0;
        const key=2*v+shift;
        if(!ids.has(key)){
          ids.set(key,xyz.length/3);
          const p=vertices[v],n=normals[v];
          xyz.push(p.x*step+origin.x,p.y*step+origin.y,p.z*step+origin.z);
          normal.push(n.x,n.y,n.z);uv.push(coord.x+shift,coord.y);
        }
        output.push(ids.get(key)!);
      }
    }
    g.addGroup(start,output.length-start,part);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(output);
  feather(parts,surfaces,seams,step);
  return g;
}

// Feather the original coat across the shared edge in each part's own UV
// space. Leave normal maps intact, including the high-frequency fur fibers.
function feather(parts:Skin[],surfaces:Surface[],seams:Map<number,Map<number,T.Vector2>>,step:number){
  const tint=(s:Surface,uv:T.Vector2)=>{
    const color=new T.Color('#'+s.color);
    for(const mark of s.marks??[])color.lerp(new T.Color('#'+mark.color),coverage(mark,uv.x,uv.y));
    return color;
  };
  for(const edge of seams.values()){
    if(edge.size<2)continue;
    const color=new T.Color(0,0,0);
    for(const [id,uv] of edge)color.add(tint(surfaces[id],uv));
    color.multiplyScalar(1/edge.size);
    for(const [id,uv] of edge){
      const s=surfaces[id],m=parts[id].material;
      if(s.finish!=='fur'||!(m instanceof T.MeshStandardMaterial)||!(m.map instanceof T.CanvasTexture))continue;
      const canvas=m.map.image as HTMLCanvasElement,ctx=canvas.getContext('2d')!;
      const axis='xyz'.indexOf(s.axis);
      const span=s.sections[s.sections.length-1][axis]-s.sections[0][axis];
      const circumference=2*Math.PI*Math.max(...s.sections.map(p=>Math.max(p[3],p[4])));
      const w=Math.min(.14,step*2/circumference)*canvas.width;
      const h=Math.min(.14,step*1.75/span)*canvas.height;
      const rgb=color.getHexString();
      ctx.save();
      ctx.translate(uv.x*canvas.width,(1-uv.y)*canvas.height);
      ctx.scale(w,h);
      const fade=ctx.createRadialGradient(0,0,0,0,0,1);
      fade.addColorStop(0,'#'+rgb+'99');fade.addColorStop(1,'#'+rgb+'00');
      ctx.fillStyle=fade;
      ctx.fillRect(-1,-1,2,2);
      ctx.restore();m.map.needsUpdate=true;
    }
  }
}
