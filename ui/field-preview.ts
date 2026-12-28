import {Box3,Matrix4,Euler,Quaternion,Vector3,MathUtils} from 'three';
import type {FieldPreview} from '../api/field-links';
import {rigidGlb} from './perform-export';

const turn=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI/2);
const inverse=turn.clone().invert();
export type Action='fire'|'reload';

// The game's view_item fits the longest side to length and turns the scan
// -90 degrees around Y. Map its grip-space points back to the GLB axes.
export function anchor(f:FieldPreview,index:number){
  return new Vector3().fromArray(f.points[index].position).sub(new Vector3().fromArray(f.center))
    .applyQuaternion(turn).divideScalar(f.length);
}

// Isolate the dominant body pose from camera bob, arms and shader-split
// hardware. These are approximations, never substitute for a gameplay test.
export function fieldPose(f:FieldPreview,action:Action,t:number){
  // A neutral timing illustration for unrecorded actions. Game-specific
  // choreography and mechanisms belong in private capture data.
  const [release,insert,lock]=f.beats;
  const phase=(a:number,b:number)=>MathUtils.smoothstep(t,a,b);
  const move=new Vector3(),angle=new Vector3();
  if(action==='fire'){
    const recoil=f.kick*phase(0,.12)*(1-phase(.12,1));
    move.z=recoil;angle.x=recoil;
  }else{
    const reach=phase(0,release)*(1-phase(lock,1));
    const exchange=Math.sin(Math.PI*phase(release,insert));
    move.y=f.length*.1*reach;angle.z=-.25*exchange;
  }
  const q=new Quaternion().setFromEuler(new Euler(angle.x,angle.y,angle.z,'YXZ'));
  const center=new Vector3().fromArray(f.center);
  move.add(center.clone().applyQuaternion(q)).sub(center).applyQuaternion(turn).divideScalar(f.length);
  return {rotation:q.premultiply(turn).multiply(inverse),offset:move};
}

// Frame the entire action once. Following each instantaneous box would
// cancel much of the motion and make the camera pulse during a reload.
export function fieldBounds(f:FieldPreview,action:Action,rest:Box3){
  const bounds=rest.clone(),matrix=new Matrix4(),unit=new Vector3(1,1,1);
  for(let n=0;n<=60;n++){
    const {offset,rotation}=fieldPose(f,action,n/60);
    bounds.union(rest.clone().applyMatrix4(matrix.compose(offset.multiplyScalar(3.3),rotation,unit)));
  }
  return bounds;
}

export function trialGlb(data:ArrayBuffer,f:FieldPreview,center:Vector3,size:number){
  const points=f.points.map(({name},i)=>({name,translation:anchor(f,i).multiplyScalar(size).add(center).toArray()}));
  const clips=(['fire','reload'] as const).map(action=>{
    const duration=f[action],steps=Math.ceil(duration*60);
    const times:number[]=[],positions:number[]=[],rotations:number[]=[];
    for(let n=0;n<=steps;n++){
      const {rotation,offset}=fieldPose(f,action,n/steps);
      times.push(Math.fround(n/steps*duration));
      offset.multiplyScalar(size).add(center).sub(center.clone().applyQuaternion(rotation)).toArray(positions,positions.length);
      rotation.toArray(rotations,rotations.length);
    }
    const events=action==='fire'?[{name:'fire',time:0}]:
      f.beats.map((beat,j)=>({name:['release','insert','lock'][j],time:beat*duration}));
    return {name:action,times,positions,rotations,events};
  });
  return rigidGlb(data,points,clips);
}

// A reopened trial has standard node tracks and no game folder. Bound the
// transformed rest box from the keys alone, without sampling mesh vertices.
export function rigidBounds(clip:import('three').AnimationClip,rest:Box3,center:Vector3,scale:number){
  const [pos,rot]=clip.tracks;
  if(clip.tracks.length!==2||pos.name!=='ActionPivot.position'||rot.name!=='ActionPivot.quaternion'||
     pos.times.length!==rot.times.length||pos.times.length>4096)return;
  const box=rest.clone(),matrix=new Matrix4(),unit=new Vector3(1,1,1);
  for(let i=0;i<pos.times.length;i++){
    const q=new Quaternion().fromArray(rot.values,i*4);
    const offset=new Vector3().fromArray(pos.values,i*3).add(center.clone().applyQuaternion(q)).sub(center).multiplyScalar(scale);
    if(!Number.isFinite(q.lengthSq()+offset.lengthSq())||Math.abs(q.lengthSq()-1)>.001)return;
    box.union(rest.clone().applyMatrix4(matrix.compose(offset,q,unit)));
  }
  return box;
}
