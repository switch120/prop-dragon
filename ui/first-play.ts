import * as T from 'three';
import type {Recipe} from './foundation';
import {firstKit} from './first-kit';
import {ornament} from './action-stage';

export function firstPlay(recipe:Recipe,scene:T.Scene,pilot:T.Group,camera:T.Camera,goals:T.Group[]){
  const {game,pieces}=firstKit(recipe),shot=recipe.mode==='shooter';
  const root=new T.Group(),layers={set:new T.Group(),wake:new T.Group(),driver:new T.Group(),tool:new T.Group(),pulse:new T.Group()};
  const {set,wake,driver,tool,pulse}=layers;
  tool.scale.setScalar(.78);
  root.add(set,wake,driver,tool);scene.add(root);tool.add(pulse);
  for(const spec of pieces)layers[spec[0]].add(ornament(spec));
  let time=0,step=0,impact=0,weight=0,bank=0;
  const point=new T.Vector3(),originalOrder=pilot.rotation.order;
  function clear(){
    root.visible=false;
    time=step=impact=weight=bank=0;
    pilot.rotation.set(0,pilot.rotation.y,0,originalOrder);
    goals.forEach(g=>g.rotation.z=0);
  }
  function draw(dt:number,move:boolean,steer:number,boost:boolean,action:boolean,reduced:boolean){
    root.visible=true;
    const fly=game==='airmail',boat=game==='harbor',rover=game==='trail',car=game==='rally';
    const stride=game==='outpost'||game==='post'||game==='lotus';
    time+=dt;if(move)step+=dt*(stride?13:7);
    weight=reduced?0:T.MathUtils.lerp(weight,+move,Math.min(1,dt*11));
    bank=reduced?0:T.MathUtils.lerp(bank,steer,Math.min(1,dt*8));
    impact=reduced?0:action?1:Math.max(0,impact-5*dt);
    const beat=weight*Math.sin(step),lift=Math.abs(beat);
    const salute=reduced?0:Math.sin(time*6)*Math.max(0,1-time);
    if(shot){
      tool.position.set(.19+beat*.005,-.122+.006*lift,-.34+impact*.018);
      tool.position.applyQuaternion(camera.quaternion).add(camera.position);
      tool.quaternion.copy(camera.quaternion);
      tool.rotateY(.24);tool.rotateX(.11+impact*.21);
      pulse.visible=impact>0;pulse.scale.setScalar(1.16-.5*impact);
      // Keep aim centered on the crystal or sensor as the casing rolls.
      goals.forEach(g=>g.rotation.z=salute*(game==='reactor' ? .43:game==='umbra' ? .28:.16));
      return;
    }
    const yaw=pilot.rotation.y;
    const pitch=fly ? .038*weight:boat ? .055*beat:stride?-.094*lift:rover||car ? .027*beat:0;
    const roll=fly ? .13*salute-.33*bank:boat ? .092*beat:stride ? .063*beat:rover||car?-.049*bank-.079*salute:.127*beat;
    pilot.rotation.set(pitch,yaw,roll,'YXZ');
    driver.visible=pilot.visible;driver.position.copy(pilot.position);
    driver.rotation.set(0,yaw,rover?beat*.094:0,'YXZ');
    wake.position.copy(driver.position);wake.rotation.copy(pilot.rotation);
    wake.visible=pilot.visible&&weight>.04;
    wake.scale.z=Math.max(.01,weight*(1+.064*Math.cos(step))*(boost&&fly?1.6:1));
    if(rover||car){
      // Move a standard out of the shot when the camera passes through it.
      for(const part of set.children){
        point.copy(part.position);point.y=camera.position.y;
        part.visible=point.distanceToSquared(camera.position)>5;
      }
    }
  }
  return {clear,draw};
}
