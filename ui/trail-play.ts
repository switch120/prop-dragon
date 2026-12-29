import * as T from 'three';
import {firstPlay} from './first-play';
import {catalog,layout,type Recipe} from './foundation';
import {model,dispose} from './foundation-art';
import {effects} from './foundation-world';
import {nightCue} from './atlas-parts';
import {TrailRun,blocked,cameraReach,elevation,type TrailProgress} from './trail-route';
import {moduleModel,roseSetting,trailLandscape} from './trail-world';

export function playTrail(canvas:HTMLCanvasElement,r:Recipe,report:(label:string)=>void,muted:()=>boolean,custom?:T.Group,progress?:TrailProgress,pixel=()=>!!r.pixel,pieces:(T.Group|undefined)[]=[]){
  const run=new TrailRun({...r}),scene=new T.Scene();
  progress?.restore(run);
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  if(r.pixel){canvas.style.imageRendering='pixelated';renderer.setSize(320,180,false);}
  const camera=new T.PerspectiveCamera(58,16/9,.05,162);
  const sky=new T.Color({forest:'#264f68',snow:'#436689',desert:'#704066',dusk:'#182d56'}[r.theme]);
  scene.background=sky;
  scene.fog=new T.FogExp2(sky,.018);
  const ambient=new T.HemisphereLight('#c6e2ff','#856d91',1.28);
  const moon=new T.DirectionalLight('#9ecaff',1.45);
  moon.position.set(3,6,-4);scene.add(ambient,moon,trailLandscape(r));
  const [driver,tree,treasure]=catalog(r);
  const pilot=custom??pieces[0]??model(r,driver.model);
  scene.add(pilot);
  const first=firstPlay(r,scene,pilot,camera,[]);
  const lamp=new T.PointLight('#ffc370',19,9);
  scene.add(lamp);
  const ferry=moduleModel(true);ferry.position.set(0,0,45);scene.add(ferry);
  for(const [x,z,s] of layout(r).decor){
    const tower=pieces[1]?.clone()??model(r,tree.model);tower.scale.setScalar(s);tower.position.set(x,elevation(x),z);scene.add(tower);
  }
  for(const side of [-1,1]){
    const pool=new T.PointLight(side>0?'#2ff4ff':'#946aff',39,12);
    pool.position.set(side*3,1.4,side*7);scene.add(pool);
    const entrance=new T.PointLight('#ff973c',31,10);
    entrance.position.set(0,2.6,side*16);scene.add(entrance);
  }
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const mill=new T.Group(),crank=run.sites[2];
  mill.position.set(crank.x,4.65,crank.z-1.25);
  for(let i=0;i<4;i++){
    const blade=new T.Group();blade.rotation.z=i*Math.PI/2;
    const arm=new T.Mesh(new T.BoxGeometry(.14,2.1,.16),new T.MeshStandardMaterial({color:'#995131'}));
    arm.position.y=1.05;
    const sail=new T.Mesh(new T.BoxGeometry(.45,1.4,.09),new T.MeshBasicMaterial({color:'#ffbf58'}));
    sail.position.set(.13,1.44,.11);blade.add(arm,sail);mill.add(blade);
  }
  mill.add(new T.Mesh(new T.SphereGeometry(.32,10,8),new T.MeshStandardMaterial({color:'#e19f58'})));
  scene.add(mill);
  const relay=moduleModel(false);
  const nearTint=new T.Color('#42f1ff'),farTint=new T.Color('#fbff75');
  const posts=run.sites.map(({x,z},i)=>{
    const item=pieces[2]?.clone()??model(r,treasure.model);
    item.position.set(x,elevation(x),z);item.scale.setScalar(1.2);
    for(const {top,bottom,h,y,ink} of roseSetting){
      const cut=new T.Mesh(new T.CylinderGeometry(top,bottom,h,8),new T.MeshBasicMaterial({color:ink}));
      cut.position.y=y;item.add(cut);
    }
    const post=i?relay.clone():relay;
    const postX=x+(x<0?-1.6:1.6);
    post.position.set(postX,elevation(postX),z);
    const marker=new T.Group();
    const tint=new T.MeshBasicMaterial({color:nearTint});
    for(const back of [true,false]){
      const shell=new T.Mesh(new T.OctahedronGeometry(back ? .394 : .28),back?new T.MeshBasicMaterial({color:'#071127',side:T.BackSide}):tint);
      shell.scale.y=1.5;marker.add(shell);
    }
    marker.position.set(x,elevation(x)+2.65,z);
    const ring=new T.Mesh(new T.RingGeometry(1.2,1.32,32),new T.MeshBasicMaterial({color:'#ffda75'}));
    ring.rotation.x=-Math.PI/2;ring.position.set(x,elevation(x)+.18,z);
    scene.add(ring,post,item,marker);
    return {item,post,ring,marker,tint};
  });
  const lit=new T.PointLight('#ffb050',45,12);scene.add(lit);
  type Sound=keyof typeof effects|'relay';
  const sounds=new Map<Sound,HTMLAudioElement>();
  function sound(key:Sound){
    if(muted())return;
    let clip=sounds.get(key);
    if(!clip){
      const bytes=key==='relay'?nightCue(key):new Uint8Array(effects[key]);
      clip=new Audio(URL.createObjectURL(new Blob([bytes],{type:'audio/wav'})));
      clip.volume=.36;sounds.set(key,clip);
    }
    clip.currentTime=0;void clip.play().catch(()=>{});
  }
  const events=new AbortController(),options={signal:events.signal};
  const keys=new Set<string>(),pressed=new Set<string>();
  const axis=(a:string,b:string)=>Number(keys.has(a))-Number(keys.has(b));
  canvas.addEventListener('keydown',e=>{
    if(!['KeyW','KeyA','KeyS','KeyD','KeyE','KeyR','ArrowLeft','ArrowRight','Space'].includes(e.code))return;
    e.preventDefault();e.stopPropagation();keys.add(e.code);if(!e.repeat)pressed.add(e.code);
  },options);
  canvas.addEventListener('keyup',e=>keys.delete(e.code),options);
  const clear=()=>{pressed.clear();keys.clear();};
  canvas.addEventListener('blur',clear,options);window.addEventListener('blur',clear,options);
  let frame=0,status='',last=performance.now(),activeLast=true;
  const target=new T.Vector3();
  function draw(now:number){
    const retro=pixel(),changed=retro!==!!run.recipe.pixel;
    if(changed){
      canvas.style.imageRendering=retro?'pixelated':'';
      renderer.setSize(retro?320:960,retro?180:540,false);
      run.recipe.pixel=retro;
      progress?.checkpoint(run);
    }
    const active=document.activeElement===canvas&&!document.hidden&&document.hasFocus();
    const dt=active&&activeLast?Math.min(.05,(now-last)/1000):0;
    last=now;
    if(!active&&!activeLast&&!changed){frame=requestAnimationFrame(draw);return;}
    activeLast=active;
    if(active){
      if(pressed.has('KeyR')){run.reset();first.clear();progress?.checkpoint(run);}
      const jump=pressed.has('Space')&&run.y<=0;if(jump)sound('jump');
      run.move(dt,axis('KeyD','KeyA'),axis('KeyS','KeyW'),axis('ArrowLeft','ArrowRight'),jump);
      if(pressed.has('KeyE')){
        const jobs=run.jobs;
        if(run.interact()){
          sound(run.atDock?'pulse':run.jobs>jobs?'relay':'pickup');
          progress?.checkpoint(run);
        }
      }
    }
    pressed.clear();
    const {x,z,yaw}=run,base=elevation(x);
    const label=(run.crossed?'Complete · ':!active?'Click to play · ':'')+run.count+' / '+r.count+' · '+run.jobs+' of 3 repairs · '+run.hint();
    if(label!==status){status=label;report(label);}
    pilot.position.set(x,base+run.y,z);pilot.rotation.set(0,yaw,0);
    lamp.position.set(.48,1.7,-.78).applyEuler(pilot.rotation).add(pilot.position);
    const depth=Math.min(1,Math.max(0,(17-Math.abs(z))*.28))*Number(Math.abs(x)<9);
    ambient.intensity=(run.flags&1?1.8:1.28)-.91*depth;
    moon.intensity=1.45-depth*1.31;
    // Mark only visible targets. An outlined silhouette is legible against
    // both warm lamp glass and dark rock, even at thumbnail size.
    let nearest=Infinity,focus=40;
    let closest:typeof posts[number]|undefined;
    const high=run.tide>=4;
    posts[1].ring.material.color.set(high?'#397aff':'#52ffba');
    posts[1].ring.position.y=(high ? .72 : .18)+(reduced.matches?0:.05*Math.sin(run.elapsed*3));
    mill.rotation.z=run.flags&4?reduced.matches?Math.PI/4:-run.elapsed*.85:0;
    for(const [i,{item,post,ring,marker}] of posts.entries()){
      const ready=Boolean(run.flags&1<<i);
      item.visible=ring.visible=!ready;
      const dx=item.position.x-x,dz=item.position.z-z,dist=run.distance(i);
      marker.visible=!ready&&dist<40&&dx*Math.sin(yaw)+dz*Math.cos(yaw)<0&&
        !((i===3||i===4)&&Math.abs(z)>=15&&item.position.z*z<0);
      for(let step=.3;marker.visible&&step<dist;step+=.3){
        if(blocked(x+step*dx/dist,z+step*dz/dist))marker.visible=false;
      }
      posts[i].tint.color.copy(nearTint);
      marker.scale.setScalar(.75);
      if(marker.visible&&dist<focus){focus=dist;closest=posts[i];}
      if(ready&&run.distance(i)<nearest){nearest=run.distance(i);lit.position.copy(post.position);lit.position.y+=2.75;}
    }
    if(closest){
      // Keep the nearest distant goal readable from the dock. At close
      // range cyan separates the objective from warm lights in the cave.
      closest.marker.scale.setScalar(Math.max(1.25,focus*.094));
      closest.tint.color.lerp(farTint,T.MathUtils.clamp((focus-14)/12,0,1));
    }
    lit.visible=nearest<15;
    ferry.position.x=run.crossed?reduced.matches?8:Math.sin(run.elapsed*.24)*16:0;
    const d=cameraReach(x,z,yaw);
    camera.position.set(0,1.68+d*.154,d).applyEuler(pilot.rotation).add(pilot.position);
    camera.lookAt(target.set(0,1,-4).applyEuler(pilot.rotation).add(pilot.position));
    pilot.visible=d>1.15;
    const steer=axis('KeyD','KeyA');
    first.draw(dt,!!(steer||axis('KeyS','KeyW')),steer,false,false,reduced.matches);
    renderer.render(scene,camera);
    frame=requestAnimationFrame(draw);
  }
  frame=requestAnimationFrame(draw);
  return ()=>{
    cancelAnimationFrame(frame);events.abort();
    sounds.forEach(clip=>{clip.pause();URL.revokeObjectURL(clip.src);});
    if(custom)scene.remove(custom);
    dispose(scene);renderer.dispose();renderer.forceContextLoss();
  };
}
