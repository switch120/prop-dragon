'use strict';
const T=require('three'),sharp=require('sharp');
const clamp=x=>Math.min(1,Math.max(0,x));
const rgb=s=>[0,2,4].map(i=>parseInt(s.slice(i,i+2),16));
const mix=(a,b,t)=>a.map((n,i)=>n+(b[i]-n)*clamp(t));

// The pupil faces forward in head space. Project both eyes in the same
// tangent frame so highlights agree even if their original UV seams differ.
async function optics(e,side){
  const size=256,data=Buffer.alloc(size*size*3);
  const iris=rgb(e.iris),pupil=rgb(e.pupil),rim=rgb(e.rim),white=rgb(e.sclera);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=2*(i+.5)/size-1,y=1-2*(j+.5)/size;
    const u=x+side*e.inward-(e.gazeX??0),v=y-e.up,r=Math.hypot(u,v)/e.irisRadius;
    const a=Math.atan2(v,u);
    const rays=Math.sin(53*a+2*Math.sin(13*a))*.08+Math.cos(89*a+r*3)*.035;
    const glow=clamp(.45-v)*.8;
    const pigment=iris.map((n,k)=>n*(.68+glow+rays)+(k===0?24:8)*glow);
    let c=mix(pigment,pupil,(e.pupilRatio+.018-r)*38);
    c=mix(c,rim,(r-.89)*10);
    c=mix(c,white,(r-.99)*55);
    const border=Math.hypot(x,y);
    c=mix(c,rim,(border-1+e.rimWidth*(1+.38*y))*45);
    const highlight=Math.hypot(u-e.glintX,v-e.glintY);
    c=mix(c,[255,253,242],(e.glintRadius-highlight)*58+.55);
    data.set(c.map(Math.round),3*(j*size+i));
  }
  return sharp(data,{raw:{width:size,height:size,channels:3}}).png().toBuffer();
}
function fitEye(e,side,points,mid,across){
  const bounds=new T.Box3().setFromArray(points);
  const center=bounds.getCenter(new T.Vector3());
  const pivot=center.clone().sub(mid).multiplyScalar(e.spread).add(mid);
  pivot.y=center.y+e.raise;
  const front=new T.Vector3(-across.z,0,across.x);
  const projected=[],uv=[],p=new T.Vector3();
  let maxU=0,maxV=0;
  for(let i=0;i<points.length;i+=3){
    p.fromArray(points,i).sub(center);
    const u=p.dot(across);
    maxU=Math.max(maxU,Math.abs(u));maxV=Math.max(maxV,Math.abs(p.y));
    projected.push(u,p.y);
    p.addScaledVector(front,p.dot(front)*((e.depth??1)-1));
    p.addScaledVector(across,u*(e.width-1));p.y*=e.height;
    p.add(pivot).toArray(points,i);
  }
  for(let i=0;i<projected.length;i+=2)uv.push(.5+.5*projected[i]/maxU,.5-.5*projected[i+1]/maxV);
  return {uv,pivot};
}
module.exports={fitEye,optics};
