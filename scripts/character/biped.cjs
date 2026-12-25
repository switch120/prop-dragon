'use strict';
const {Vector3:V,Quaternion:Q,Euler}=require('three');
const assert=require('node:assert/strict');
const {roles}=require('./plan.cjs');
const vec=p=>new V(...p),delta=(a,b)=>a.clone().sub(b),rad=Math.PI/180;
const turn=xyz=>new Q().setFromEuler(new Euler(xyz[0]*rad,xyz[1]*rad,xyz[2]*rad,'YXZ'));
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const sides=['L','R'];
function validate(p,count){
  const bound=(n,a,b)=>assert(Number.isFinite(n)&&n>=a&&n<=b,'Out of bounds: '+n);
  const vector=(v,n,limit)=>{assert(Array.isArray(v)&&v.length===n);for(const x of v)bound(x,-limit,limit)};
  assert.equal(p.roles.length,count);
  for(const r of p.roles)assert(roles.includes(r));
  for(const r of roles.filter(r=>r!=='tailTip'))assert(p.roles.includes(r),'Missing '+r);
  for(const r of ['eyeL','eyeR'])assert.equal(p.roles.filter(n=>n===r).length,1);
  bound(p.joints.tail.length,3,6);
  for(const [k,v] of Object.entries(p.joints))if(k==='tail')v.forEach(a=>vector(a,3,5));else vector(v,3,5);
  const e=p.eyes;
  for(const k of ['iris','sclera','pupil','rim'])assert(/^[a-f0-9]{6}$/i.test(e[k]));
  const ranges=(data,limits)=>{for(const [k,r] of Object.entries(limits))bound(data[k],...r)};
  ranges(e,{irisRadius:[.52,1],pupilRatio:[.35,.93],inward:[-.15,.28],up:[-.25,.25],rimWidth:[.02,.19],glintRadius:[.035,.22],glintX:[-.65,.65],glintY:[-.65,.65],roughness:[.16,.62],width:[.85,1.22],height:[.85,1.22],spread:[.88,1.12],raise:[-.025,.025]});
  bound(e.depth??1,.78,1.08);bound(e.gazeX??0,-.16,.16);
  ranges(p.walk,{seconds:[.8,1.7],stride:[.25,.7],lift:[.035,.14],bob:[.01,.045],sway:[.015,.065],tailLag:[0,.3]});
  for(const k of ['swing','elbow','chestYaw','headNod','headTilt','tailYaw','tailLift','earBounce'])bound(p.walk[k],0,25);
  const {seconds,poses,blinks}=p.idle;
  bound(seconds,3,6);bound(poses.length,4,8);bound(blinks.length,1,3);
  blinks.forEach(t=>bound(t,.05,.95));assert.equal(poses[0].phase,0);
  poses.forEach((o,i)=>{
    bound(o.phase,0,.999);if(i)assert(o.phase>poses[i-1].phase);
    bound(o.lift,-.025,0);bound(o.shift,-.03,.03);
    for(const k of ['head','chest','tail','armL','armR'])vector(o[k],3,28);
    vector(o.ears,2,16);vector(o.elbows,2,25);
  });
}
function rig(p,eyes){
  const bones=[],byName=new Map();
  function add(name,parent,at){
    const parentBone=byName.get(parent),point=vec(at);
    const local=parentBone?delta(point,parentBone.point):point.clone();
    if(parent)assert(parentBone&&local.length()>.0001,'Bad parent or coincident joint '+name);
    const b={name,parent:parentBone,point,local,id:bones.length};
    bones.push(b);byName.set(name,b);
  }
  const j=p.joints;
  add('Root',null,[0,0,0]);add('Hips','Root',j.hips);add('Chest','Hips',j.chest);add('Head','Chest',j.neck);
  for(const s of sides){
    add('Shoulder'+s,'Chest',j['shoulder'+s]);add('Elbow'+s,'Shoulder'+s,j['elbow'+s]);
    add('Hip'+s,'Hips',j['hip'+s]);add('Knee'+s,'Hip'+s,j['knee'+s]);add('Ankle'+s,'Knee'+s,j['ankle'+s]);
    add('Ear'+s,'Head',j['ear'+s]);add('Eye'+s,'Head',eyes[s].toArray());
  }
  const tail=j.tail.map((_,i)=>'Tail'+i);
  tail.forEach((name,i)=>add(name,i?tail[i-1]:'Hips',j.tail[i]));
  const at=name=>byName.get(name).point;
  function skin(role,x){
    const s=role.slice(-1);
    const blend=(a,b,t)=>[[a,1-smooth(t)],[b,smooth(t)]];
    if(role==='body')return blend('Hips','Chest',(x.y-j.hips[1])/(j.chest[1]-j.hips[1]));
    if(role==='head')return [['Head',1]];
    if(role==='tailTip')return [[tail.at(-1),1]];
    if(role==='tail'){
      // Project onto the curved centerline, including its horizontal root.
      let best=Infinity,weights;
      for(let i=1;i<tail.length;i++){
        const a=at(tail[i-1]),d=delta(at(tail[i]),a);
        const t=Math.max(0,Math.min(1,delta(x,a).dot(d)/d.lengthSq()));
        const dist=a.clone().addScaledVector(d,t).distanceToSquared(x);
        if(dist<best){best=dist;weights=blend(tail[i-1],tail[i],t)}
      }
      return weights;
    }
    if(role.startsWith('leg')||role.startsWith('arm')){
      const arm=role.startsWith('arm'),a=(arm?'Shoulder':'Hip')+s,b=(arm?'Elbow':'Knee')+s;
      const span=at(a).y-at(b).y;
      assert(span>.015,'Expected a downward limb');
      if(x.y>at(a).y-.28*span)return blend(arm?'Chest':'Hips',a,.65+(at(a).y-x.y)/(.8*span));
      if(!arm&&x.y<at(b).y-.45*span)return blend(b,'Ankle'+s,.5+(at('Ankle'+s).y-x.y)/(.7*span));
      return blend(a,b,.5+(at(b).y-x.y)/(span*.85));
    }
    return [[(role.startsWith('ear')?'Ear':role.startsWith('eye')?'Eye':'Ankle')+s,1]];
  }
  return {bones,byName,tail,skin,at};
}
function idlePose(idle,t){
  const i=idle.poses.findLastIndex(o=>o.phase<=t),a=idle.poses[i],b=idle.poses[i+1]||idle.poses[0];
  const f=smooth((t-a.phase)/((b.phase||1)-a.phase)),lerp=(x,y)=>x+(y-x)*f;
  const pose={};
  for(const k of ['head','chest','ears','armL','armR','tail','elbows'])pose[k]=a[k].map((n,i)=>lerp(n,b[k][i]));
  pose.lift=lerp(a.lift,b.lift);pose.shift=lerp(a.shift,b.shift);
  pose.blink=Math.max(...idle.blinks.map(b=>smooth(1-Math.abs(t-b)*idle.seconds/.112)));
  return pose;
}
const tau=Math.PI*2;
function step(w,t){
  // Constant backwards velocity in stance cancels forward root travel.
  // Swing connects at the same velocity without toe penetration.
  const f=t*2-1;
  return t<=.5?new V(0,0,w.stride*(.25-t)):
    new V(0,w.lift*Math.sin(Math.PI*f)**2,w.stride*(-.25-.5*f+smooth(f)));
}
function pose(p,r,walking,t){
  const w=p.walk,theta=tau*t,a=Math.cos(theta),b=Math.sin(theta),bounce=Math.cos(2*theta);
  const o=walking?{shift:-w.sway*b,lift:-.006-w.bob*(1+bounce)/2,
    head:[w.headNod*bounce,-w.chestYaw*a*.55,w.headTilt*b],chest:[2,w.chestYaw*a,-w.headTilt*b*.45],
    armL:[w.swing*a,0,-4],armR:[-w.swing*a,0,4],elbows:[-w.elbow*(1-b),-w.elbow*(1+b)],
    ears:[w.earBounce*bounce,-w.earBounce*bounce],blink:0}:idlePose(p.idle,t);
  const rot={Head:turn(o.head),Chest:turn(o.chest)},offset=new V(o.shift,o.lift,0);
  const legs=sides.map((s,i)=>{
    const hip=r.at('Hip'+s),knee=r.at('Knee'+s),ankle=r.at('Ankle'+s);
    const upper=delta(knee,hip),lower=delta(ankle,knee);
    const target=ankle.clone().add(walking?step(w,(t+i*.5)%1):new V());
    const d=delta(target,hip).sub(offset),reach=upper.length()+lower.length()-.001;
    const y2=reach**2-d.x*d.x-d.z*d.z;
    assert(y2>0,'Stride exceeds leg reach');
    offset.y=Math.min(offset.y,target.y+Math.sqrt(y2)-hip.y);
    return {hip,upper,lower,target};
  });
  sides.forEach((s,i)=>{
    const {hip,upper,lower,target}=legs[i],h=hip.clone().add(offset),d=delta(target,h);
    const len=d.length(),along=(upper.lengthSq()-lower.lengthSq()+len*len)/(2*len);
    d.normalize();
    const bend=new V(0,0,1).addScaledVector(d,-d.z).normalize();
    const knee=h.clone().addScaledVector(d,along).addScaledVector(bend,Math.sqrt(Math.max(0,upper.lengthSq()-along*along)));
    const thigh=new Q().setFromUnitVectors(upper.normalize(),delta(knee,h).normalize());
    const shin=new Q().setFromUnitVectors(lower.normalize(),delta(target,knee).normalize());
    rot['Hip'+s]=thigh;rot['Knee'+s]=thigh.clone().invert().multiply(shin);rot['Ankle'+s]=shin.invert();
    rot['Shoulder'+s]=turn(o['arm'+s]);rot['Elbow'+s]=turn([o.elbows[i],0,0]);rot['Ear'+s]=turn([0,0,o.ears[i]]);
  });
  r.tail.forEach((name,i)=>{
    const lag=theta-tau*w.tailLag*i/(r.tail.length-1);
    const angles=walking?[0,w.tailYaw*Math.sin(lag),w.tailLift*Math.cos(lag)]:o.tail;
    rot[name]=turn(angles.map(n=>n/r.tail.length));
  });
  return {rot,offset,blink:o.blink};
}
module.exports={validate,rig,pose,step};
