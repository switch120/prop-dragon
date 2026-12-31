import {palettes,originalThemes,type Recipe} from './foundation';
import type {Stage,StageContext} from './stage';
import {passage,iceOrGear} from './platform-art';
export {iceOrGear};
export function platformBackdrop(r:Recipe){
  const {clock,width}=platformPlan(r);
  const tint=r.theme===originalThemes[r.scenario!]?undefined:palettes[r.theme][2];
  return passage(clock,width,r.seed,tint);
}

export function platformPlan(r:Recipe){
  let seed=r.seed;
  const rand=(limit:number)=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%limit);
  const clock=r.scenario==='clock';
  const spacing=clock?428:405;
  const steps=Array.from({length:r.count},(_,i)=>[246+i*spacing+rand(29),clock?348:352+20*rand(3),rand(99)]);
  return {clock,steps,width:Math.max(2020,steps.at(-1)![0]+392),speed:r.speed*52};
}

type Course=ReturnType<typeof platformPlan>;
export class Traverse{
  x=66;y=464;dy=0;grounded=true;elapsed=0;
  score=0;found=new Set<number>();shortcut=0;
  fracture:number[];notice='';timer=0;hit=-1;
  constructor(readonly plan:Course){
    this.fracture=plan.steps.map(()=>-1);
  }
  get complete(){return this.score===this.plan.steps.length;}
  get camera(){return Math.max(0,Math.min(this.plan.width-960,this.x-350));}
  get next(){return this.plan.steps.findIndex((_,i)=>!this.found.has(i));}
  open(i:number){return ((this.elapsed+this.plan.steps[i][2]*.03)%3.6)<1.25;}
  tick(dt:number,dir:number,jump:boolean,low:boolean,sound:StageContext['sound']){
    if(this.complete||!dt)return;
    const {clock,steps,width,speed}=this.plan;
    this.elapsed+=dt;this.timer=Math.max(0,this.timer-dt);
    if(this.grounded&&(clock||jump)){
      this.dy=clock&&low?-392:-660;this.grounded=false;sound('jump');
    }
    const foot=this.y+22;
    this.dy+=dt*1150;
    const next=Math.min(width-24,Math.max(22,this.x+dir*dt*speed));
    const landing=this.y+22+dt*this.dy;
    let blocked=false;
    this.hit=-1;
    let floor=486;
    for(const [i,[px,py]] of steps.entries()){
      const gate=px+153;
      if(clock){
        if(this.open(i)||this.y>=374||Math.abs(next-gate)>=38)continue;
        // Permit escape if a shutter closes while the player is beneath it.
        if(Math.abs(next-gate)<Math.abs(this.x-gate)){
          this.hit=i;blocked=true;
        }
      }else{
        if(this.fracture[i]>=0){
          const age=this.elapsed-this.fracture[i];
          if(age>=3.35)this.fracture[i]=-1;
          else if(age>=.69)continue;
        }
        if(Math.abs(px-this.x)<76&&foot<=py&&landing>=py&&this.dy>=0){
          floor=py;
          if(this.fracture[i]<0){
            this.fracture[i]=this.elapsed;sound('bonus');
            this.notice='Ice cracking · jump';this.timer=.68;
          }
        }
      }
    }
    if(!blocked)this.x=next;
    this.grounded=landing>=floor&&this.dy>=0;
    this.y=this.grounded?floor-22:landing-22;
    if(this.grounded)this.dy=0;
    for(const [i,[px,py]] of steps.entries()){
      if(this.found.has(i))continue;
      // The lower path always stays passable. A shelf launch reaches the
      // high star. The lower star takes a short detour on the opposite side.
      const high=!clock&&Math.abs(px-this.x)<43&&this.y<=py-140;
      const lowStar=!clock&&Math.abs(px+115-this.x)<34&&Math.abs(this.y-386)<=35;
      if(clock?Math.abs(this.x-px)<42&&this.y<=326:high||lowStar){
        this.found.add(i);this.score++;if(high)this.shortcut++;
        this.notice=clock?'Cam wound':high?'Upper star':'Lower path';
        this.timer=.78;sound(clock||high?'bonus':'pickup');
      }
    }
  }
  label(){
    const n=this.plan.steps.length;
    if(this.complete)return 'Complete · '+n+' / '+n+(this.plan.clock?' cams':' pairs · '+this.shortcut+' upper')+' · E replay · R restart';
    const goal=this.plan.steps[this.next][0];
    const tip=this.hit>=0?'Hold Space to bounce low under the gate':this.timer?this.notice:
      this.plan.clock?'Release Space at the cam · Hold it under gates':'Jump for one star per pair · Spring from ice for the high route';
    return (this.plan.clock?'Brass Hollow':'Aurora Cavern')+' · '+this.score+' / '+n+' · '+(this.x>goal+(this.plan.clock?42:120)?'← ':'→ ')+tip;
  }
}

export function platformStage(r:Recipe,c:CanvasRenderingContext2D,sprites:HTMLImageElement[],sound:StageContext['sound'],reduced:boolean):Stage{
  const plan=platformPlan(r);
  let run=new Traverse(plan);
  function photo(code:string){
    const img=new Image();
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(code);
    return img;
  }
  const bg=photo(platformBackdrop(r)),part=photo(iceOrGear(plan.clock));
  // The landscape never moves relative to the course. Rasterize it once
  // at native size, then let the camera scroll across the same pixels.
  let landscape:HTMLCanvasElement|undefined;
  function showLandscape(){
    if(!bg.complete||!bg.naturalWidth)return;
    if(!landscape){
      const sheet=document.createElement('canvas');
      sheet.width=plan.width;sheet.height=540;
      const context=sheet.getContext('2d');
      if(!context){c.drawImage(bg,0,0);return;}
      context.drawImage(bg,0,0);
      landscape=sheet;
    }
    c.drawImage(landscape,0,0);
  }
  function show(img:HTMLImageElement,x:number,y:number,w:number,h:number){
    if(img.naturalWidth)c.drawImage(img,x,y,w,h);
  }
  function orb(x:number,y:number,radius:number,ink:string){
    c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.fillStyle=ink;c.fill();
  }
  function goal(x:number,y:number,upper:boolean){
    orb(x,y,25,'#152039');orb(x,y,23,upper?'#fee59a':'#abf7db');orb(x,y,20,'#233559');
    show(sprites[2],x-16,y-16,32,32);
  }
  function paint(){
    const {clock,width,steps}=plan,t=reduced?0:run.elapsed;
    c.save();c.translate(-Math.floor(run.camera),0);
    c.fillStyle='#253651';c.fillRect(0,0,width,540);
    showLandscape();
    for(const [i,[x,y]] of steps.entries()){
      if(x<run.camera-200||x>run.camera+1090)continue;
      if(clock){
        const open=run.open(i),gate=x+153;
        c.fillStyle='#271e2c';c.fillRect(gate-11,0,22,open?130:291);
        c.fillStyle='#db9145';c.fillRect(gate-4,0,8,open?130:291);
        show(part,gate-68,open?55:230,136,136);
        // A second signal below the gate retains its shape in monochrome.
        orb(gate,382,17,'#182638');c.fillStyle=open?'#9efad4':'#ffab69';
        if(open)orb(gate,382,8,'#9efad4');
        else{c.beginPath();c.moveTo(gate-10,377);c.lineTo(gate+10,377);c.lineTo(gate,390);c.fill();}
      }else{
        const age=run.fracture[i]<0?-1:run.elapsed-run.fracture[i];
        if(age>=.69)c.globalAlpha=.17;
        show(part,x-78+(age>0&&age<.69?Math.sin(t*52)*3:0),y-30,156,102);
        c.globalAlpha=1;
        if(age>=0&&age<.69){c.fillStyle='#ffe090';c.fillRect(x-68,y-12,136*(1-age/.69),5);}
      }
      if(!run.found.has(i)){
        if(i===run.next){
          const top=clock?297:y-166;
          c.beginPath();c.moveTo(x-15,top-46);c.lineTo(x,top-34);c.lineTo(x+15,top-46);
          c.lineJoin='round';c.lineWidth=11;c.strokeStyle='#192638';c.stroke();
          c.lineWidth=6;c.strokeStyle='#ffda72';c.stroke();
        }
        if(!clock){
          c.strokeStyle='#bff6f0';c.lineWidth=2;c.setLineDash([4,9]);
          c.beginPath();c.moveTo(x,y-166);c.lineTo(x+115,386);c.stroke();c.setLineDash([]);
          const mid=(y+220)/2;
          orb(x+57,mid,17,'#16243e');
          c.font='bold 15px sans-serif';c.fillStyle='#fff5d9';c.textAlign='center';
          c.fillText('or',x+57,mid+4);
          goal(x+115,386,false);
        }
        goal(x,(clock?297:y-166)+Math.sin(t*3+i)*3,true);
      }else{
        orb(x,y-70,13,'#193244');c.strokeStyle='#9df7d6';c.lineWidth=4;
        c.beginPath();c.moveTo(x-7,y-70);c.lineTo(x-1,y-65);c.lineTo(x+7,y-76);c.stroke();
      }
    }
    for(let j=0;j<38;j++)orb(run.camera+(j*139+37*t)%960,(41*j+18*t)%530,1+j%2,'#fffbd7a3');
    orb(run.x,run.y,25,'#10203888');
    show(sprites[0],run.x-18,run.y-22,36,44);
    c.restore();
  }
  return {canReplay:()=>run.complete,step(dt,keys,pressed){
    if(dt&&pressed.has('KeyE')&&run.complete)run=new Traverse(plan);
    run.tick(dt,Number(keys.has('KeyD'))-Number(keys.has('KeyA')),pressed.has('Space'),keys.has('Space'),sound);
    paint();
    return run.label();
  },dispose(){
    if(landscape)landscape.width=0;
    landscape=undefined;
  }};
}
