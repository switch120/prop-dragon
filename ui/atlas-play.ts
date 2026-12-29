import {previewLabels} from './preview-labels';
import {type PlayPhase,type Recipe} from './foundation';
import {Round,at,board,ports,rivalMove,trace,type Cue} from './atlas';
import {beams,gateOpen,nextWind} from './atlas-voyage';
import {OpeningMotion} from './atlas-opening';
import {weather} from './atlas-night';
import {artFiles} from './atlas-art';
import {effects} from './foundation-world';

const ink='#10172f',cream='#fff5d9',gold='#ffdc74',mint='#5af6df',rose='#ff7b90';
const arrows:Record<string,number[]>={ArrowUp:[0,-1],KeyW:[0,-1],ArrowDown:[0,1],KeyS:[0,1],ArrowLeft:[-1,0],KeyA:[-1,0],ArrowRight:[1,0],KeyD:[1,0]};
const prismX=(x:number)=>480+(x-4)*77,prismY=(y:number)=>263+(y-2)*62;
const openingTint:Partial<Record<Round['b']['game'],string>>={
  prism:'#28142f20',burrow:'#23132e62',batter:'#331b3b52',trench:'#0015394d',kindle:'#001f3d1c'
};
const laneY=(i:number)=>207+102*i;

export function playAtlas(canvas:HTMLCanvasElement,r:Recipe,report:(s:string,phase?:PlayPhase)=>void,muted:()=>boolean,pixel=()=>!!r.pixel,custom:Record<string,Uint8Array>={}){
  const ctx=canvas.getContext('2d')!;
  const files={...artFiles(r),...custom},urls:string[]=[],keys=new Set<string>();
  const sounds=new Map<Cue,HTMLAudioElement>();
  function url(data:Uint8Array,type:string){
    const src=URL.createObjectURL(new Blob([new Uint8Array(data)],{type}));
    urls.push(src);return src;
  }
  const sources=['textures/backdrop.jpg',...['pilot','landmark','objective','scenery'].map(k=>'assets/'+k+'.png'),'textures/award.png'];
  if(files['assets/bonus.svg'])sources.push('assets/bonus.svg','assets/detail.svg');
  const images=sources.map(path=>{
    const image=new Image();image.src=url(files[path],path.endsWith('.svg')?'image/svg+xml':path.endsWith('.png')?'image/png':'image/jpeg');return image;
  });
  function sound(cue:Cue){
    if(muted())return;
    if(!sounds.has(cue)){
      const bytes=cue==='bonus'?files['sounds/'+(r.scenario==='batter'?'jam':r.scenario==='kindle'?'shelter':r.scenario)+'.wav']:effects[cue];
      sounds.set(cue,new Audio(url(bytes,'audio/wav')));
    }
    const clip=sounds.get(cue)!;clip.currentTime=0;clip.volume=.32;void clip.play().catch(()=>{});
  }
  let state=new Round(board(r),sound),frame=0,prev=0,last='',clock=0;
  let lastPhase:PlayPhase='opening';
  let motion=new OpeningMotion();
  const ctrl=new AbortController(),options={signal:ctrl.signal};
  const clear=()=>{keys.clear();prev=0;};
  function restart(){state=new Round(board(r),sound);motion=new OpeningMotion();clear();}
  canvas.addEventListener('blur',clear,options);window.addEventListener('blur',clear,options);
  document.addEventListener('visibilitychange',clear,options);
  canvas.addEventListener('keydown',e=>{
    const d=arrows[e.code];
    if(!d&&!['KeyU','KeyR','KeyE','Space'].includes(e.code))return;
    e.preventDefault();e.stopPropagation();
    if(e.repeat)return;
    if(e.code==='KeyR'){restart();return;}
    if(d)keys.add(e.code);
    motion.action(state,d?.[0]||0,d?.[1]||0,e.code);
  },options);
  canvas.addEventListener('keyup',e=>keys.delete(e.code),options);
  // A first board click can play a turn. After leaving play, the first
  // click only resumes. Save that intent before pointer focus is restored.
  let paused=false,resumeOnly=false;
  canvas.addEventListener('blur',()=>{paused=true;},options);
  canvas.addEventListener('focus',()=>{paused=false;},options);
  canvas.addEventListener('pointerdown',()=>{resumeOnly=paused;},options);
  canvas.addEventListener('click',e=>{
    canvas.focus({preventScroll:true});
    if(resumeOnly){resumeOnly=false;return;}
    const box=canvas.getBoundingClientRect(),x=960*(e.clientX-box.left)/box.width,y=540*(e.clientY-box.top)/box.height;
    if(state.done){
      if(state.next&&x>253&&x<707&&y>273&&y<325){
        if(x<555)motion.action(state,0,0,'KeyE');
        else restart();
      }
      return;
    }
    const b=state.b;
    if(b.game==='prism'){
      const i=b.pieces.slice(0,b.n).findIndex(([a,z])=>Math.hypot(prismX(a)-x,prismY(z)-y)<35);
      if(i>=0){state.focus=i;motion.action(state,0,0,'Space');}
    }
    if(b.game==='corsair'){
      const i=b.pieces.findIndex(([a,z])=>Math.hypot(a-x,z-y)<66);
      if(ports(b,1).includes(i)){state.focus=i;motion.action(state,0,0,'Space');}
      else state.note='Claim a linked, glowing port';
    }
    // The cannon and castle are safe places to focus. Only a lane fires.
    if(b.game==='batter'&&x>=272&&x<=925&&y>155&&y<462){
      state.focus=Math.floor((y-155)/103);motion.action(state,0,0,'Space');
    }
  },options);
  canvas.width=960;canvas.height=540;
  const low=document.createElement('canvas');low.width=320;low.height=180;
  const lowCtx=low.getContext('2d');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const touch=matchMedia('(pointer:coarse)');
  const compact=matchMedia('(max-width:820px),(pointer:coarse)');
  const tick=(t:number)=>{
    const focused=document.activeElement===canvas&&!document.hidden&&document.hasFocus();
    const dt=prev&&focused?Math.min(.05,(t-prev)/1000):0;prev=focused?t:0;
    const ready=images.every(im=>im.complete&&im.naturalWidth);
    if(!ready&&images.some(im=>im.complete&&!im.naturalWidth)){report('Illustration unavailable');return;}
    if(ready){
      clock=reduce.matches?0:clock+dt;
      let x=0,y=0;
      for(const code of keys){x+=arrows[code][0];y+=arrows[code][1];}
      const oldX=state.x,oldY=state.y;
      state.step(dt,Math.sign(x),Math.sign(y));
      motion.step(state,dt,oldX,oldY,reduce.matches);
      const progress=state.b.game==='prism'?(state.night?'Sunstones lit ':'Beam progress '):state.b.game==='batter'?'Waves cleared ':'';
      let text=state.done?state.outcome+(state.next?' · '+state.next:'')+' · R to reset':(state.night?(state.b.after?.voyage?'Stage 2 · ':'Night · '):'')+progress+state.score+' / '+state.goal+(state.b.game==='cinder'?' mi':state.moving?' delivered':'');
      if(compact.matches&&!state.done){
        const g=state.b.game;
        if(state.moving){
          const name=g==='cinder'?'Fuel':g==='kindle'?'Warmth':'Oxygen';
          text+=' · '+name+' '+Math.ceil(state.reserve)+'% · '+(g==='cinder'?'Hull '+state.life:'Pack '+state.bag);
        }else if(g==='batter')text+=' · Cake '+state.life+' · Charge '+state.charge+'/3';
        else if(g==='corsair')text+=' · Pirates '+state.pirates;
        if(!focused&&state.active)text='Paused · Tap to resume';
      }
      const phase:PlayPhase=state.done?(state.next?(state.night?'replay':'advance'):'finished'):state.night?'second':'opening';
      if(last!==text||phase!==lastPhase){report(text,phase);last=text;lastPhase=phase;}
      render(ctx,images,state,clock,focused,touch.matches,motion,reduce.matches,pixel()?lowCtx:null);
    }
    frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);
  return ()=>{ctrl.abort();cancelAnimationFrame(frame);sounds.forEach(clip=>clip.pause());urls.forEach(src=>URL.revokeObjectURL(src));};
}

function render(c:CanvasRenderingContext2D,art:HTMLImageElement[],s:Round,t:number,focused:boolean,touch:boolean,motion:OpeningMotion,reduced:boolean,low:CanvasRenderingContext2D|null){
  const b=s.b,g=b.game;
  function box(x:number,y:number,w:number,h:number,col:string,r=14,line=''){
    c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
    if(line){c.strokeStyle=line;c.lineWidth=2;c.stroke();}
  }
  function ring(x:number,y:number,r:number,color:string,line='',w=3){
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill();
    if(line){c.lineWidth=w;c.strokeStyle=line;c.stroke();}
  }
  function glow(x:number,y:number,r:number,col:string){
    const gr=c.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,col);gr.addColorStop(1,col.slice(0,7)+'00');c.fillStyle=gr;c.fillRect(x-r,y-r,r*2,r*2);
  }
  c.textBaseline='middle';
  const {label,finishWorld}=previewLabels(c,low,cream);
  function line(x:number,y:number,a:number,z:number,width:number,color:string){
    c.beginPath();c.lineWidth=width;c.strokeStyle=color;c.moveTo(x,y);c.lineTo(a,z);c.stroke();
  }
  function actor(id:number,x:number,y:number,edge:number,angle=0,face=1){
    const img=art[id],scale=edge/Math.max(img.width,img.height),w=img.width*scale,h=img.height*scale;
    c.save();c.translate(x,y);c.rotate(angle);c.scale(face,1);
    c.shadowColor='#0b1123bb';c.shadowBlur=6;c.shadowOffsetY=4;
    c.drawImage(img,-w/2,-h/2,w,h);c.restore();
  }
  const opening=!!b.after&&!s.night;
  const bob=Math.sin(2*t)*3;
  const elapsed=motion.age;
  const beat=elapsed<.3?Math.sin(elapsed/.3*Math.PI):0;
  c.drawImage(art[0],0,0,960,540);c.lineCap='round';
  if(b.color){c.fillStyle=b.color+'7f';c.fillRect(0,0,960,540);}
  const tint=opening&&openingTint[g];
  if(tint){c.fillStyle=tint;c.fillRect(0,0,960,540);}
  const shade=c.createLinearGradient(0,0,0,540);
  shade.addColorStop(0,'#0c102438');shade.addColorStop(.55,'#0c10241a');shade.addColorStop(1,'#080c23a1');
  c.fillStyle=shade;c.fillRect(0,0,960,540);
  let heading='',hint='';
  const voyage=s.night?b.after?.voyage:undefined;
  function banner(text:string,x:number,y:number,width:number,color=cream,size=16){
    box(x-width/2,y-15,width,30,ink+'fa',12,color+'70');
    label(text,x,y,size,color);
  }
  function arrow(x:number,y:number,a:number,z:number,color:string){
    const d=Math.atan2(z-y,a-x);
    line(x,y,a,z,4,color);
    for(const turn of [-.54,.54])line(a,z,a-Math.cos(d+turn)*14,z-Math.sin(d+turn)*14,4,color);
  }
  switch(g){
    case 'prism':{
      heading='LIGHT THE SUNSTONE';hint='Click to turn   ·   Arrows select   ·   Space turns   ·   U undo';
      box(131,101,698,322,'#042943bf',30,'#ffe699bc');
      if(opening){
        // Constellation brass inlay, with its center left clear for the beam.
        box(138,108,684,308,'#06143755',24,'#83d6fc55');
        for(const i of [-1,1])for(const j of [-1,1]){
          const x=480+316*i,y=262+130*j;
          line(x-39*i,y+14*j,x-14*i,y+14*j,3,gold);
          line(x-14*i,y+14*j,x+14*i,y-14*j,3,gold);
          line(x+14*i,y-14*j,x+14*i,y-40*j,3,gold);
          ring(x+7*i,y+7*j,6,'#21556e',cream,2);
        }
      }
      for(let x=0;x<9;x++)for(let y=0;y<5;y++)ring(prismX(x),prismY(y),2.6,'#bde9eb88');
      const {path,hits}=trace(b);
      if(opening)banner('Gold = selected',118,60,178,gold);
      if(voyage){
        const {rays,lit}=beams(b);
        heading='TWIN SUNSTONES     '+lit.size+' / 2';
        hint=lit.size===1?'Trace the missed ray   ·   Arrows select   ·   Space turns   ·   U undo':
          'Click or Space to turn a mirror   ·   Arrows select   ·   U undo';
        for(const [j,{path:ray}] of rays.entries()){
          const col=[gold,mint,'#fa8fff'][j];
          for(let k=1;k<ray.length;k++){
            const x=prismX(ray[k-1][0]),y=prismY(ray[k-1][1]);
            const a=prismX(ray[k][0]),z=clampBeam(ray[k][1]);
            line(x,y,a,z,15,col+'43');
            if(j===2)c.setLineDash([13,12]);
            line(x,y,a,z,7,col);line(x,y,a,z,2,'white');c.setLineDash([]);
            const f=(t*.65)%1;ring(x+(a-x)*f,y+(z-y)*f,5,'white');
          }
          if(j&&rays[j].stone===-1){
            const [x,y]=ray[ray.length-1],px=prismX(x),py=clampBeam(y);
            ring(px,py,11,ink,rose,2);label('×',px,py,19,rose);
          }
          function clampBeam(n:number){return Math.max(92,Math.min(443,prismY(n)));}
        }
        actor(1,91,prismY(2)+47,148);actor(4,68,130+bob,68);
        const post=prismX(3);
        glow(post,263,89,rays.length>1?'#8cffffe5':'#bb7dff87');actor(6,post,263,76);
        banner('PRISM',post,315,79);
        b.targets.forEach(([a,z],i)=>{
          const y=prismY(z),x=prismX(a),on=lit.has(i);
          glow(x,y,76,on?'#73fff6ee':'#ef34bc94');
          ring(x,y,37,'#1c183c',on?mint:cream,3);
          if(on)actor(7,x,y,75);
          else{c.save();c.globalAlpha=.65;actor(3,x,y,62);c.restore();}
          banner(on?'LIT':'OFF',x,y+50,70,on?mint:cream);
        });
        b.pieces.forEach(([x,y,d],i)=>{
          const px=prismX(x),py=prismY(y),tilt=d?-1:1;
          if(i>=b.n){
            box(px-19,py-19,38,38,'#302844',8,'#ccaa84');
            line(px-12,py-12*tilt,px+12,py+12*tilt,6,gold);return;
          }
          ring(px,py,28,'#111536',i===s.focus?gold:mint,i===s.focus?5:2);
          line(px-19,py-19*tilt,px+19,py+19*tilt,8,mint);actor(2,px,py,54,d?-Math.PI/4:Math.PI/4);
        });
        banner('Gold = selected',118,60,178,gold);
        if(b.n<b.pieces.length)banner('Square = fixed',843,60,174);
        break;
      }
      for(let i=1;i<path.length;i++){
        const [x,y]=path[i-1];
        let [a,z]=path[i];
        if(!s.done&&i===path.length-1){
          a=Math.max(-.48,Math.min(8.48,a));z=Math.max(-.55,Math.min(4.55,z));
          glow(prismX(a),prismY(z),34,'#fff483e0');
        }
        const segment=(w:number,col:string)=>line(prismX(x),prismY(y),prismX(a),prismY(z),w,col);
        segment(16,'#613d987d');segment(9,'#fac652');segment(4,'#fffeef');
        const p=(t*.85)%1;ring(prismX(x+(a-x)*p),prismY(y+(z-y)*p),4,'white');
      }
      actor(1,91,prismY(b.start[1])+47,148);
      if(opening){
        glow(91,prismY(b.start[1]),44+beat*18,'#ffdd61ed');
        actor(4,72+beat*19,129+bob*2-beat*10,98,beat*.15);
      }else actor(4,68,130+bob,68);
      const edge=b.home[0]!==9,endX=prismX(b.home[0]),endY=Math.max(86,Math.min(449,prismY(b.home[1])));
      if(opening&&!edge)banner('Sunstone',871,endY+61,119,gold);
      ring(endX,endY,edge?29:39,'#380747db',gold);glow(endX,endY,85,'#f52badfa');actor(3,endX,endY,(edge?55:81)+bob);
      b.pieces.forEach(([x,y,dir],i)=>{
        const a=prismX(x),z=prismY(y);
        if(opening){
          const selected=i===s.focus;
          const struck=i===motion.source?beat:0;
          if(struck)glow(a,z,67,'#87e9ffdd');
          ring(a,z,30,selected?'#a65819':'#37617b','#0a1b34',2);
          ring(a,z,25,'#162341',selected?gold:'#aee8fc',selected?4:2);
          for(const side of [-1,1]){
            const d=side*(28+struck*7);
            ring(a+d,z,5,selected?gold:mint,ink,2);
          }
          if(selected){
            for(const side of [-1,1])line(a+side*7,z-40,a,z-34,4,gold);
          }
        }else ring(a,z,28,'#10254b91',i===s.focus?gold:'#79c8d6',i===s.focus?4:2);
        if(b.after&&hits.indexOf(i)!==hits.lastIndexOf(i)){
          ring(a,z,34,'#00000000',rose,3);
          hint='Double ring · The beam hits this mirror twice';
        }
        const tilt=dir?-1:1;
        const swing=opening&&motion.source===i?Math.max(0,1-elapsed/.14):0;
        const angle=tilt*Math.PI*(.25-.5*swing*swing);
        const dx=opening?27*Math.cos(angle):19,dy=opening?27*Math.sin(angle):19*tilt;
        line(a-dx,z-dy,a+dx,z+dy,9,'#4fe6fb');actor(2,a,z,57,angle);
        if(opening&&motion.source===i&&elapsed>=.14&&elapsed<.23){
          const f=2*(elapsed-.14)/.09-1;
          ring(a+dx*f,z+dy*f,3.5,cream);
        }
      });
      break;
    }
    case 'burrow':{
      heading='PLANT EVERY ACORN';hint=touch?'Use the arrows to walk and push':focused?'Arrows  Walk & push   ·   U  Undo':'Click the game, then use arrows to push';
      if(voyage){
        heading='ACORNS  '+s.score+' / '+b.n+'      LATCHES  '+(Number(!!(s.latches&1))+Number(!!(s.latches&2)))+' / 2';
        const stage=s.latches&1?1:0;
        hint=(s.latches===3?'Push the acorns into their pots':gateOpen(s,stage)?'Walk through the open arch to latch it':stage?'Walk behind the pot and push it right to the next pad':'Push the handled pot onto the leaf pad')+'   ·   U undo';
      }
      const hop=opening?Math.min(1,elapsed/.20):1;
      const glide=(1-hop)*(1-hop);
      const rise=Math.sin(hop*Math.PI);
      const dx=motion.originX-s.x,dy=motion.originY-s.y;
      box(202,59,556,419,'#233723ed',23,'#efcc8b');
      for(let a=0;a<9;a++)for(let z=0;z<7;z++){
        const x=240+a*60,y=95+z*58;
        if(voyage||opening){
          // A raised turf tile, with a slim grass lip and a shaded soil edge.
          box(x-29,y-28,58,56,'#536238',9);
          box(x-29,y-28,58,52,(a+z)%2?'#86a85d':'#a6be73',9);
          line(x-19,y-24,x+17,y-24,2,'#eefaaa83');
          if(voyage&&(a+3*z)%4===1){
            line(x-17,y+15,x-20,y+10,3,'#678443');
            line(x-17,y+15,x-13,y+8,3,'#d1e58d');
          }
        }else box(x-29,y-28,58,56,(a+z)%2?'#8caa63':'#a7be77',9);
        const pot=at(b.targets,a,z)>=0,acorn=at(b.pieces,a,z)>=0;
        if(pot){ring(x,y,26,'#f4d599',acorn?mint:cream);actor(2,x,y,48);}
        if(acorn){
          const pushed=glide>0&&a===s.x-dx&&z===s.y-dy&&at(s.history.at(-1)?.pieces??[],s.x,s.y)>=0;
          if(pushed)actor(3,x+60*dx*glide,y+58*dy*glide-(pot?3:0),pot?32:49,-dx*rise*.46);
          else actor(3,x,y-(pot?3:0),pot?32:49);
        }
        if(acorn&&pot){ring(x+17,y+16,11,'#14452a');label('✓',x+17,y+17,16,mint);}
        if(at(b.obstacles,a,z)>=0){box(x-27,y-26,54,52,'#475839');actor(4,x,y,48);}
        if(voyage&&z===3&&a>=1&&a<=5){
          for(const h of [-10,10])line(x-29,y+h,x+29,y+h,6,'#6f4b2a');
          for(const h of [-11,9])line(x-29,y+h,x+29,y+h,2,gold);
          if(a===2||a===5){
            ring(x,y,25,'#14554b',mint);
            c.beginPath();c.ellipse(x,y,10,20,.76,0,Math.PI*2);c.fillStyle='#bbff62';c.fill();
            line(x-13,y+14,x+9,y-9,3,'#115331');
          }
          if(a===s.pot){
            ring(x,y,27,'#ffc95b',ink);
            actor(7,x,y,61);
          }
        }

      }
      if(voyage){
        voyage.gates.forEach(([gx,gy],i)=>{
          const x=240+gx*60,y=95+gy*58,latched=s.latches&1<<i,open=gateOpen(s,i);
          if(!latched){
            box(x-27,244,54,50,'#594536',11,'#ffc672');
            for(const dy of [-9,8])line(x-20,269+dy,x+20,269+dy,7,'#f69842');
          }
          if(open){
            glow(x,y,47,'#76ffd38e');
            if(!latched)arrow(x-17,y,x+14,y,ink);
          }
          if(!latched){
            const turn=open?(1-(t&&s.flash>0?s.flash/.18:0)):0;
            c.save();c.translate(x-27,y);c.scale(1-.88*turn,1);
            actor(6,27,0,57);c.restore();
          }
          const left=i===0;
          const labelX=left?104:852;
          actor(6,labelX,204,80);
          banner(latched?'✓  LATCHED':open?'CROSS NOW':'GATE '+(i+1),labelX,265,157,open?mint:gold);
          if(!latched)banner(open?(gy>3?'Lower arch':'Upper arch'):'Leaf pad '+(i+1),labelX,302,141);
        });
        const target=s.latches&1?5:2;
        if(s.latches!==3&&s.pot<target){
          const x=240+s.pot*60,tip=240+target*60;
          ring(tip,269,27,'#00000000',gold,3);
          if(s.pot+1<target){
            line(x+32,269,tip-32,269,11,ink);arrow(x+32,269,tip-32,269,gold);
          }
          if(s.x!==s.pot-1||s.y!==3){
            ring(x-60,269,19,ink);arrow(x-71,269,x-47,269,gold);
          }
        }
      }
      const px=240+s.x*60,py=95+s.y*58;
      box(px-28,py-27,56,54,'#eddba2',10,cream);
      if(opening){
        const x=px+60*dx*glide,y=py+58*dy*glide;
        ring(x,y+12,12,'#6434132e');
        actor(1,x,y-rise*9+bob*.15,52,-dx*rise*.19,motion.facing);
      }else actor(1,px,py+bob*.25,55);
      break;
    }
    case 'batter':{
      heading=(s.night?'NIGHT   ':'')+'CAKE  '+('♥'.repeat(Math.max(0,s.life)))+'   /   VOLLEY  '+s.charge+' of 3';
      hint=s.charge===3?'E  Volley ready! Hit one in each lane':'↑ ↓  Aim   ·   Space  Shoot   ·   3 hits charge a volley';
      if(s.night)heading='CAKE  '+('♥'.repeat(Math.max(0,s.life)))+'   /   JAR  '+s.charge+' of 3';
      c.fillStyle='#3d142842';c.fillRect(0,0,960,540);glow(97,305,139,'#48152df7');actor(2,98,305,178);
      if(s.night){
        box(178,76,747,61,'#291632ee',24,'#e98eac');
        actor(6,218,103,62);
        label('WAVE '+Math.min(b.n,s.score+1)+' / '+b.n,316,107,18,gold);
        label(s.note||'Numbers show turns to impact',572,107,s.note?17:20,s.note?gold:cream);
        label(s.frozen?'STUCK × '+s.frozen:s.charge===3?'JAR READY':'CHARGING',847,107,17,mint);
      }
      if(opening)banner('Numbers show turns to impact',552,111,308);
      for(let i=0;i<3;i++){
        const y=laneY(i);
        box(178,y-48,747,95,i===s.focus?'#802740d4':'#32192cc9',32,i===s.focus?gold:'#ffe7ba');
        for(let j=1;j<=7;j++)ring(252+88*j,y,4,'#fdf5d568');
        if(i===s.jammed){
          box(182,y-43,738,87,'#b825647a',30,'#ffd2ee');
          for(let k=0;k<13;k++)ring(302+k*39,y+30+Math.sin(k*1.5)*3,4+k%5,'#ff7caa');
          actor(6,847,y,64);
        }
        if(i===s.focus){
          const nearest=Math.min(...b.pieces.filter(p=>p[0]===i).map(p=>p[1]));
          const target=!!b.after&&nearest<=7,x=252+Math.min(7,nearest)*88;
          c.setLineDash([9,10]);line(255,y,target?x-40:x,y,5,gold);c.setLineDash([]);
          if(target)actor(7,x,y,87);
          const kick=opening&&elapsed<.24&&(s.shot===i||s.shot===3)?
            (elapsed<.06?elapsed/.06:Math.pow((.24-elapsed)/.18,2)):0;
          actor(1,225-kick*7,y,90,-.08*kick);
        }
        if(s.flash>0&&(s.shot===3||s.shot===i)&&!(opening&&reduced)){
          line(252,y-8,895,y-8,10,'#ff87ad');glow(880-s.flash*1650,y-8,49,'#ffeedce8');
        }
      }
      for(const [lane,d,step] of b.pieces)if(d<=7){
        const x=252+88*d,y=laneY(lane);
        if(b.after&&step===2)ring(x,y+bob,31,'#ffdc94',cream,2);
        actor(step===2?4:3,x,y+bob,b.after?68:80);
        if(b.after){
          const eta=Math.ceil(d/step)+(s.jammed===lane?s.frozen:0);
          ring(x+25,y-24,18,'#351735',eta===1?rose:s.jammed===lane?mint:gold);
          label(String(eta),x+25,y-23,21);
        }
      }
      break;
    }
    case 'corsair':{
      heading='YOU  '+s.score+'    /    FIRST TO '+b.n+'    /    PIRATES  '+s.pirates;
      hint='Click a cyan port to play a turn   ·   Compass +2   ·   Red marks rival';
      c.fillStyle='#2314373b';c.fillRect(0,0,960,540);
      // Preserve claimed ports and the final score, but offer no further moves.
      const available=s.done?[]:ports(b,1),danger=s.done?-1:rivalMove(b);
      const breeze=voyage?b.pieces.findIndex(p=>p[2]===2):-1;
      const drift=voyage&&!s.done?nextWind(s):-1;
      if(voyage)hint=s.turn?'Claim a + port   ·   Dock scores 2   ·   Dashed arrow shows drift':
        'Pirates lead by 1   ·   Click a + port or use arrows and Space';
      for(const [a,z] of b.targets){
        const [x,y]=b.pieces[a],[u,v]=b.pieces[z];
        line(x,y,u,v,6,'#201b36a6');c.setLineDash([6,9]);line(x,y,u,v,3,cream);c.setLineDash([]);
      }
      if(voyage&&breeze>=0&&drift>=0){
        const [x,y]=b.pieces[breeze],[a,z]=b.pieces[drift],len=Math.hypot(a-x,z-y);
        const dx=(a-x)/len,dy=(z-y)/len;
        c.setLineDash([7,7]);
        line(x+dx*57,y+dy*57,a-dx*67,z-dy*67,4,gold);
        c.setLineDash([]);arrow(a-dx*66,z-dy*66,a-dx*55,z-dy*55,'#ffdc74c0');
        banner('You',83,355,92,mint);
        banner('Pirates',875,390,113,rose);
      }
      if(opening){
        glow(85,250,215,'#100f30d9');glow(875,286,215,'#160d28d9');
        banner('You',83,355,92,mint);
        banner('Pirates',875,390,113,rose);
      }
      const lift=opening?Math.sin(elapsed*2*Math.PI/.65)*10*Math.max(0,1-elapsed/.65):0;
      actor(1,85,250+bob+lift,151,opening?-.08*beat:0);
      actor(3,875,286-bob,149,opening ? .08*beat : 0);
      b.pieces.forEach(([x,y,value,owner],i)=>{
        const col=owner===1?mint:owner===2?rose:available.includes(i)?mint:i===danger?rose:cream+'88';
        if(!s.done&&i===s.focus)ring(x,y,57,'#ffffff22',gold,opening?2:3);
        ring(x,y,50,'#28223d',voyage&&owner===1?'#fff5d988':col,available.includes(i)?5:2);
        if(voyage&&!s.done&&i===breeze){glow(x,y,86,'#ffbe53e4');actor(7,x,y+3,98);}
        else if(voyage&&owner===1)actor(6,x,y+3,82,Math.sin(t*3)*.045);
        else if(opening&&owner&&(i!==motion.source||elapsed>=.35))actor(owner===1?1:3,x,y+8+bob,84,Math.sin(t*2+i)*.04);
        else actor(2,x,y+3,94);

        if((voyage||opening)&&available.includes(i)){
          ring(x-40,y-33,15,mint,ink,2);label('+',x-40,y-33,25,ink);
        }
        if(owner||(!s.done&&value>1)){
          ring(x+33,y-24,23,owner?col:ink);
          if(owner)label(owner===1?'You':'Foe',x+33,y-23,17,ink);else{actor(4,x+33,y-24,44);box(x+18,y-36,30,24,ink+'cc');label('+2',x+33,y-24,18,gold);}
        }
        if(i===danger){box(x-31,y+30,62,26,rose);label('Next',x,y+43,16,ink);}
      });
      if(opening&&elapsed<.35&&motion.source>=0){
        const [x,y]=b.pieces[motion.source];
        const u=elapsed/.35;
        const px=85+(x-85)*u,py=250+(y-250)*u-48*Math.sin(u*Math.PI);
        glow(px,py,42,'#73ffe9bf');
        actor(1,px,py,68,-.16*Math.cos(u*Math.PI));
      }
      break;
    }
    case 'cinder':{
      heading='HULL  '+s.life+' / 3      FUEL  '+Math.max(0,Math.ceil(s.reserve))+'%';
      hint=s.active?'Dodge fires   ·   Take blue cans   ·   ↓ Brake':(touch?'Use ← → to steer':focused?'← →  Steer to start':'Click the game to start')+'   ·   Collect blue fuel cans';
      if(voyage){
        c.fillStyle='#0508237d';c.fillRect(0,0,960,540);
        glow(217,258,327,'#f4983f7a');glow(772,263,304,'#203e944e');
        banner('MILE  '+Math.min(b.n,s.score+1)+' / '+b.n,123,33,162,gold);
        hint=s.active?'Steer left or right   ·   Avoid fires':'← →  Steer to start   ·   Choose fuel or repairs';
        const gate=b.pieces[s.turn];
        if(gate)for(let lane=0;lane<3;lane++){
          const [wall,fuel,repair]=gate;
          const col=lane===wall?rose:lane===fuel?mint:lane===repair?gold:cream;
          const tag=lane===wall?'× FIRE':lane===fuel?(s.turn>=6?'↓ Brake · +36 fuel':'+36 fuel'):lane===repair?'+1 repair':'Clear';
          const x=480+(lane-1)*200;
          if(lane===s.focus)box(x-96,112,192,44,'#161b2b',16,cream);
          banner(tag,x,134,180,col,18);
        }
      }
      if(opening){
        glow(33,274,375,'#040b1bba');glow(927,274,375,'#040b1bba');
        // Keep the vanishing point in haze, well below the foreground flames.
        glow(480,111,280,'#09122b97');
        glow(480,296,104,'#06091bb0');
        const gate=b.pieces[s.turn];
        if(gate)for(let lane=0;lane<3;lane++){
          const danger=lane===gate[0]||lane===gate[2],fuel=lane===gate[1];
          if(danger||fuel)banner(danger?'× Fire':'＋ Fuel',480+(lane-1)*200,88,103,danger?rose:mint,18);
        }
      }
      const progress=s.elapsed-s.turn;
      const road=(distance:number)=>1/(1+distance*1.35);
      for(const sign of [-1,1]){
        for(let k=0;k<12;k++){
          const v=road((k+1-(s.elapsed*4)%1)/4);
          line(480+sign*95*v,214+222*v,480+sign*103*v,214+241*v,5*v,opening?'#fff5d9':'#ffdca59e');
          // Road reflectors follow the same perspective as the dashed lane markers.
          if(opening)line(480+sign*285*v,214+222*v,480+sign*292*v,214+227*v,7*v,'#ffc178db');
        }
      }
      for(let i=Math.min(b.pieces.length-1,s.turn+2);i>=s.turn;i--){
        const v=road(1+i-s.turn-progress),y=214+210*v;
        const [wall,fuel,other]=b.pieces[i];
        if(!opening)actor(2,480+(i%2?1:-1)*355*v,y-56*v,170*v);
        if(voyage&&other!==-1){
          const x=480+(other-1)*200*v;
          glow(x,y,142*v,'#ffc552ad');
          actor(6,x,y-20*v,146*v);
        }
        for(const lane of voyage?[wall]:[wall,other])if(lane!==-1){
          const x=480+(lane-1)*200*v;
          if(opening&&i===s.turn){
            glow(x,y+36*v,84*v,'#090815ff');
            glow(x,y-29*v,87*v,'#ff5200fd');
          }else glow(x,y,107*v,'#ff4b00ba');
          actor(4,x,y,148*v);
        }
        if(fuel!==-1){
          const x=480+(fuel-1)*200*v;
          const pump=voyage&&i>=6;
          const cy=y-(pump?7*v:0);
          glow(x,cy,93*v,'#13fffdda');ring(x,cy,(pump?75:62)*v,'#06272baa',mint,3);
          actor(pump?7:3,x,cy,(pump?132:107)*v);
        }
      }
      for(let i=1;i<=59;i++){
        const x=(i*191+115*t)%960,y=(i*317+540-((60+i%17)*t)%540)%540;
        line(x,y,x+3,y-2,1.6,'#ffb767a3');
      }
      const carX=480+(s.x-1)*200,carY=406+(s.active?Math.sin(t*34)*2:0);
      if(opening){
        glow(carX,421,132,'#030b15ff');
        const roll=elapsed<.1?-.052*elapsed/.1:elapsed<.18?-.052+.07*(elapsed-.1)/.08:.018*Math.max(0,(.28-elapsed)/.1);
        actor(1,carX,carY,152,roll*motion.steer);
        for(const side of [-1,1]){
          glow(carX+side*44,carY+8,17,'#ff5425b2');
          if(s.active&&!reduced){
            const drift=motion.steer*beat*14;
            for(let j=0;j<3;j++){
              const f=(2*t+j/3)%1;
              glow(carX+side*(46+f*15)-drift,carY+61+f*25,12+f*13,'#e6af7755');
            }
          }
        }
      }else actor(1,carX,carY,152,(s.focus-s.x)*.08);
      if(s.flash>0){c.fillStyle='rgba(255,46,0,'+s.flash+')';c.fillRect(0,0,960,540);}
      break;
    }
    default:{
      const ice=g==='kindle',frost=s.night&&ice,phase=frost?weather(s):s.elapsed%12;
      const storm=ice&&phase>=(frost?6:8);
      heading=(ice?'WARMTH':'OXYGEN')+'  '+Math.max(0,Math.ceil(s.reserve))+'%    /    '+(ice?'PACK  '+s.bag+' of 2':'PEARLS  '+s.bag);
      hint=ice?(s.bag?'Return to fire or collect a second log':'Walk over logs   ·   Pines shelter you'):'Collect pearls   ·   Return to bell   ·   Dodge jellies';
      if(!s.active)hint=(touch?'Use the arrows to move':focused?'Arrows or WASD to start':'Click the game to start')+'   ·   '+(ice?'Walk over logs, then return to fire':'Avoid jellies, bring pearls to bell');
      if(frost){
        c.fillStyle=storm?'#020c36b5':'#0c1b538c';c.fillRect(0,0,960,540);
        hint=s.hut===-1?'Walk over logs   ·   Deliver to the fire or build a shelter with E':'Deliver logs to camp   ·   Rest at the lean-to';
      }else if(storm){c.fillStyle='#8bb8ee44';c.fillRect(0,0,960,540);}
      if(voyage){
        c.fillStyle='#03052356';c.fillRect(0,0,960,540);
        const [x,y,needed,refill]=voyage.vent,awake=s.score>=needed&&!s.usedAir;
        const deep=c.createLinearGradient(609,0,730,0);
        deep.addColorStop(0,'#30105e00');deep.addColorStop(1,'#2c104977');
        c.fillStyle=deep;c.fillRect(609,0,351,540);
        banner('BANK  '+s.score+' / '+b.n,96,36,148,gold);
        banner(s.usedAir?'VENT EMPTY':awake?'VENT · +'+refill+' AIR':'BANK 2 FOR AIR',x,83,181,awake?gold:cream);
        hint=awake?(s.bag?'Swim through the gold vent for air   ·   Keep your pearl':'Collect a pearl to use the gold vent'):
          s.usedAir?'Swim back to the bell   ·   Avoid the jellies':'Bank two at the bell to wake the vent   ·   WASD to swim';
        if(!s.active)hint='WASD to swim   ·   Return two pearls to the bell to wake the vent';
        if(awake){
          glow(x,y,126,'#ffda5cb7');
          for(let j=0;j<11;j++){
            const p=((t*.58+j*.091)%1);
            ring(x-26*p+Math.sin(p*8)*9,y+18-84*p,17-12*p,'#51e6e74b',cream,2);
          }
        }
        c.save();if(!awake)c.globalAlpha=.55;
        ring(x,y,54,'#1745506f',awake?gold:cream,3);
        actor(awake?7:6,x,y+1,awake?111:86);c.restore();
        if(s.flash>0&&t)ring(x,y,34+52*(1-s.flash/1.3),'#00000000',mint,3);
      }
      const [a,z]=b.home;
      for(let i=0;i<(ice?104:32);i++){
        const x=(i*197+(storm?420:21)*t)%960,y=(i*257+540+(ice?1:-1)*((24+i%9)*t%540))%540;
        if(ice)line(x,y,x+(storm?14:1),y+3,2,'#eefaffb2');
        else if(!voyage||y>63)ring(x,y,2+i%5,'#71cfdf28','#cefaff66',1);
      }
      if(opening)for(const spot of motion.trail){
        const u=spot.age/.65;
        c.save();c.globalAlpha=1-u;
        if(ice){
          line(spot.x-2,spot.y+26,spot.x+2,spot.y+29,5,'#00244885');
          line(spot.x-2,spot.y+30,spot.x+1,spot.y+32,2,cream);
        }else{
          ring(spot.x,spot.y-26*u,5-3*u,'#5fe1fa48','#e0ffffbb',1.5);
        }
        c.restore();
      }
      for(const p of b.obstacles)actor(4,p[0],ice?p[1]:s.jelly(p),ice?115:90+bob);
      if(frost){
        b.after!.sites.forEach(([x,y],i)=>{
          if(s.hut!==-1&&s.hut!==i)return;
          const built=s.hut===i;
          if(built)glow(x,y,128,'#ff9b42dc');
          ring(x,y,62,built?'#ffd28937':'#0516336e',built?gold:mint,2);
          c.save();c.globalAlpha=built?1:.64;
          actor(6,x,y-97,built?110:92);c.restore();
          box(x-84,y+49,168,29,ink);
          label(built?'Restore warmth':'E  Build · 1 log',x,y+64,17,built?gold:mint);
        });
      }
      if(opening&&ice){
        glow(a,z,168,'#ff9b28a3');
        for(let i=0;i<8;i++){
          const u=(t*.8+i/8)%1;
          const x=a+Math.sin(7*i+u*5)*18,y=z-27-u*72;
          line(x,y,x+1,y+3,2,gold);
        }
      }
      glow(a,z,frost?147:119,ice?'#ffc144df':'#00f9ffcf');ring(a,z,65,'#ffffff0f',ice?gold:mint,2);
      if(frost){
        c.save();c.globalAlpha=.36;actor(7,a,z,129);c.restore();
        glow(a,z,77,'#ffb02cce');
        glow(a,z-85,100,'#ff8b23cb');
        actor(2,a,z-94,88+bob);
        box(a-114,z+49,228,29,ink);label('Warm up · Deliver logs',a,z+64,17,gold);
      }else{
        actor(2,a,z,ice?96+bob:90);
        if(!s.done){
          const labelY=z+(voyage?90:61);
          box(a-86,labelY-13,172,26,ink);label(ice?'Campfire':'Deposit + refill O₂',a,labelY,17);
        }
      }
      if(ice&&b.after){
        const remaining=(frost?(storm?11:6):(storm?12:8))-phase;
        const seconds=Math.ceil(remaining/(frost?Math.min(1,(85+b.speed*19)/192):1));
        const warning=storm?rose:gold;
        box(701,10,239,58,ink,16,warning);
        c.fillStyle=warning;c.beginPath();c.moveTo(725,19);c.lineTo(741,46);c.lineTo(709,46);c.closePath();c.fill();
        label('!',725,36,18,ink);
        label((storm?'BLIZZARD  ':'STORM IN  ')+seconds+'s',837,28,18,warning);
        label('Faster heat loss outside',837,51,15);
        if(frost){box(20,10,190,41,ink);label('BANKED  '+s.score+' / '+b.n,115,31,18,gold);}
      }
      if(frost){
        const zone=s.hut<0?null:b.after!.sites[s.hut];
        const warm=Math.hypot(s.x-a,s.y-z)<65||!!zone&&Math.hypot(s.x-zone[0],s.y-zone[1])<62;
        if(!s.done&&warm){
          const right=s.x<=480,x=s.x+(right?82:-82);
          box(x-36,s.y-15,72,30,ink,12,cream);
          label(right?'‹ YOU':'YOU ›',x,s.y,17,gold);
        }
        if(!s.done&&s.bag<2&&b.pieces.length){
          const near=([x,y]:number[])=>Math.hypot(s.x-x,s.y-y);
          const [x,y]=b.pieces.reduce((one,two)=>near(one)<=near(two)?one:two);
          ring(x,y,42+bob,'#ffffff12',gold);
        }
      }else if(!s.active){
        box(s.x-30,s.y-64,60,25,ink);label('YOU',s.x,s.y-51,16,gold);
        const [x,y]=b.pieces[0];ring(x,y,42+bob,'#ffffff12',gold);
      }
      if(s.active&&s.bag&&(!voyage||s.score<2||s.usedAir||s.bag===2))ring(a,z,69+bob,'#ffffff05',cream,2);
      for(const [x,y] of b.pieces){
        const distant=opening&&ice&&Math.hypot(s.x-x,s.y-y)>200;
        glow(x,y,54,ice?(distant?'#ffbd5a91':'#ffbd5aeb'):'#d394ffeb');
        actor(3,x,y+bob*.65,ice?64:70);
      }
      if(!s.immune||Math.floor(t*9)%2===0){
        c.save();
        if(frost){c.shadowBlur=9;c.shadowColor='#fff3dd';ring(s.x,s.y+12,27,'#ffd69440',cream,2);}
        if(opening){
          const walking=!!(motion.travelX||motion.travelY);
          const stride=walking?Math.sin(motion.stride):0;
          const y=s.y+(ice&&walking?-Math.abs(stride)*5:Math.sin(t*4)*2);
          const angle=ice?stride*.075*s.face:motion.travelY*.17*s.face;
          glow(s.x,y,ice?66:87,ice?'#074066bd':'#001831fe');
          if(!ice){
            const rear=s.x-40*s.face;
            line(rear,y-12*Math.cos(motion.stride),rear,y+12*Math.cos(motion.stride),4,gold);
            for(let j=0;j<3;j++){
              const u=(motion.stride*.12+j/3)%1;
              if(walking)ring(rear-s.face*(8+26*u),y-18*u*u,5-3*u,'#73fcff65',cream,1.5);
            }
          }
          actor(1,s.x,y,ice?85:94,angle,s.face);
        }else actor(1,s.x,s.y+Math.sin(t*4)*2,ice?85:94,0,s.face);
        c.restore();
        if(voyage&&s.active&&!s.done)banner('YOU',s.x,s.y+(s.y<148?50:-50),60);
      }
      break;
    }
  }
  finishWorld();
  box(277,10,406,41,ink+'ed',22,'#fff4cf72');label(heading,480,31,19,gold);
  if(s.moving){box(310,52,340,8,ink);box(310,52,Math.max(.1,3.4*s.reserve),8,s.reserve<32?rose:g==='kindle'?gold:mint);}
  if(voyage&&g==='trench'&&s.score>=2&&!s.usedAir&&s.bag){
    const start=310+3.4*s.reserve,end=Math.min(650,start+85);
    for(let i=start;i<end-5;i+=8)line(i,59,i+5,53,3,gold);
  }
  const cleared=s.score>=s.goal&&(!s.night||s.reserve>0);
  const msg=s.done?(cleared?'Complete!':'Try again') :!focused&&s.active?'Paused · Click to resume':s.note||hint;
  const w=Math.max(260,Math.min(880,msg.length*11.7+36));
  if(g==='batter'&&s.night&&!s.done&&focused){
    const ready=s.charge===3,cost=ready?'1 jar':'Needs full jar',lane=s.focus+1;
    box(24,467,912,65,'#141329f7',18,'#ffe7ba');
    for(const x of [209,416,655])line(x,477,x,522,2,'#fff2c941');
    function tip(x:number,keys:string,detail:string,enabled=true){
      label(keys,x,487,19,enabled?cream:'#c6bcca');
      label(detail,x,513,16,enabled?mint:'#c6bcca');
    }
    tip(116,'↑ ↓  Aim lane '+lane,'0 turns');
    tip(313,'Space  Shoot','1 turn · +1 per hit');
    tip(535,'E  Volley all lanes','1 turn · '+cost,ready);
    tip(796,'U  Jam lane '+lane+' for 2 turns','0 turns · '+cost,ready);
  }else{
    box(480-w/2,484,w,43,ink+'ef',23,'#f9eec34a');label(msg,480,506,20,s.note?gold:cream);
  }
  if(s.done){
    box(194,187,572,151,'#0b142af5',26,gold);
    if(cleared){actor(5,480,161,104);label('★',480,166,29,ink);}
    label(s.outcome,480,s.next?244:252,36,gold);
    if(s.next){
      box(253,273,302,52,'#344469',16,'#fff5d9');label(s.next,404,299,19);
      box(563,273,144,52,'#344469',16,'#fff5d9');label('R  Reset',635,299,19);
    }
    else label('R   Play again',480,295);
  }
}
