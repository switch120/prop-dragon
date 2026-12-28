import type {Recipe} from './foundation';

// Distances are in world metres. Both runtimes use these resolved coordinates.
// A leg is relative to the previous goal, independent of where a player stood
// when taking a long shot. Short routes still leave room to steer after a gust.
export function actionLegs(r:Recipe,pads:number[][]){
  return pads.map(([x,z],i)=>{
    const start=pads[i-1]??[0,0],sx=start[0],sz=start[1],d=Math.hypot(x-sx,z-sz);
    const fx=(x-sx)/d,fz=(z-sz)/d,rx=-fz,rz=fx;
    const at=(along:number,across=0)=>[sx+fx*along+rx*across,sz+fz*along+rz*across];
    const side=(i+r.seed)%2?-1:1;
    const vent=[at(d/2,4),at(d/2,-4),at(d/2,3),at(d/2,-3)]
      .filter(([u,v])=>Math.max(Math.abs(u),Math.abs(v))<25&&pads.every(([a,b])=>Math.hypot(a-u,b-v)>2.2));
    const nearer=vent.slice(0,2).sort((a,b)=>Math.hypot(...a)-Math.hypot(...b));
    const mark=at(Math.min(d-4,Math.max(2,d*.45)));
    // Put the inlet off the direct route, alternating sides. Mirror any
    // approach that would land outside the camera's playable perimeter.
    const offset=i===0?5.75:4;
    const inlet=at(d*.25,offset*side);
    const origin=at(d-3.6,4.8*side);
    const inside=(p:number[])=>Math.max(Math.abs(p[0]),Math.abs(p[1]))<23;
    return {start,goal:[x,z],f:[fx,fz],right:[rx,rz],d,
      vent:i===0&&r.scenario==='reactor'?at(d*.78,3.6):nearer[0]??at(d/2),breaker:at(d-4,side*2.6),side,
      inlet:inside(inlet)?inlet:at(d*.25,-offset*side),launch:at(Math.min(d*.8,d-3.35)),
      gap:mark,ramp:[mark[0]-fx*1.6,mark[1]-fz*1.6],
      spawn:i===0?at(d+4.8,3.6*side):inside(origin)?origin:at(d-3.6,-4.8*side)};
  });
}

export type Leg=ReturnType<typeof actionLegs>[number];
export type Signals={right:number;back:number;turn:number;space:boolean;fire:boolean};
type Sound=(event:'jump'|'pickup'|'pulse'|'bonus')=>void;
const compass=['↑','↗','→','↘','↓','↙','←','↖'];
const clamp=(n:number)=>Math.min(26,Math.max(-26,n));

export class ActionRun{
  readonly game;
  readonly legs;
  readonly budget;
  readonly shooter;
  readonly range;
  x=0;z=0;y=0;yaw=0;dy=0;
  ticks=0;time=0;score=0;phase=0;
  notice='';flash=0;
  hot=false;lock=0;armed=false;powered=false;spent=false;
  leap=0;takeoff=[0,0];crossed=false;boosts=0;
  constructor(readonly recipe:Recipe,pads:number[][],readonly sound:Sound=()=>{}){
    this.game=recipe.scenario!;
    this.shooter=recipe.mode==='shooter';
    this.range=this.game==='swarm'?14:8;
    this.legs=actionLegs(recipe,pads);
    // Remixes can put eight objectives on a 15-second map at walking speed.
    // Give the optional round a traversable minimum. The opening is unchanged.
    this.budget=this.shooter||this.game==='rally'?Math.max(recipe.seconds,
      Math.ceil(this.legs.reduce((s,l)=>s+l.d,0)*1.35/recipe.speed)+recipe.count*4):0;
    this.time=this.budget*60;
  }
  get leg(){return this.legs[Math.min(this.score,this.legs.length-1)];}
  get won(){return this.score===this.legs.length;}
  get stopped(){return this.won||!!this.budget&&this.time<=0;}
  get open(){return this.powered&&(this.score<2||this.phase%300<180);}
  get hook(){return this.score>=3&&this.phase%240>=120&&this.phase%240<180;}
  get goal(){
    const {goal,spawn,right,side}=this.leg;
    if(this.game!=='swarm')return goal;
    const t=this.phase%240/240;
    const sway=side*(this.score<3?0:3*Math.sin(Math.max(0,t-.5)*Math.PI*2));
    return goal.map((g,i)=>spawn[i]+t*(g-spawn[i])+sway*right[i]);
  }
  get prop(){
    const l=this.leg;
    switch(this.game){
      case 'umbra':return l.breaker;
      case 'airmail':return l.inlet;
      case 'reactor':return l.vent;
      case 'rally':return l.ramp;
      default:return l.goal;
    }
  }
  distance([x,z]:number[]){return Math.hypot(x-this.x,z-this.z);}
  angle([x,z]:number[]){return Math.atan2(x-this.x,this.z-z)+this.yaw;}
  aim([x,z]:number[]){
    const a=x-this.x,b=z-this.z;
    return Math.hypot(a,b)<=this.range&&a*Math.sin(this.yaw)+b*Math.cos(this.yaw)<0&&
      Math.abs(a*Math.cos(this.yaw)-b*Math.sin(this.yaw))<.62;
  }
  private tell(message:string){this.notice=message;this.flash=65;}
  private award(){
    this.sound('pickup');this.score++;
    this.spent=this.armed=this.powered=this.crossed=false;
    this.hot=this.game==='reactor'&&this.score>=2&&!this.won;
    this.lock=this.phase=this.leap=0;
    if(this.game==='rally')this.time+=480;
  }
  private shoot(){
    if(this.lock)return;
    const target=this.aim(this.goal),part=this.aim(this.prop);
    if(this.game==='umbra'){
      if(part&&!this.powered){this.powered=true;this.phase=0;this.sound('bonus');return;}
      if(!target||!this.open){this.time=Math.max(0,this.time-180);this.tell('Deflected −3s');this.sound('pulse');return;}
    }else if(this.game==='swarm'){
      if(!target&&part&&!this.armed){this.armed=true;this.sound('bonus');return;}
    }else if(this.hot&&target){
      this.hot=false;this.lock=120;this.sound('bonus');return;
    }
    this.sound('pulse');
    if(target)this.award();
  }
  // Ticks, not display frames, determine all time-sensitive decisions.
  tick(input:Signals){
    if(this.stopped)return;
    this.ticks++;this.phase++;
    if(this.budget&&--this.time===0)return;
    if(this.flash)this.flash--;
    if(this.lock)this.lock--;
    const {right,back,turn,space,fire}=input,oldX=this.x,oldZ=this.z;
    this.yaw+=turn/30;
    const lift=this.game==='airmail',rally=this.game==='rally';
    const amount=this.recipe.speed*(lift&&space?1.85:1)/60/Math.max(1,Math.hypot(right,back));
    const s=Math.sin(this.yaw),c=Math.cos(this.yaw),leg=this.leg;
    this.x=clamp(oldX+amount*(right*c+back*s));
    this.z=clamp(oldZ+amount*(back*c-right*s));
    if(this.shooter){
      if(this.hot&&this.distance(leg.vent)<=1.5){
        this.hot=false;this.tell('Vent cooled');this.sound('bonus');this.boosts++;
      }
      const before=this.score;
      if(fire)this.shoot();
      if(this.game==='swarm'&&this.armed&&before===this.score&&this.phase%240===0){
        this.tell('Pollen catch');this.award();this.boosts++;
      }
      return;
    }
    if(lift){
      if(!this.spent&&!space&&this.distance(leg.inlet)<=1.5){
        this.spent=true;this.leap=15;this.takeoff=[this.x,this.z];this.sound('bonus');this.boosts++;
        this.tell('Updraft!');
      }
      if(this.leap){
        const t=(16-this.leap--)/15;
        this.x=this.takeoff[0]*(1-t)+leg.launch[0]*t;this.z=this.takeoff[1]*(1-t)+leg.launch[1]*t;
        this.y=2.65*Math.sin(Math.PI*t);return;
      }
    }
    if(rally){
      const along=(x:number,z:number)=>(x-leg.gap[0])*leg.f[0]+(z-leg.gap[1])*leg.f[1];
      const lateral=(this.x-leg.gap[0])*leg.right[0]+(this.z-leg.gap[1])*leg.right[1];
      if(fire&&this.y===0){
        this.dy=7;this.sound('jump');
        this.leap=this.distance(leg.ramp)<1.9&&along(oldX,oldZ)<-.6?1:0;
      }
      this.dy-=.3;this.y=Math.max(0,this.y+this.dy/60);
      const forward=along(this.x,this.z);
      if(Math.abs(forward)<.58&&Math.abs(lateral)<2.7&&this.y<=.025){
        if(Math.abs(along(oldX,oldZ))<.58){
          this.x=leg.ramp[0];this.z=leg.ramp[1];
        }else{this.x=oldX;this.z=oldZ;}
        this.tell('Jump or detour');
      }
      if(this.leap&&forward>=.58&&Math.abs(lateral)<2.7&&this.y>0)this.crossed=true;
      if(!this.y&&this.leap){
        if(!this.spent&&this.crossed&&forward>=.58){
          this.spent=true;this.time+=240;this.sound('bonus');this.tell('Clean landing +4s');this.boosts++;
        }
        this.leap=0;this.crossed=false;
      }
    }
    if((lift||rally&&!this.y)&&this.distance(leg.goal)<=(lift?2.9:1.5)+.0001)this.award();
  }
  label(){
    const n=this.score+' / '+this.legs.length;
    if(this.stopped)return (this.won?'Complete · ':'Time up · ')+n+' · E replay · R restart';
    const t=this.budget?' · '+Math.ceil(this.time/60)+'s':'';
    let target=this.goal,hint='';
    switch(this.game){
      case 'umbra':
        if(!this.powered){target=this.prop;hint='Shoot breaker';}
        else hint=this.open?'Core open'+(this.score>=2?' '+Math.ceil((180-this.phase%300)/60)+'s':''):'Wait '+Math.ceil((300-this.phase%300)/60)+'s';
        break;
      case 'reactor':hint=this.lock?'Cooling '+Math.ceil(this.lock/60)+'s':'Shoot core';break;
      case 'swarm':hint=this.armed?'Armed '+Math.ceil((240-this.phase%240)/60)+'s':this.aim(this.goal)?'Beetle':this.aim(this.prop)?'Arm pod':'Bug or pod';break;
      case 'rally':hint=this.spent?'Scarab +8s':'Jump ramp +4s or detour';break;
      case 'airmail':hint=this.spent?'Next hoop':this.distance(this.prop)<3?'Release Space for lift':'Hoop · Optional windsock';break;
    }
    const fire=this.shooter&&!this.lock&&(this.aim(target)||this.game==='swarm'&&!this.armed&&this.aim(this.prop))&&
      !(this.game==='umbra'&&this.powered&&!this.open);
    const guide=this.shooter&&this.distance(target)<=this.range&&!this.aim(target)?
      (Math.sin(this.angle(target))<0?'Aim ←':'Aim →'):this.bearing(target);
    if(this.hot)return n+t+' · Vent '+this.bearing(this.prop)+' or purge core '+(fire?'SHOOT':guide);
    return n+t+' · '+(this.flash?this.notice+' · ':'')+hint+' · '+(fire?'SHOOT':guide);
  }
  private bearing(p:number[]){
    const direction=compass[(Math.round(this.angle(p)*4/Math.PI)%8+8)%8];
    return direction+' '+Math.ceil(this.distance(p))+' m';
  }
}

// Each ornament is expressed once, in local metres, for both scene graphs.
// Materials are unlit for guidance strips, shaded for structural elements.
export type Ornament<Layer extends string>=[Layer,
  'box'|'ring'|'jewel'|'bead',number,number,number,number,number,number,string,number,number,number,number];
export type Part=Ornament<'base'|'motion'|'marker'|'goal'|'cover'|'path'|'steam'>;
export function actionKit(r:Recipe){
  const parts:Part[]=[];
  function add(parent:Part[0],shape:Part[1],x:number,y:number,z:number,w:number,h:number,d:number,color:string,
    rz=0,ry=0,rx=0,opacity=1){
    parts.push([parent,shape,x,y,z,w,h,d,color,rz,ry,rx,opacity]);
  }
  const tau=2*Math.PI;
  const cream='#fff5c6',night='142342',amber='#ffaa25',copper='984729',teal='#25ead3',pink='#ff47a3';
  // A bright edge nested in dark metal is still legible in snowy daylight.
  function band(group:Part[0],x:number,y:number,z:number,radius:number,c:string,flat=false){
    const tilt=flat?-Math.PI/2:0;
    add(group,'ring',x,y,z,radius,radius,.093,night,0,0,tilt);
    add(group,'ring',x,y+(flat?.053:0),z+(flat?0:.053),radius,radius,.06,c,0,0,tilt);
  }
  switch(r.scenario){
    case 'airmail':{
      band('base',0,.19,0,1.4,teal,true);
      for(let i=0;i<6;i++){
        const a=i*tau/6;
        add('base','box',1.4*Math.cos(a),.46,1.4*Math.sin(a),.17,.87,.17,'115563');
        add('base','bead',1.4*Math.cos(a),.94,1.4*Math.sin(a),.24,.24,.24,cream);
      }
      // The middle of the hoop stays empty. A small spiral below the sock
      // marks the optional boost without suggesting a second course.
      for(let i=0;i<9;i++){
        const a=i*.79,radius=1.44;
        const x=radius*Math.sin(a),z=radius*Math.cos(a),y=1.17+i*.18;
        add('motion','jewel',x,y,z,.35,.77,.31,'125370',-.59,a);
        add('motion','jewel',x*1.07,y+.08,z*1.07,.23,.58,.19,i%3===0?cream:'#ffbd2c',-.59,a);
      }
      break;
    }
    case 'rally':{
      add('base','box',0,.045,-1.6,5.4,.07,1.16,'251533');
      for(let i=0;i<12;i++){
        const x=-2.48+i*.45;
        add('base','box',x,.103,-1.65+.15*Math.sin(i),.32,.03,.038,i%3?'#ff7624':'#ffd952');
        for(const s of [-1,1])add('base','box',x,.09,-1.6+s*.58,.41,.09,.16,i%2?cream:night);
      }
      for(const s of [-1,1]){
        add('base','box',s*1.24,.36,0,.19,.24,2.3,night,0,0,.23);
        add('base','box',s*1.24,.5,0,.13,.09,2.3,teal,0,0,.23);
        for(let j=0;j<=2;j++){
          add('base','box',s*1.98,.11,j*.72+1.5,1,.085,.27,night,0,s*.52);
          add('base','box',s*1.98,.16,j*.72+1.5,.84,.045,.14,cream,0,s*.52);
        }
        for(const position of [.62,-.62]){
          add('base','box',s*2.7,.94,-1.6+position,.17,1.88,.17,copper);
          add('base','box',s*2.7,1.68,-1.6+position,.25,.37,.25,teal);
        }
        add('base','box',s*3.02,1.41,-2.18,.69,.41,.07,night);
        add('base','jewel',s*3.02,1.41,-2.12,.48,.24,.055,cream);
      }
      band('goal',0,1.3,0,1.23,teal);
      for(let i=0;i<12;i++){
        const a=i*tau/12;
        add('goal','jewel',1.46*Math.sin(a),1.3+1.46*Math.cos(a),0,.245,.51,.16,i%2?cream:amber,-a);
      }
      break;
    }
    case 'umbra':{
      for(const s of [-1,1]){
        add('base','box',s*.7,1,0,.16,2,.23,night);
        for(const y of [.26,1.76])add('base','bead',s*.7,y,.124,.085,.085,.043,'849ca9');
        add('base','box',s*.52,.06,.16,.14,.12,1.44,'374d63');
        add('marker','box',s*.15,2.29,0,.36,.14,.14,amber,s*.52);
      }
      // The safety shield closes over the yellow strike face once powered.
      add('motion','box',0,.84,.583,1.16,1.2,.135,'192f43',0,0,-.604);
      add('motion','box',0,.845,.68,.89,.87,.036,'526c7e',0,0,-.604);
      for(const s of [-1,1]){
        add('motion','box',0,.86+s*.147,.704-s*.101,.83,.154,.026,'203344',.38,0,-.604);
        // The amber pointer travels with the active target. A paired tick
        // marks the breaker as complete, including during a closed cycle.
        add('goal','box',s*.19,2.94,.19,.46,.15,.15,amber,s*.52);
      }
      add('motion','box',-.135,.835,.778,.33,.097,.032,'#81ffbb',-.73,0,-.604);
      add('motion','box',.094,.89,.74,.55,.097,.032,'#81ffbb',.78,0,-.604);
      for(const s of [-1,1])for(const k of [-1,1])
        add('motion','bead',s*.505,.84+k*.37,.663-k*.256,.075,.075,.062,'688298');
      for(let i=0;i<11;i++){
        add('path','box',0,.049,-(i+.5)/11,.55,.09,.076,night);
        add('path','box',0,.102,-(i+.5)/11,.35,.033,.045,teal);
      }
      for(const s of [-1,1]){
        add('cover','box',s*.743,1,.81,1.44,2.75,.21,'233553');
        add('cover','box',s*1.41,1,.94,.09,2.44,.09,amber);
        add('cover','box',s*.55,1,.97,.12,1.35,.07,'#f24d30',s*.8);
        add('cover','box',s*.55,1,.97,.12,1.35,.07,'#f24d30',-s*.8);
        for(let i=0;i<6;i++)add('cover','box',s*.74,.08+i*.37,.94,1.34,.039,.02,'0a182b');
      }
      band('goal',0,1,.29,1.47,teal);
      break;
    }
    case 'swarm':{
      band('base',0,.08,0,1.3,'#b46fff',true);
      for(let i=0;i<9;i++){
        const a=i*tau/9,x=Math.sin(a),z=Math.cos(a);
        add('base','bead',1.07*x,.3,1.07*z,.51,.42,1.3,i%2?'7435a3':'5448bd',0,a);
        add('base','bead',1.2*x,.48,1.2*z,.32,.28,.68,i%2?'f896e3':'baa0ff',0,a);
        // Open a broad pollen collar when armed. Place the raised stamens
        // beside the seed, clear of the spiral seam and the beetle.
        add('marker','bead',1.18*x,.55,1.18*z,.74,.34,1.07,'ffdf93',0,a,-.33);
      }
      for(const s of [-1,1]){
        add('marker','jewel',1.3*s,1.26,0,.34,2.31,.39,'ffe898',-s*.45);
        add('marker','bead',1.77*s,2.3,0,.41,.41,.41,teal);
      }
      for(let i=0;i<11;i++){
        const t=(i+.5)/11;
        const height=1.06+1.97*Math.sin(Math.PI*t);
        add('path','bead',0,height,-t,.21,.21,.035,night);
        add('path','bead',0,height+.047,-t-.003,.17,.17,.029,cream);
      }
      band('marker',0,2.37,0,2,teal,true);
      for(const s of [-1,1])add('cover','jewel',s*1.58,1.34,0,.4,.89,.23,amber,-s*.59);
      break;
    }
    case 'reactor':{
      // Keep the dock visible, but light its guidance ring only while cooling is possible.
      add('base','ring',0,.093,0,1.45,1.45,.093,night,0,0,-Math.PI/2);
      add('marker','ring',0,.146,0,1.45,1.45,.06,'#ffd560',0,0,-Math.PI/2);
      for(let i=0;i<8;i++){
        const a=i*tau/8;
        add('base','box',1.79*Math.sin(a),.12,1.79*Math.cos(a),.35,.14,.48,night,0,a);
        add('marker','box',1.79*Math.sin(a),.203,1.79*Math.cos(a),.25,.042,.33,cream,0,a);
      }
      for(const s of [-1,1]){
        for(let i=0;i<2;i++)add('steam','box',s*.28,2.14+i*.43,0,.68,.13,.14,amber,s*.55);
        for(let i=0;i<5;i++)add('steam','bead',s*(.8+i*.17),.34+i*.21,0,.27+i*.15,.73,.4+i*.11,cream,s*-.44,0,0,.28);
        for(let i=0;i<3;i++)add('cover','box',s*1.58,.38+i*.57,0,.24,.37,.2,amber,-s*.45);
      }
      band('goal',0,1,0,1.46,pink);
      break;
    }
  }
  return parts;
}
