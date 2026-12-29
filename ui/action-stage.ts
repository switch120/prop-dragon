import * as T from 'three';
import {ActionRun,actionKit,type Ornament} from './action-plan';
import type {Stage,StageContext} from './stage';

export function ornament([,shape,x,y,z,w,h,d,paint,rz,ry,rx,alpha]:Ornament<string>){
  const geometry=shape==='box'?new T.BoxGeometry(w,h,d):
    shape==='jewel'?new T.OctahedronGeometry(.5).scale(w,h,d):
    shape==='bead'?new T.SphereGeometry(.5,12,8).scale(w,h,d):
    new T.TorusGeometry(w,d,6,36);
  const material=paint.startsWith('#')?
    new T.MeshBasicMaterial({color:paint,transparent:alpha<1,depthWrite:alpha===1,opacity:alpha}):
    new T.MeshStandardMaterial({color:'#'+paint,roughness:.74});
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz,'YXZ');
  return mesh;
}

export function actionStage(ctx:StageContext):Stage{
  const {scene,goals,camera,pilot,prop,recipe,pads,sound,reduced}=ctx;
  const makeRun=()=>new ActionRun(recipe,pads,sound);
  let run=makeRun(),accumulator=0,firing=false;
  const root=new T.Group();
  const pieces={base:new T.Group(),motion:new T.Group(),marker:new T.Group(),goal:new T.Group(),
    cover:new T.Group(),path:new T.Group(),steam:new T.Group()};
  const {base,motion,marker,goal,cover,path,steam}=pieces;
  const ornaments=actionKit(recipe).map(spec=>{
    const mesh=ornament(spec);pieces[spec[0]].add(mesh);return mesh;
  });
  root.add(...Object.values(pieces));scene.add(root);
  const flight=run.game==='airmail',rally=run.game==='rally',umbra=run.game==='umbra';
  const swarm=run.game==='swarm',reactor=run.game==='reactor';
  const oldScale=prop.scale.clone();
  prop.scale.multiplyScalar(flight ? 2.44 : rally ? .37 : reactor ? .58 : swarm ? .88 : 1);
  // Lift the windsock mouth clear of the wing without widening the base.
  if(flight){prop.scale.y*=1.39;prop.scale.x*=.83;}
  // The launch deck points along the lane. The default prop axis is +Z.
  if(rally){prop.scale.x*=2.18;prop.scale.z*=1.82;}
  base.add(prop);prop.visible=true;
  const look=new T.Vector3();
  function render(){
    const {x,z,y,yaw,leg,shooter,won,score,phase}=run;
    const [gx,gz]=run.goal,[px,pz]=run.prop;
    const lane=Math.atan2(-leg.f[0],-leg.f[1]);
    pilot.visible=!shooter;
    pilot.position.set(x,flight?2.7+y:y,z);
    pilot.rotation.set(0,yaw,0);
    if(shooter){
      camera.position.set(x,1,z);camera.rotation.set(0,yaw,0);
    }else{
      camera.position.set(flight?0:.65,flight?3.8:3,flight?7:5).applyEuler(pilot.rotation).add(pilot.position);
      look.set(0,.7,-3).applyEuler(pilot.rotation).add(pilot.position);
      if(flight){
        if(!reduced){camera.position.y-=y*.44;look.y-=y*.76;pilot.rotation.x=y*.105;}
        else{camera.position.y-=y;look.y-=y;pilot.position.y=2.7;}
      }
      camera.lookAt(look);
    }
    goals.forEach((g,i)=>{
      g.visible=i===score;
      if(g.visible){g.position.set(gx,0,gz);g.rotation.y=yaw;}
    });
    root.visible=!won;
    if(won)return;
    base.position.set(px,0,pz);
    base.rotation.y=umbra||swarm||reactor?yaw:lane;
    base.visible=!(reactor&&score>0&&!run.hot&&(!run.flash||run.notice!=='Vent cooled'))&&!(flight&&run.spent);
    goal.position.set(gx,0,gz);goal.rotation.y=yaw;
    goal.visible=!umbra||run.open;
    cover.position.copy(goal.position);cover.rotation.y=yaw;
    cover.visible=umbra?!run.open:reactor?run.hot:swarm&&run.hook&&(reduced||phase%30<15);
    marker.position.copy(base.position);
    marker.rotation.y=shooter?yaw:0;
    marker.visible=reactor?run.hot:swarm?run.armed:umbra&&!run.powered;
    motion.position.copy(base.position);motion.visible=base.visible&&(!umbra||run.powered);
    motion.rotation.y=umbra?yaw:reduced?0:-run.ticks*.018;
    if(swarm||umbra){
      path.position.copy(base.position);path.rotation.y=Math.atan2(px-gx,pz-gz);
      path.scale.z=Math.hypot(gx-px,gz-pz);path.visible=swarm||run.open;
    }
    if(reactor){
      steam.position.copy(base.position);steam.rotation.y=yaw;steam.visible=run.hot;
      steam.scale.y=reduced?1:1+.17*Math.sin(run.ticks*.08);
    }
  }
  return {
    canReplay:()=>run.stopped,
    step(dt,keys,pressed){
      if(dt>0){
        if(run.stopped&&pressed.has('KeyE')){
          run=makeRun();accumulator=0;firing=false;
        }
        const axis=(a:string,b:string)=>Number(keys.has(a))-Number(keys.has(b));
        const right=axis('KeyD','KeyA'),back=axis('KeyS','KeyW'),turn=axis('ArrowLeft','ArrowRight');
        firing||=pressed.has('Space');
        accumulator+=60*dt;
        while(accumulator>=1){
          run.tick({right,back,turn,fire:firing,space:keys.has('Space')});
          firing=false;accumulator--;
        }
      }else firing=false;
      render();
      return run.label();
    },
    dispose(){
      scene.remove(root);base.remove(prop);prop.scale.copy(oldScale);
      for(const m of ornaments){m.geometry.dispose();m.material.dispose();}
      camera.rotation.set(0,0,0);pilot.rotation.set(0,0,0);
      goals.forEach(g=>g.rotation.set(0,0,0));
    }
  };
}
