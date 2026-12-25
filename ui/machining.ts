import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {Surface} from './sculpture';
import type {foundry} from './metal-finish';

type Material=T.MeshStandardMaterial;
const V=T.Vector3,up=new V(0,1,0),tau=Math.PI*2;
// Sample the actual loft, including taper and twist. All offsets are in
// part-relative units. Group fittings by parent part and material on export.
export function machine(root:T.Group,s:Surface,g:T.BufferGeometry,steps:number,ring:number,
  kit:ReturnType<typeof foundry>,base:Material){
  const {brass,black,copper}=kit;
  const pos=g.getAttribute('position'),norm=g.getAttribute('normal');
  const r=Math.max(...s.sections.map(a=>Math.max(a[3],a[4])));
  const stride=ring+1,name=s.name.toLowerCase();
  const groups=new Map<Material,T.BufferGeometry[]>();
  const add=(geom:T.BufferGeometry,mat:Material)=>{
    if(!groups.has(mat))groups.set(mat,[]);
    const uv=geom.getAttribute('uv');
    // Avoid compressing the entire scratch pattern into each small fitting.
    geom.computeBoundingBox();
    const dims=geom.boundingBox!.getSize(new V());
    const scale=Math.min(1,Math.max(.035,dims.length()/.82));
    for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)*scale,uv.getY(j)*scale);
    groups.get(mat)!.push(geom);
  };
  function sample(u:number,v:number,normal=false){
    u=(u-Math.floor(u))*ring;v=T.MathUtils.clamp(v,0,1)*steps;
    const j=Math.floor(u),i=Math.min(steps-1,Math.floor(v));
    const p=i*stride+j;
    const from=(idx:number)=>new V().fromBufferAttribute(normal?norm:pos,idx);
    const line=(idx:number)=>from(idx).lerp(from(idx+1),u-j);
    return line(p).lerp(line(p+stride),v-i);
  }
  const N=(u:number,v:number)=>sample(u,v,true).normalize();
  const P=(u:number,v:number,h=0)=>sample(u,v).addScaledVector(N(u,v),h*r);
  function curve(path:(t:number)=>T.Vector3,thick:number,mat:Material,count=48,loop=false){
    count=count>12?Math.ceil(count*.75):count;
    const points=Array.from({length:loop?count:count+1},(_,i)=>path(i/count));
    if(points[0].distanceTo(points[Math.floor(count/2)])<1e-6)return;
    const tube=new T.TubeGeometry(new T.CatmullRomCurve3(points,loop),count,thick*r,thick>.03?6:4,loop);
    add(tube,mat);
    if(!loop&&count>4){
      for(const p of [points[0],points[points.length-1]]){
        const cap=new T.SphereGeometry(thick*r,8,4);
        cap.translate(p.x,p.y,p.z);add(cap,mat);
      }
    }
  }
  // Short irregular breaks in the paint at panel edges. Follow the sampled
  // contour rather than projecting a flat decal across a curved surface.
  function scuff(v:number,count:number){
    for(let i=0;i<count;i++){
      const u=(i*.61803399+v)%1;
      const length=.004+.015*Math.sin(71*i+v)**4;
      curve(t=>P(u+t*length,v+.005*Math.sin(u*81+t*6),.001),.002+.003*(i%3),i%4?copper:black,4);
    }
  }
  const band=(v:number,thick:number,mat:Material,h=0)=>curve(t=>P(t,v,h),thick,mat,64,true);
  function disc(p:T.Vector3,axis:T.Vector3,radius:number,depth:number,mat:Material,n=32){
    const geom=new T.CylinderGeometry(radius*.97,radius,depth,n);
    geom.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis));
    geom.translate(p.x,p.y,p.z);add(geom,mat);
  }
  function stud(u:number,v:number,w:number){
    const a=N(u,v),p=P(u,v);
    disc(p,a,r*w,r*w*.42,black,7);
    disc(p.addScaledVector(a,r*w*.27),a,r*w*.78,r*w*.51,brass,6);
  }
  function hub(p:T.Vector3,axis:T.Vector3,radius:number){
    const disk=(h:number,w:number,d:number,m:Material)=>disc(p.clone().addScaledVector(axis,h*radius),axis,radius*w,radius*d,m,radius>.135?40:24);
    disk(-.16,1.05,.51,black);
    disk(.17,1,.37,brass);disk(.37,.9,.09,black);
    disk(.445,.805,.14,base);disk(.534,.639,.12,black);
    disk(.614,.59,.17,brass);disk(.705,.46,.025,black);
    disk(.723,.435,.045,brass);
  }
  if(/bezel|porthole|flange/.test(name)){
    band(0,.035,black);band(.25,.031,black);band(.80,.018,brass);band(1,.024,black);
    for(let i=0;i<10;i++)stud((i+.5)/10,.55,.052);
  }else if(/pivot|hinge|axle|hub cap/.test(name)){
    const a='xyz'.indexOf(s.axis),last=s.sections.length-1;
    const side=Math.abs(s.sections[0][a])>Math.abs(s.sections[last][a])?-1:1;
    const end=s.sections[side>0?last:0];
    hub(new V().fromArray(end),new V().setComponent(a,side),r*.81);
    band(.5,.048,black);
  }else if(/\b(belt|band|collar)\b/.test(name)){
    band(.28,.013,black);band(.72,.013,black);band(.32,.006,brass);band(.68,.006,brass);
    for(let i=0;i<14;i++)stud(i/14,.5,.021);
  }else if(/\b(fins?|blades?|vanes?)\b/.test(name)){
    const u=s.axis==='y'?-.25:.25;
    curve(t=>P(u,t),.083,brass,32);
    curve(t=>P(u+.5,t),.028,black,32);
    for(const sign of [-1,1])for(const v of [.18,.27,.87])stud(u+sign*.215,v,.054);
  }else if(/\b(boot|shoe|sabot)\b/.test(name)&&s.axis==='y'){
    curve(t=>P(t,.23+.11*Math.cos((t+.25)*tau)),.014,black,64,true);
    band(.135,.029,black);band(.155,.016,copper);band(.79,.036,black);
    band(.957,.045,base);band(.976,.02,copper);
    scuff(.185,21);scuff(.445,15);
    for(let i=0;i<12;i++)stud(i/12,.24,.034);
    for(let i=0;i<8;i++)stud(i/8,.88,.033);
    for(const [v,d] of [[.43,.12],[.65,.075]]){
      const height=(t:number)=>v+d*Math.cos((t+.25)*tau*2);
      curve(t=>P(t,height(t)),.023,black,64,true);
      curve(t=>P(t,height(t)+.022),.014,base,64,true);
      for(let j=0;j<8;j++)stud(j/8,height(j/8)+.055,.021);
    }
    for(const u of [.66,.84])curve(t=>P(u,.23+.47*t),.01,base,18);
    for(const u of [0,.5])hub(P(u,.88,-.065),new V(u===0?1:-1,0,0),r*.233);
  }else if(/sole|tread/.test(name)&&s.axis==='y'){
    band(.74,.025,black);
    for(let i=0;i<24;i++){
      const p=P(i/24,.36,-.02);
      const block=new T.BoxGeometry(r*.18,r*.09,r*.072);
      block.rotateY(tau*i/24+Math.PI/2);
      block.translate(p.x,p.y,p.z);add(block,base);
    }
  }else if(/ankle|elbow|knee/.test(name)){
    band(.21,.08,black);band(.67,.068,brass);band(.74,.065,black);
    for(const u of [0,.5])hub(P(u,.491,-.24),N(u,.491),r*.64);
  }else if(/\b(hull|chassis|fuselage|carapace)\b/.test(name)){
    for(const u of [.67,.83,.17,.33]){
      curve(t=>P(u,t),.006,black,40);
      curve(t=>P(u+.003,t),.005,base,40);
      for(const v of [.18,.38,.75])stud(u+.012,v,.021);
    }
    scuff(.372,26);scuff(.304,22);
    for(let i=0;i<16;i++)stud(i/16,.375,.024);
    if(s.axis==='y'){
      for(const u of [.75,.25]){
        for(let j=0;j<3;j++){
          const v=.174+j*.05,w=.026+j*.002;
          curve(t=>P(u+w*(2*t-1),v,-.006),.023,black,14);
          curve(t=>P(u+w*(2*t-1),v-.013),.004,brass,14);
        }
      }
      if(/side hubs|shoulder|articulated/.test(name)){
        for(const u of [0,.5])hub(P(u,.437,-.08),new V(u===0?1:-1,0,0),r*.42);
      }
    }
  }
  for(const [material,parts] of groups){
    const mesh=new T.Mesh(mergeGeometries(parts),material);
    mesh.name=s.name+' • '+material.name+' fittings';
    root.add(mesh);
    for(const piece of parts)piece.dispose();
  }
}
