import {backdrop,terrain,sky as makeSky,scenery,effects} from './foundation-world';
import * as T from 'three';
import {layout,catalog,palettes,type Recipe} from './foundation';
import {model,sprite,dispose} from './foundation-art';

// The live preview interprets the same bounded scene plan as the Godot exporter.
// It never evaluates source files, including scripts in an attached project.
export function play(canvas:HTMLCanvasElement,r:Recipe,report:(label:string)=>void,muted:()=>boolean,customPilot?:T.Group){
  const flat=r.mode==='platform',sim=r.mode==='sim',shoot=r.mode==='shooter',over=sim||r.mode==='rpg';
  const {pads,decor}=layout(r),names=catalog(r).map(x=>x.model);
  const [,sky,land]=palettes[r.theme];
  const scene=new T.Scene();
  const camera=over?new T.OrthographicCamera(-31*8/9,31*8/9,15.5,-15.5,.1,100):new T.PerspectiveCamera(58,16/9,.05,120);
  const ctx=flat?canvas.getContext('2d'):null;
  const renderer=flat?null:new T.WebGLRenderer({canvas,antialias:!r.pixel});
  const sounds=new Map<string,HTMLAudioElement>();
  function sound(cue:keyof typeof effects){
    if(muted())return;
    let clip=sounds.get(cue);
    if(!clip){
      clip=new Audio(URL.createObjectURL(new Blob([new Uint8Array(effects[cue])],{type:'audio/wav'})));
      clip.volume=.38;sounds.set(cue,clip);
    }
    clip.currentTime=0;void clip.play().catch(()=>{});
  }
  if(r.pixel){
    canvas.style.imageRendering='pixelated';
    if(renderer)renderer.setSize(320,180,false);
    if(ctx){canvas.width=320;canvas.height=180;ctx.scale(1/3,1/3);ctx.imageSmoothingEnabled=false;}
  }
  const sprites:HTMLImageElement[]=[],goals:T.Group[]=[],buildings:T.Group[]=[];
  let pilot:T.Group;
  if(flat){
    for(const name of names){
      const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(sprite(r,name));sprites.push(img);
    }
    const bg=new Image();bg.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(backdrop(r));sprites.push(bg);
  }else{
    scene.background=makeSky(r);
    scene.fog=new T.Fog(sky,14,59);
    renderer!.shadowMap.enabled=true;
    renderer!.shadowMap.type=T.PCFShadowMap;
    const sun=new T.DirectionalLight(0xffeed4,2.25);
    sun.position.set(-10,18,6);sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-24,right:24,bottom:-24,top:24});
    sun.shadow.normalBias=.025;
    sun.shadow.bias=-.0003;
    scene.add(new T.HemisphereLight(0xffffff,0xbfafbb,1.8),sun);
    const map=terrain(r),texture=new T.DataTexture(map.data,map.size,map.size);
    texture.colorSpace=T.SRGBColorSpace;texture.flipY=true;texture.needsUpdate=true;
    if(!r.pixel){texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;}
    const ground=new T.Mesh(new T.BoxGeometry(38,.5,38),new T.MeshStandardMaterial({map:texture,roughness:1}));
    scene.add(scenery(r));
    ground.receiveShadow=true;ground.position.y=-.25;scene.add(ground);
    const add=(i:number,x:number,z:number,s=1)=>{
      const m=i===0&&customPilot?customPilot:model(r,names[i]);m.traverse(o=>o.castShadow=true);m.position.set(x,0,z);m.scale.setScalar(s);scene.add(m);return m;
    };
    for(const [x,z,s] of decor)add(1,x,z,s);
    for(const [x,z] of pads){
      goals.push(add(2,x,z));
      if(sim){const b=add(1,x,z);b.visible=false;buildings.push(b);}
    }
    pilot=add(0,0,0);pilot.visible=!shoot;
    if(over){camera.position.set(0,32,14);camera.lookAt(0,0,0);}
  }
  const keys=new Set<string>(),pressed=new Set<string>(),done=new Set<number>();
  const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x));
  let frame=0,last=performance.now(),yaw=0,x=0,z=0,y=0,dy=0,grounded=true,remaining=0,status='';
  function reset(){
    yaw=z=dy=0;x=flat?40:0;y=flat?464:0;grounded=true;remaining=r.seconds;done.clear();
    goals.forEach(g=>g.visible=true);buildings.forEach(b=>b.visible=false);
  }
  reset();
  const axis=(a:string,b:string)=>Number(keys.has(a))-Number(keys.has(b));
  function step(dt:number){
    if(pressed.has('KeyR'))reset();
    if(remaining<=0||done.size===r.count)return;
    if(pressed.has('Space')){
      if(shoot)sound('pulse');
      else if(flat?grounded:r.mode==='adventure'&&y<=0)sound('jump');
    }
    const dx=axis('KeyD','KeyA'),dz=axis('KeyS','KeyW');
    if(flat){
      x=clamp(x+dt*dx*r.speed*52,18,942);
      if(grounded&&pressed.has('Space'))dy=-660;
      const foot=y+22;
      dy+=1150*dt;y+=dy*dt;
      let floor=486;
      for(const [px,py] of pads)if(Math.abs(px-x)<68&&foot<=py)floor=Math.min(floor,py);
      grounded=y+22>=floor&&dy>=0;
      if(grounded){y=floor-22;dy=0;}
    }else{
      if(shoot)remaining-=dt;
      if(!over)yaw+=2*dt*axis('ArrowLeft','ArrowRight');
      const amount=dt*r.speed/Math.max(1,Math.hypot(dx,dz));
      x=clamp(x+amount*(dx*Math.cos(yaw)+dz*Math.sin(yaw)),-13,13);
      z=clamp(z+amount*(dz*Math.cos(yaw)-dx*Math.sin(yaw)),-13,13);
      if(r.mode==='adventure'){
        if(y<=0&&pressed.has('Space'))dy=7;
        dy-=18*dt;y=Math.max(0,y+dt*dy);
      }
    }
    for(const [i,[px,pz]] of pads.entries()){
      if(done.has(i))continue;
      const a=px-x,b=pz-z;
      const hit=flat?Math.hypot(a,pz-52-y)<38:shoot?
        pressed.has('Space')&&a*Math.sin(yaw)+b*Math.cos(yaw)<0&&Math.abs(a*Math.cos(yaw)-b*Math.sin(yaw))<.62:
        over?Math.hypot(a,b)<2.2&&pressed.has('KeyE'):Math.hypot(a,b,y)<1.5;
      if(hit){sound('pickup');done.add(i);if(!flat)goals[i].visible=false;if(sim)buildings[i].visible=true;break;}
    }
  }
  let painted=false,wasActive=false;
  function draw(now:number){
    const active=document.activeElement===canvas&&!document.hidden&&document.hasFocus();
    if(!active&&!wasActive&&painted){
      last=now;frame=requestAnimationFrame(draw);return;
    }
    wasActive=active;painted=sprites.every(s=>s.complete);
    if(active)step(Math.min(.035,(now-last)/1000));
    last=now;pressed.clear();
    const label=(done.size===r.count?'Complete · ':remaining<=0?'Time up · ':!active?'Click to play · ':'')+done.size+' / '+r.count+(shoot?' · '+Math.ceil(remaining)+'s':'');
    if(label!==status){report(label);status=label;}
    if(ctx){
      ctx.fillStyle=sky;ctx.fillRect(0,0,960,540);ctx.fillStyle=land;ctx.fillRect(0,486,960,54);
      const drawSprite=(i:number,a:number,b:number)=>{if(sprites[i].naturalWidth)ctx.drawImage(sprites[i],a,b);};
      drawSprite(3,0,0);
      pads.forEach(([px,py],i)=>{drawSprite(1,px-54,py);if(!done.has(i))drawSprite(2,px-16,py-68);});
      drawSprite(0,x-18,y-22);
    }else if(renderer){
      pilot.position.set(x,y,z);
      if(!over)pilot.rotation.y=yaw;
      else if(keys.size)pilot.rotation.y=Math.atan2(-axis('KeyD','KeyA'),-axis('KeyS','KeyW'));
      if(shoot){
        camera.position.set(x,.55,z);camera.rotation.y=yaw;goals.forEach(g=>g.rotation.y=yaw);
      }else if(!over){
        camera.position.set(.65,3,5).applyEuler(pilot.rotation).add(pilot.position);
        camera.lookAt(new T.Vector3(0,.7,-3).applyEuler(pilot.rotation).add(pilot.position));
      }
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
  return ()=>{cancelAnimationFrame(frame);events.abort();
    sounds.forEach(clip=>{clip.pause();URL.revokeObjectURL(clip.src);});
    if(scene.background instanceof T.Texture)scene.background.dispose();
    if(customPilot)scene.remove(customPilot);
    scene.traverse(o=>{if(o instanceof T.Mesh)o.material.map?.dispose();});
    dispose(scene);scene.traverse(o=>{if(o instanceof T.DirectionalLight)o.dispose();});renderer?.dispose();renderer?.forceContextLoss();};
}
