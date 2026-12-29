import {drawPilot,firstHorizon,starGlint} from './first-platform';
import {firstPlay} from './first-play';
import {opening,expansion,openingHeading,type PlayPhase} from './foundation';
import {actionStage} from './action-stage';
import {overheadStage} from './overhead-stage';
import {platformStage} from './platform-stage';
import {stageModel} from './stage-model';
import {stageCue} from './stage-effects';
import type {Stage} from './stage';
import {playTrail} from './trail-play';
import type {TrailProgress} from './trail-route';
import {scenarioColors} from './scenario-world';
import {backdrop,terrain,sky as makeSky,scenery,effects} from './foundation-world';
import * as T from 'three';
import {playDepth} from './depth/play';
import {playAtlas} from './atlas-play';
import {atlas,extent,wayfinding,layout,catalog,palettes,type Recipe} from './foundation';
export {loadWorld} from './foundation-art';
import {loadWorld,model,sprite,dispose} from './foundation-art';

// The live preview interprets the same bounded scene plan as the Godot exporter.
// It never evaluates source files, including scripts in an attached project.
export function play(canvas:HTMLCanvasElement,r:Recipe,report:(label:string,phase?:PlayPhase)=>void,muted:()=>boolean,customPilot?:T.Group,world?:Awaited<ReturnType<typeof loadWorld>>,progress?:TrailProgress,pixel=()=>!!r.pixel,pieces:(T.Group|undefined)[]=[],custom:Record<string,Uint8Array>={}){
  if(r.scenario==='trail')return playTrail(canvas,r,report,muted,customPilot,progress,pixel,pieces);
  if(r.mode==='depth')return playDepth(canvas,r,report,muted,pixel,custom);
  if(atlas(r))return playAtlas(canvas,r,report,muted,pixel,custom);
  const recipe=r,act=expansion(r),spawnYaw=openingHeading(r);
  r=opening(recipe);
  const flat=r.mode==='platform',sim=r.mode==='sim',shoot=r.mode==='shooter',over=sim||r.mode==='rpg';
  const {land:span,edge,width,overhead}=extent(r),guide=wayfinding(recipe,!!customPilot);
  const {pads,decor}=layout(r),names=catalog(r).map(x=>x.model);
  const [,sky,land]=palettes[r.theme];
  const rally=r.scenario==='rally',lotus=r.scenario==='lotus',umbra=r.scenario==='umbra';
  const flight=r.scenario==='airmail',clock=r.scenario==='clock',bugs=r.scenario==='swarm';
  const harbor=r.scenario==='harbor',reactor=r.scenario==='reactor';
  const ordered=flight||harbor,post=r.scenario==='post',rescue=lotus||r.scenario==='spirit';
  const range=bugs?14:umbra||reactor?8:Infinity;
  const touch=matchMedia('(max-width:820px),(pointer:coarse)');
  const deliveryRings:T.Mesh[]=[];
  const scene=new T.Scene();
  const camera=over?new T.OrthographicCamera(-overhead*8/9,overhead*8/9,overhead/2,-overhead/2,.1,150):new T.PerspectiveCamera(58,16/9,.05,120);
  const ctx=flat?canvas.getContext('2d'):null;
  const renderer=flat?null:new T.WebGLRenderer({canvas,antialias:true});
  const sounds=new Map<string,HTMLAudioElement>();
  function sound(cue:keyof typeof effects|'bonus'){
    if(muted())return;
    let clip=sounds.get(cue);
    if(!clip){
      clip=new Audio(URL.createObjectURL(new Blob([new Uint8Array(cue==='bonus'?stageCue(act!):effects[cue])],{type:'audio/wav'})));
      clip.volume=.38;sounds.set(cue,clip);
    }
    clip.currentTime=0;void clip.play().catch(()=>{});
  }
  let retro=pixel();
  function resize(){
    canvas.style.imageRendering=retro?'pixelated':'';
    const scale=retro?1/3:1;
    if(renderer)renderer.setSize(960*scale,540*scale,false);
    if(ctx){canvas.width=960*scale;canvas.height=540*scale;ctx.scale(scale,scale);ctx.imageSmoothingEnabled=!retro;}
  }
  resize();
  function groundMap(){
    const map=terrain({...recipe,pixel:retro}),texture=new T.DataTexture(map.data,map.size,map.size);
    texture.colorSpace=T.SRGBColorSpace;texture.flipY=true;texture.needsUpdate=true;
    if(!retro){texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;}
    return texture;
  }
  let groundMaterial:T.MeshStandardMaterial|undefined;
  const urls:string[]=[],sprites:HTMLImageElement[]=[],goals:T.Group[]=[],buildings:T.Group[]=[];
  let pilot:T.Group;
  let first:ReturnType<typeof firstPlay>|undefined;
  if(flat){
    for(const {model:name,role} of catalog(r)){
      const img=new Image(),bytes=custom['assets/'+role+'.png'];
      if(bytes){img.src=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'image/png'}));urls.push(img.src);}
      else img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(sprite(r,name));
      sprites.push(img);
    }
    const bg=new Image();bg.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(act?firstHorizon(backdrop(r),clock,pads):backdrop(r));sprites.push(bg);
  }else{
    scene.background=world?new T.Color(0x628199):makeSky(r);
    if(r.v===1)scene.fog=new T.Fog(sky,14,59);
    else if(!over&&!world)scene.fog=new T.Fog(r.scenario?scenarioColors(r)[0]:sky,24,85);
    renderer!.shadowMap.enabled=true;
    renderer!.shadowMap.type=T.PCFShadowMap;
    const sun=new T.DirectionalLight(lotus||umbra?0xeff5ff:0xffeed4,world?2.15:2.25);
    sun.position.set(-10,18,6).multiplyScalar(r.v===2?3:1);sun.castShadow=true;
    const resolution=r.v===2?2048:1024,bound=r.v===2?44:24;
    sun.shadow.mapSize.set(resolution,resolution);
    Object.assign(sun.shadow.camera,{left:-bound,right:bound,bottom:-bound,top:bound,far:r.v===2?140:500});
    sun.shadow.normalBias=.025;
    sun.shadow.bias=-.0003;
    scene.add(new T.HemisphereLight(0xffffff,0xbfafbb,1.8),sun);
    groundMaterial=new T.MeshStandardMaterial({map:groundMap(),roughness:1});
    const ground=new T.Mesh(new T.BoxGeometry(span,.5,span),groundMaterial);
    scene.add(world?.stage??scenery(recipe));
    ground.receiveShadow=true;ground.position.y=-.25;scene.add(ground);
    const templates=new Map<number,T.Group>();
    const add=(i:number,x:number,z:number,s=1)=>{
      if(!templates.has(i))templates.set(i,i===0&&customPilot?customPilot:pieces[i]??world?.models[i]??model(r,names[i]));
      const m=i===0?templates.get(i)!:templates.get(i)!.clone();
      m.traverse(o=>o.castShadow=true);m.position.set(x,0,z);
      m.scale.setScalar(s*(i===0?guide.pilot:i===2?guide.goal:1));
      if(i===2&&guide.marker){
        // Keep beacons attached to each goal so collecting it removes both.
        for(const [size,color] of [[.257,0x182640],[.177,0xfffb9f]]){
          const diamond=new T.Mesh(new T.OctahedronGeometry(size),new T.MeshBasicMaterial({color,side:size>.2?T.BackSide:T.FrontSide}));
          diamond.name='Guide';diamond.position.y=guide.beacon;
          diamond.scale.y=1.54;m.add(diamond);
        }
        const ring=new T.Mesh(new T.RingGeometry(post?.86:.93,1,48),new T.MeshBasicMaterial({color:0xfffb9f}));
        ring.name='Guide';ring.position.y=.04;ring.rotation.x=-Math.PI/2;m.add(ring);
        // Every address remains available. Outline just the nearest one.
        if(post){
          const edge=new T.Mesh(new T.RingGeometry(.8,1.06,48),new T.MeshBasicMaterial({color:0x462832}));
          edge.position.z=-.01;ring.add(edge);deliveryRings.push(ring);
        }
      }
      scene.add(m);return m;
    };
    for(const [x,z,s] of decor)add(1,x,z,s);
    for(const [x,z] of pads){
      goals.push(add(2,x,z));
      if(sim){const b=add(1,x,z);b.visible=false;buildings.push(b);}
    }
    pilot=add(0,0,0);pilot.visible=!shoot;
    if(act)first=firstPlay(recipe,scene,pilot,camera,goals);
    if(over){if(r.v===2)camera.position.set(0,42,43);else camera.position.set(0,32,14);camera.lookAt(0,0,0);}
  }
  const keys=new Set<string>(),pressed=new Set<string>(),done=new Set<number>();
  const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x));
  let facing=1,stride=0;
  let letters=2,follower=-1,leap=0,notice=0;
  let frame=0,last=performance.now(),yaw=0,x=0,z=0,y=0,dy=0,grounded=true,remaining=0,status='';
  function reset(){
    first?.clear();facing=1;stride=0;
    yaw=dy=0;z=post||rescue?6:0;x=flat?40:0;y=flat?464:0;grounded=true;remaining=r.seconds;done.clear();
    letters=2;follower=-1;leap=notice=0;
    if(spawnYaw!==undefined)pilot.rotation.y=spawnYaw;
    else if(lotus)pilot.rotation.y=0;
    goals.forEach((g,i)=>{
      if(lotus)for(const child of g.children)if(child.name==='Guide')child.visible=true;
      g.visible=!ordered||i===0;
      g.position.set(pads[i][0],0,pads[i][1]);
    });buildings.forEach(b=>b.visible=false);
  }
  reset();
  const axis=(a:string,b:string)=>Number(keys.has(a))-Number(keys.has(b));
  function step(dt:number){
    if(pressed.has('KeyR'))reset();
    if(remaining<=0||done.size===r.count)return;
    if(pressed.has('Space')){
      if(shoot)sound('pulse');
      else if(flat?grounded:!flight&&r.mode==='adventure'&&y<=0)sound('jump');
    }
    const dx=axis('KeyD','KeyA'),dz=axis('KeyS','KeyW');
    if(flat){
      x=clamp(x+dt*dx*r.speed*52,18,width-18);
      if(grounded&&(clock||pressed.has('Space')))dy=clock&&keys.has('Space')?-475:-660;
      const foot=y+22;
      dy+=1150*dt;y+=dy*dt;
      let floor=486;
      for(const [px,py] of pads)if(Math.abs(px-x)<68&&foot<=py)floor=Math.min(floor,py);
      grounded=y+22>=floor&&dy>=0;
      if(grounded){y=floor-22;dy=0;}
    }else{
      if(shoot||rally)remaining-=dt;
      notice=Math.max(0,notice-dt);
      if(lotus){
        leap=Math.max(0,leap-dt);
        if((dx||dz)&&pressed.has('Space')&&!leap&&follower<0){notice=0;leap=1.15;sound('jump');}
      }
      if(!over)yaw+=2*dt*axis('ArrowLeft','ArrowRight');
      const amount=dt*r.speed*(leap>.79?2:1)*(flight&&keys.has('Space')?1.85:1)/Math.max(1,Math.hypot(dx,dz));
      x=clamp(x+amount*(dx*Math.cos(yaw)+dz*Math.sin(yaw)),-edge,edge);
      z=clamp(z+amount*(dz*Math.cos(yaw)-dx*Math.sin(yaw)),-edge,edge);
      if(r.mode==='adventure'&&!flight){
        if(y<=0&&pressed.has('Space'))dy=7;
        dy-=18*dt;y=Math.max(0,y+dt*dy);
      }
    }
    if(post&&letters===0){
      if(Math.hypot(x,z)<3){letters=2;sound('pulse');}
      return;
    }
    if(follower>=0){
      const friend=goals[follower];
      friend.position.set(x+1.8,0,z+1.2);
      if(Math.hypot(x,z)<3){
        done.add(follower);friend.visible=false;follower=-1;sound('pickup');
      }
      return;
    }
    const before=done.size;
    for(const [i,[base,pz]] of pads.entries()){
      if(done.has(i)||ordered&&i!==done.size)continue;
      const px=bugs?base+2.4*Math.sin(remaining*1.5+i):base;
      if(bugs)goals[i].position.x=px;
      const a=px-x,b=pz-z;
      const hit=flat?Math.hypot(a,pz-52-y)<38:shoot?
        pressed.has('Space')&&Math.hypot(a,b)<=range&&a*Math.sin(yaw)+b*Math.cos(yaw)<0&&Math.abs(a*Math.cos(yaw)-b*Math.sin(yaw))<.62:
        over?Math.hypot(a,b)<2.2&&pressed.has('KeyE'):Math.hypot(a,b,y)<(flight?2.9:1.5);
      if(hit){
        if(rescue){
          follower=i;notice=leap=0;
          if(lotus)for(const child of goals[i].children)if(child.name==='Guide')child.visible=false;
          sound('pulse');break;
        }
        if(rally)remaining+=8;
        if(umbra)notice=0;
        if(post)letters--;
        sound('pickup');done.add(i);
        if(!flat)goals[i].visible=false;
        if(sim)buildings[i].visible=true;
        if(ordered&&done.size<r.count)goals[done.size].visible=true;
        break;
      }
    }
    if(umbra&&pressed.has('Space')&&before===done.size){remaining=Math.max(0,remaining-3);notice=1.25;}
    if(lotus&&pressed.has('KeyE')&&follower<0)notice=1.25;
  }
  function guidance(){
    if(r.v===1||flat||done.size===r.count||remaining<=0)return '';
    let distance=Infinity,heading=0,aimed=Infinity,nearest=-1;
    const home=follower>=0||post&&letters===0;
    for(const [i,[baseX,baseZ]] of pads.entries()){
      if(done.has(i)||ordered&&i!==done.size)continue;
      if(rally&&!done.size&&i!==0)continue;
      const px=home?0:bugs?goals[i].position.x:baseX,pz=home?0:baseZ;
      // Avoid a one-ulp bias between tied integer offsets at spawn.
      const d=spawnYaw===undefined?Math.hypot(px-x,pz-z):Math.sqrt((px-x)**2+(pz-z)**2);
      if(shoot&&(px-x)*Math.sin(yaw)+(pz-z)*Math.cos(yaw)<0&&Math.abs((px-x)*Math.cos(yaw)-(pz-z)*Math.sin(yaw))<.62)aimed=Math.min(aimed,d);
      if(d<distance){distance=d;heading=Math.atan2(px-x,z-pz)+yaw;nearest=i;}
    }
    if(post)deliveryRings.forEach((ring,i)=>ring.visible=!home&&i===nearest);
    const miss=umbra&&notice?' · Miss −3s':'';
    if(reactor){
      if(aimed<=range)return ' · SHOOT · '+(touch.matches?'Fire':'Space')+' · '+Math.ceil(aimed)+' m';
      if(distance<=range)return ' · Aim '+(Math.sin(heading)<0?'←':'→');
      if(Number.isFinite(aimed))return ' · '+Math.ceil(aimed)+' m · Move within '+range+' m';
    }
    if(shoot&&r.scenario&&Number.isFinite(aimed)&&(aimed<=range||!umbra||distance>range))
      return miss+' · '+(aimed<=range?(umbra?'SHOOT · Space':'SHOOT'):'Approach')+' · '+Math.ceil(aimed)+' m';
    if(umbra&&distance<=range)return miss+' · Aim '+(Math.sin(heading)<0?'left':'right')+' · '+Math.ceil(distance)+' m';
    if(over&&!home&&distance<2.2){
      if(harbor||post)return ' · '+(touch.matches?'Interact':'E')+(harbor?' to build a beacon':' to deliver');
      return touch.matches?' · Interact':' · Press E';
    }
    const bearing=(Math.round(heading*4/Math.PI)%8+8)%8;
    const direction=['↑','↗','→','↘','↓','↙','←','↖'][bearing];
    const hint=home?(post?'Refill at post office':lotus?'Walk to lotus':'Lead home'):
      post?letters+' mail · Nearest':harbor&&!done.size?(touch.matches?'Interact to build':'WASD · E to build'):
      lotus?(notice?'Move closer':leap?'Charging':'Leap ready'):shoot&&distance<=range?'In range':'';
    // The next pickup can be completely behind the third-person camera.
    const turn=r.mode==='adventure'&&!r.scenario&&done.size>0&&bearing>=2&&bearing<=6
      ?(bearing<=4?' · Turn right':' · Turn left'):'';
    return miss+(hint?' · '+hint:'')+turn+' · '+direction+' '+Math.ceil(distance)+' m';
  }
  let stage:Stage|undefined,prop:T.Group|undefined;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function clearStage(){
    stage?.dispose();stage=undefined;
    if(prop){prop.removeFromParent();dispose(prop);prop=undefined;}
  }
  function enterStage(){
    first?.clear();
    if(ctx)return platformStage(recipe,ctx,sprites,sound,reduced.matches);
    for(const item of [...goals,...buildings])item.visible=false;
    prop=stageModel(recipe);
    const launch=over?overheadStage:actionStage;
    return launch({recipe,scene,camera,pilot,goals,buildings,pads,prop,sound,reduced:reduced.matches});
  }
  let painted=false,wasActive=false;
  function draw(now:number){
    const style=pixel();
    if(style!==retro){
      retro=style;resize();painted=false;
      if(groundMaterial){
        groundMaterial.map?.dispose();
        groundMaterial.map=groundMap();
      }
    }
    const active=document.activeElement===canvas&&!document.hidden&&document.hasFocus();
    if(!active&&!wasActive&&painted){
      last=now;frame=requestAnimationFrame(draw);return;
    }
    wasActive=active;painted=sprites.every(s=>s.complete);
    const dt=active?Math.max(0,Math.min(.035,(now-last)/1000)):0;
    if(active&&pressed.has('KeyR')&&stage)clearStage();
    if(active&&act&&!stage&&done.size===r.count&&pressed.has('KeyE')&&!pressed.has('KeyR')){
      stage=enterStage();
      pressed.clear();keys.clear();
    }
    if(stage){
      const label=stage.step(dt,keys,pressed);
      last=now;pressed.clear();
      if(label!==status){report(label,stage.canReplay?.()?'replay':'second');status=label;}
      if(renderer)renderer.render(scene,camera);
      frame=requestAnimationFrame(draw);
      return;
    }
    const firing=active&&pressed.has('Space');
    if(active)step(dt);
    last=now;pressed.clear();
    const label=(done.size===r.count?'Complete · ':remaining<=0?'Time up · ':!active?(touch.matches?'Tap to play · ':'Click to play · '):'')+done.size+' / '+r.count+(shoot||rally?' · '+Math.max(0,Math.ceil(remaining))+'s':'')+guidance()+
      (done.size===r.count&&act?(touch.matches?' · Next stage':' · E for next stage'):'')+
      (done.size===r.count||remaining<=0?(touch.matches?' · Reset to restart':' · R to restart'):'');
    if(label!==status){report(label,done.size===r.count&&act?'advance':'opening');status=label;}
    if(ctx){
      ctx.fillStyle=sky;ctx.fillRect(0,0,960,540);ctx.fillStyle=land;ctx.fillRect(0,486,960,54);
      const drawSprite=(i:number,a:number,b:number)=>{if(sprites[i].naturalWidth)ctx.drawImage(sprites[i],a,b);};
      ctx.save();ctx.translate(-clamp(x-400,0,width-960),0);
      drawSprite(3,0,0);
      pads.forEach(([px,py],i)=>{
        drawSprite(1,px-54,py);
        if(done.has(i))return;
        if(act==='star'&&i===0)starGlint(ctx,px,py-52);
        drawSprite(2,px-16,py-68);
      });
      if(act&&!r.swaps?.pilot&&names[0]!=='Runner'){
        const direction=axis('KeyD','KeyA');
        if(direction)facing=direction;
        const running=!!direction&&grounded&&!reduced.matches;
        if(running)stride+=dt*15;
        drawPilot(ctx,sprites[0],x,y,names[0]==='Finch',running?1:0,running?Math.sin(stride):0,facing,
          reduced.matches?0:clamp(dy/540,-1,1));
      }else drawSprite(0,x-18,y-22);
      ctx.restore();
    }else if(renderer){
      pilot.position.set(x,flight?2.7:leap>.79?1.5*Math.sin((1.15-leap)*Math.PI/.36):y,z);
      if(first)pilot.rotation.set(0,pilot.rotation.y,0);
      if(!over)pilot.rotation.y=yaw;
      else if(axis('KeyD','KeyA')||axis('KeyS','KeyW'))pilot.rotation.y=Math.atan2(-axis('KeyD','KeyA'),-axis('KeyS','KeyW'));
      if(over&&r.v===2)camera.position.z=43+z*.35;
      if(shoot){
        camera.position.set(x,r.scenario?1:.55,z);camera.rotation.y=yaw;goals.forEach(g=>g.rotation.y=yaw);
      }else if(!over){
        if(flight)goals.forEach(g=>g.rotation.y=yaw);
        camera.position.set(flight?0:.65,flight?3.8:3,flight?7:5).applyEuler(pilot.rotation).add(pilot.position);
        camera.lookAt(new T.Vector3(0,.7,-3).applyEuler(pilot.rotation).add(pilot.position));
      }
      const steer=axis('KeyD','KeyA'),moving=!!(steer||axis('KeyS','KeyW'));
      first?.draw(dt,moving&&remaining>0&&done.size<r.count,steer,keys.has('Space'),firing,reduced.matches);
      renderer.render(scene,camera);
    }
    frame=requestAnimationFrame(draw);
  }
  const events=new AbortController(),options={signal:events.signal};
  canvas.addEventListener('keydown',e=>{
    if(!['KeyA','KeyD','KeyW','KeyS','KeyE','KeyR','Space','ArrowLeft','ArrowRight'].includes(e.code))return;
    e.preventDefault();e.stopPropagation();keys.add(e.code);if(!e.repeat)pressed.add(e.code);
  },options);
  const clear=()=>{keys.clear();pressed.clear();};
  canvas.addEventListener('keyup',e=>keys.delete(e.code),options);
  canvas.addEventListener('blur',clear,options);window.addEventListener('blur',clear,options);
  frame=requestAnimationFrame(draw);
  return ()=>{cancelAnimationFrame(frame);events.abort();clearStage();
    sounds.forEach(clip=>{clip.pause();URL.revokeObjectURL(clip.src);});
    if(scene.background instanceof T.Texture)scene.background.dispose();
    urls.forEach(url=>URL.revokeObjectURL(url));
    if(customPilot)scene.remove(customPilot);
    dispose(scene);scene.traverse(o=>{if(o instanceof T.DirectionalLight)o.dispose();});renderer?.dispose();renderer?.forceContextLoss();};
}
