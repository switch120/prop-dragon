import type {Recipe} from '../foundation';
import {effects} from '../foundation-world';
import {depthArt} from './art';
import {Run,depthPlan,type Point,type Foe} from './game';

const gold='#ffdf82',sea='#63fff2',ink='#101629';
type Images=Record<string,HTMLImageElement>;

export function playDepth(canvas:HTMLCanvasElement,r:Recipe,report:(s:string)=>void,muted:()=>boolean,pixel=()=>!!r.pixel){
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const plan=depthPlan(r),ctx=canvas.getContext('2d')!;
  const images:Images={},sounds=new Map<string,HTMLAudioElement>(),urls:string[]=[];
  function source(data:Uint8Array,type:string){
    const url=URL.createObjectURL(new Blob([new Uint8Array(data)],{type}));
    urls.push(url);return url;
  }
  for(const [path,bytes] of Object.entries(depthArt(r))){
    const image=new Image();
    image.src=source(bytes,path.endsWith('.jpg')?'image/jpeg':'image/png');
    images[path.split('/')[1].split('.')[0]]=image;
  }
  const sound=(cue:keyof typeof effects)=>{
    if(muted())return;
    if(!sounds.has(cue))sounds.set(cue,new Audio(source(effects[cue],'audio/wav')));
    const clip=sounds.get(cue)!;
    clip.currentTime=0;clip.volume=.25;void clip.play().catch(()=>{});
  };
  const keys=new Set<string>(),taps=new Set<string>();
  let run=new Run(plan,sound),frame=0,last=0,lag=0,label='',ready=false;
  const ctrl=new AbortController(),options={signal:ctrl.signal};
  function clear(){keys.clear();taps.clear();last=lag=0;}
  window.addEventListener('blur',clear,options);
  canvas.addEventListener('blur',clear,options);
  document.addEventListener('visibilitychange',clear,options);
  canvas.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD','Space','KeyE','KeyR'].includes(e.code))return;
    e.preventDefault();e.stopPropagation();
    if(e.repeat)return;
    if(e.code==='KeyR'){clear();run=new Run(plan,sound);return;}
    keys.add(e.code);taps.add(e.code);
  },options);
  canvas.addEventListener('keyup',e=>keys.delete(e.code),options);
  const held=(...list:string[])=>+list.some(k=>keys.has(k)||taps.has(k));
  const buffer=document.createElement('canvas');
  buffer.width=320;buffer.height=180;
  function next(ms:number){
    if(ready){
      if(canvas===document.activeElement&&document.hasFocus()){
        lag+=last?Math.min(.1,(ms-last)/1000):0;
        while(lag>=1/60){
          run.tick(1/60,held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),held('KeyS','ArrowDown')-held('KeyW','ArrowUp'),!!held('Space'),!!held('KeyE'));
          lag-=1/60;taps.clear();
        }
      }
      draw(ctx,run,images,reduce.matches?0:run.clock,buffer,pixel());
      const status=(canvas!==document.activeElement&&!run.over?'Click to play · ':'')+run.label;
      if(label!==status)report(label=status);
    }
    last=ms;frame=requestAnimationFrame(next);
  }
  void Promise.all(Object.values(images).map(i=>i.decode())).then(()=>ready=true).catch(()=>{
    if(!ctrl.signal.aborted)report('Could not load game art. Reopen to try again.');
  });
  frame=requestAnimationFrame(next);
  return ()=>{
    cancelAnimationFrame(frame);ctrl.abort();
    for(const clip of sounds.values())clip.pause();
    for(const url of urls)URL.revokeObjectURL(url);
  };
}

function draw(c:CanvasRenderingContext2D,g:Run,images:Images,t:number,buffer:HTMLCanvasElement,pixel:boolean){
  const v=g.vault,h=g.hero;
  const x=(p:Point)=>p.x-g.scroll,y=(p:Point)=>v?124+.79*p.z:315+.416*p.z;
  const scale=(p:Point)=>.76+p.z*.00094;
  function oval(a:number,b:number,w:number,d:number,color:string,stroke=0){
    c.beginPath();c.ellipse(a,b,w,d,0,0,Math.PI*2);
    if(stroke){c.strokeStyle=color;c.lineWidth=stroke;c.stroke();}
    else{c.fillStyle=color;c.fill();}
  }
  function panel(a:number,b:number,w:number,d:number,color:string){
    c.fillStyle=color;c.beginPath();c.roundRect(a,b,w,d,Math.min(d/2,12));c.fill();
  }
  function label(s:string,a:number,b:number,size:number,color=gold){
    c.fillStyle=color;c.textAlign='center';c.font='bold '+size+'px system-ui';c.fillText(s,a,b);
  }
  function band(from:number,to:number,offset:number){
    const img=images.backdrop;
    for(let i=Math.floor(offset/960);i<=Math.floor(offset/960)+1;i++){
      c.save();c.translate(i*960-offset+(i%2?960:0),from);if(i%2)c.scale(-1,1);
      c.drawImage(img,0,img.height*from/540,img.width,img.height*(to-from)/540,0,0,961,to-from);
      c.restore();
    }
  }
  if(v)band(0,540,0);
  else{band(0,292,g.scroll*.26);band(292,540,g.scroll);}
  if(g.plan.tint||v&&g.stage){
    c.fillStyle=(g.plan.tint||'#4120aa')+'50';c.fillRect(0,0,960,540);
  }
  // Motes rise from the lava. Glints travel along the waterline.
  for(let i=0;i<36;i++){
    const a=(i*191+Math.sin(i+t)*9)%960;
    if(v)oval(a,540-(t*29+i*49)%530,1.6,2.6,'#ffaa5096');
    else oval(313+a*.4,239+i%43,3+2*Math.sin(i+t*4),1,'#fff8bfbb');
  }
  if(g.clear&&!g.over){
    if(v){oval(480,92,95,59,'#ffc24644');oval(480,132,78,15,gold,4);}
    panel(v?377:725,v?71:230,205,40,ink+'ee');
    label(v?'↑  Sun door':'Advance  →',v?480:827,v?99:258,22);
  }
  if(g.danger){
    const a=x(g.danger),b=y(g.danger),life=g.danger.life;
    if(v){
      oval(a,b,106,84,'#fb443976');oval(a,b,106,84,gold,3);oval(a,b,106*life,84*life,'white',3);
    }else{
      c.fillStyle='#f523437e';c.fillRect(0,b-37.44,960,74.88);
      c.fillStyle='white';
      for(const side of [-1,1])c.fillRect(0,b+side*37.44*life,960,3);
    }
    label(v?'Dodge!':'Leap!',a,b-83,23);
  }
  for(const f of g.foes)if(f.wind>0){
    const r=f.kind==='boss'?165:v?73:110;
    oval(x(f),y(f),r,r*(v?.79:.416),'#f9494388');
    oval(x(f),y(f),r,r*(v?.79:.416),'#fff2c7',3);
    label('!',x(f),y(f)-(v?78:152)*scale(f),30,'#fffed3');
  }
  const actors:{p:Point;f?:Foe;loot?:boolean}[]=[{p:h},...g.foes.map(f=>({p:f,f})),...g.loot.map(p=>({p,loot:true}))];
  for(const {p,f,loot} of actors.sort((a,b)=>a.p.z-b.p.z)){
    const a=x(p),b=y(p),s=scale(p),boss=f?.kind==='boss',tower=f?.kind==='spire';
    const action=f?f.strike>0:g.cool>(v?.14:g.combo===3?.36:.16);
    const asset=loot?'sigil':tower?'objective':boss?f!.strike>0?'hook':'objective':f?action?'attack':'landmark':action?'strike':'pilot';
    const img=images[asset],body=loot?46:tower?114:boss?184:v?f?72:91:144;
    const height=body*s,width=height*img.width/img.height;
    const rise=loot?16+6*Math.sin(t*4):f?tower?0:Math.abs(Math.sin(t*7+a*.009))*5:Math.sin(g.jump/.54*Math.PI)*121+Math.abs(Math.sin(g.step))*6;
    oval(a,b,body*s*.39,body*s*.10,'#150b2399');
    if(!f&&!loot)oval(a,b,height*.4,height*.115,sea,3);
    if(loot||tower)oval(a,b,body*.52,body*.13,loot?gold:'#fa843d',2);
    c.save();c.translate(a,b-rise);
    c.scale(f?-f.face:g.face,1);
    if(f?.hit&&f.hit>0)c.globalAlpha=.53;
    if(!f&&!loot&&g.immune>0&&Math.floor(g.clock*12)%2)c.globalAlpha=.63;
    const reach=action&&!loot&&!tower?height*.18:0;
    c.drawImage(img,-width*.5+reach,-height,width,height);c.restore();
    if(f){
      panel(a-26,b-height-10,52,6,ink);
      panel(a-25,b-height-9,50*f.hp/f.max,4,tower?gold:'#ff6266');
    }
  }
  for(const bolt of g.shots){
    const a=x(bolt),b=y(bolt)-38;
    oval(a,b,23,23,'#00edff48');oval(a,b,10,10,sea);oval(a,b,6,6,'white');
  }
  for(const p of g.sparks){
    const size=p.size*(1-p.life/.3);
    c.globalAlpha=p.life/.3;oval(x(p),y(p)-10,size,size*(v?.79:.416),p.color,6);c.globalAlpha=1;
  }
  if(pixel){
    buffer.getContext('2d')!.drawImage(c.canvas,0,0,320,180);
    c.save();c.imageSmoothingEnabled=false;c.drawImage(buffer,0,0,960,540);c.restore();
  }
  panel(16,15,253,52,ink+'ed');panel(705,15,239,52,ink+'ed');
  for(let i=0;i<8;i++)panel(29+29*i,25,24,13,i<g.hp?'#ff786e':'#4b415f');
  panel(29,47,227*Math.min(1,1-g.special/(v?3:2.2)),8,sea);
  label((v?'Sigils  ':'Waves  ')+g.score+' / '+g.plan.count,824,49,23);
  if(!g.active){panel(240,480,480,46,ink+'ed');label(v?'Move  ·  Space fires  ·  E bursts':'Move  ·  Space punches  ·  E leaps',480,511,22);}
  if(g.over){
    panel(234,194,492,137,ink+'f5');label(g.won?v?'The vault opens':'Harbor freed':'Fallen',480,255,37);
    label('R   Play again',480,300,21,sea);
  }
}
