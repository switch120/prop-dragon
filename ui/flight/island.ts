// The Bell of Emberfall. Island coordinates are measured from Copper's feet, Y up.
// Keep this simulation independent of the frame rate, the DOM and editable kits.
export const ledges=[
  [-660,1190,0],[1510,2420,90],[2700,3440,206],[3650,4740,100],
  [5350,6080,210],[6510,7280,380],[7670,8890,310],[9710,11420,995],
  [2150,2480,405,1],[3160,3570,525,1],[5750,6040,507,1],[7070,7460,685,1],[8020,8480,600,1]
];
export const fires=[[900,0],[4290,100],[8550,310]];
const roosts=[[2060,300],[3170,399],[4060,340],[5820,420],[7020,609],[8130,528]];
export type Cue='jump'|'puff'|'wake'|'rush'|'hit'|'quill'|'warn'|'strike'|'bell';
export type Action='left'|'right'|'jump'|'fire'|'dash';
export const dt=1/60;
const approach=(value:number,target:number,rate:number)=>value+Math.sign(target-value)*Math.min(Math.abs(target-value),rate*dt);
function smooth(t:number){
  t=Math.min(1,t);
  return t*t*(3-2*t);
}
function owl([x,y]:number[],index:number){
  const guard=index===roosts.length-1;
  return {x,y,homeX:x,homeY:y,startX:x,startY:y,tx:x,ty:y,guard,index,hp:guard?4:2,
    phase:'watch' as 'watch'|'warn'|'dive'|'return',clock:0,flash:0};
}
type Owl=ReturnType<typeof owl>;

export class Island {
  x=360; y=0; vx=0; vy=0; face=1; floor=0; grounded=true;
  hp=4; immunity=0; ready=true; flap=0; dash=0; cooldown=0; breath=0;
  time=0; won=false; falls=0; flames=0;
  birds=roosts.map(owl);
  feathers=[[2330,506],[3400,626],[5870,608],[7270,786],[8270,701]];
  shots:{x:number;y:number;vx:number;vy:number;age:number}[]=[];
  private safe=[360,0];
  private airDash=true;
  private coyote=.12;
  private buffer=0;
  private held=false;

  constructor(private cue:(name:Cue)=>void=()=>{}){}
  get keeper(){return this.birds.find(b=>b.guard);}
  get wind(){return this.flames===3 && this.x>8800 && this.x<9590 && this.y<1270 && this.y>-320;}
  get hint(){
    if(this.won)return 'You rang the Bell of Emberfall!';
    if(!this.flames)return 'Breathe fire toward the first brazier to wake your wings.';
    if(this.flames===3)return this.x<9710?'Ride the blue wind up, then glide right.':'Reach the bell!';
    if(this.x>7250 && this.keeper)return this.keeper.phase==='return'?'Shield down! Face the keeper and breathe fire.':'Dash through the dive. Fire when the shield drops.';
    if(Math.abs(fires[this.flames][0]-this.x)<580)return 'Breathe fire to light the next brazier.';
    return this.flames===1?'Jump again in midair to flap. Hold to glide.':'Jump near the edge, flap at the top, then hold to glide.';
  }
  private respawn(){
    if(this.hp<=0){
      this.hp=4;
      if(this.flames){
        const [x,y]=fires[this.flames-1];
        this.safe=[x-145,y];
      }else this.safe=[360,0];
    }
    [this.x,this.y]=this.safe;
    this.vx=this.vy=this.dash=this.flap=this.cooldown=this.buffer=0;
    this.face=1;this.grounded=this.ready=this.airDash=true;this.floor=this.y;
    this.coyote=.12;this.immunity=1.75;this.shots=[];
    for(const b of this.birds){b.x=b.homeX;b.y=b.homeY;b.phase='watch';b.clock=0;}
    this.cue('wake');
  }
  private light(){
    this.safe=[fires[this.flames][0]-150,fires[this.flames][1]];
    this.flames++;this.hp=4;this.cue('wake');
  }
  private get target(){return this.flames===2 && this.keeper?undefined:fires[this.flames];}
  private shoot(){
    this.breath=.335;
    const x=this.x+this.face*(this.grounded?103:130),y=this.y+(this.grounded?136:112);
    let dx=this.face*660,dy=0,best=800;
    for(const b of this.birds){
      const d=Math.hypot(b.x-x,b.y-y);
      if((b.x-x)*this.face>=-65 && Math.abs(b.y-y)<245 && d<best){
        dx=b.x-x;dy=b.y-y;best=d;
      }
    }
    const fire=this.target;
    if(fire){
      const fx=fire[0]-x,fy=fire[1]+120-y;
      if(Math.abs(this.x-fire[0])<250 && Math.abs(this.y-fire[1])<175)this.light();
      else if(Math.abs(fy)<200 && fx*this.face>=-155 && Math.hypot(fx,fy)<best){dx=fx;dy=fy;}
    }
    const speed=1220/Math.max(1,Math.hypot(dx,dy));
    this.shots.push({x,y,vx:dx*speed,vy:dy*speed,age:0});
    this.cue('puff');
  }
  private strike(b:Owl,amount:number){
    b.hp-=amount;b.flash=.13;this.cue('strike');
    if(b.hp<=0)this.birds=this.birds.filter(other=>other!==b);
  }
  private combat(){
    this.shots=this.shots.filter(s=>{
      s.x+=s.vx*dt;s.y+=s.vy*dt;s.age+=dt;
      if(s.age>.56)return false;
      const fire=this.target;
      if(fire && Math.hypot(s.x-fire[0],s.y-fire[1]-120)<88){this.light();return false;}
      const b=this.birds.find(o=>Math.hypot(s.x-o.x,s.y-o.y)<(o.guard?120:88));
      if(!b)return true;
      if(!b.guard || b.phase==='return')this.strike(b,1);
      return false;
    });
    const distance=(b:Owl)=>Math.hypot(this.x-b.x,this.y+92-b.y);
    for(const b of this.birds){
      b.clock+=dt;b.flash-=dt;
      switch(b.phase){
        case 'watch':
          b.x=b.homeX+75*Math.sin(this.time*1.7+b.index);
          b.y=b.homeY+25*Math.sin(this.time*2.8+b.index);
          if(distance(b)<(b.guard?800:655) && this.immunity<1){
            b.phase='warn';b.clock=0;b.tx=this.x;b.ty=this.y+92;this.cue('warn');
          }
          break;
        case 'warn':
          if(b.clock<.39){b.tx=this.x;b.ty=this.y+92;}
          if(b.clock>.8){
            const scale=140/Math.max(1,Math.hypot(b.tx-b.x,b.ty-b.y));
            b.tx+=(b.tx-b.x)*scale;b.ty+=(b.ty-b.y)*scale;
            b.startX=b.x;b.startY=b.y;b.clock=0;b.phase='dive';
          }
          break;
        case 'dive':{
          const t=smooth(b.clock/.54);
          b.x=b.startX+(b.tx-b.startX)*t;b.y=b.startY+(b.ty-b.startY)*t;
          const counter=this.dash>0 && distance(b)<170;
          if(counter)this.strike(b,2);
          else if(this.immunity<=0 && distance(b)<(b.guard?120:92)){
            this.hp--;this.immunity=1.55;this.cue('hit');
            this.vx=280*Math.sign(this.x-b.x);this.vy=290;this.grounded=false;
            if(!this.hp){this.respawn();return;}
          }
          if(counter || b.clock>.54){b.phase='return';b.clock=0;b.startX=b.x;b.startY=b.y;}
          break;
        }
        case 'return':{
          const u=b.clock/(b.guard?2.5:1.45),t=smooth(u);
          b.x=b.startX+(b.homeX-b.startX)*t;b.y=b.startY+(b.homeY-b.startY)*t+80*Math.sin(Math.PI*u);
          if(u>=1){b.phase='watch';b.clock=0;}
        }
      }
    }
  }
  private move(){
    const from=this.x;
    let top=this.y;
    this.x=Math.max(28,Math.min(11110,this.x+this.vx*dt));
    this.y+=this.vy*dt;
    const gate=fires[this.flames];
    if(gate && this.x>gate[0]+195){this.x=gate[0]+195;this.vx=0;}
    for(const [a,b,h,small] of ledges){
      if(small || this.y>h)continue;
      const left=from<a && this.x>=a,right=from>b && this.x<=b;
      if(!left && !right)continue;
      if(this.y>h-35 && this.vy<=0)top=h;
      else if(this.y<=h-35){this.x=left?a-1:b+1;this.vx=0;}
    }
    this.grounded=false;
    for(const [a,b,h,small] of ledges){
      if(this.x<a-14 || this.x>b+14 || this.vy>0 || top<h-.01 || this.y>h)continue;
      this.y=this.floor=h;this.vy=0;this.grounded=this.ready=this.airDash=true;
      if(!small && this.x>a+85 && this.x<b-85)this.safe=[this.x,h];
      break;
    }
  }
  step(axis:number,jump:boolean,hold:boolean,fire:boolean,dodge:boolean){
    if(this.won)return;
    this.time+=dt;this.immunity-=dt;this.cooldown-=dt;this.breath-=dt;this.dash-=dt;this.flap-=dt;
    this.coyote=this.grounded?.105:this.coyote-dt;
    this.buffer=jump?.125:this.buffer-dt;
    if(axis && this.dash<=0)this.face=Math.sign(axis);
    if(dodge && this.cooldown<=0 && this.airDash){
      this.dash=.175;this.cooldown=.81;this.airDash=this.grounded;
      this.immunity=Math.max(.30,this.immunity);this.cue('rush');
    }
    if(this.dash>0){this.vx=this.face*1170;this.vy=0;}
    else{
      this.vx=approach(this.vx,axis*552,this.grounded?3750:2450);
      if(this.buffer>0 && (this.coyote>0 || (this.ready && this.flames))){
        if(this.coyote>0){this.vy=902;this.cue('jump');}
        else{this.ready=false;this.flap=.47;this.vy=786;this.cue('rush');}
        this.coyote=this.buffer=0;this.grounded=false;
      }
      if(!hold && this.held && this.vy>540 && this.flap<=0)this.vy=540;
      if(this.wind){this.vy=approach(this.vy,970,3350);this.ready=this.airDash=true;}
      else this.vy=Math.max(hold && this.flames && !this.grounded?-260:-1340,this.vy-1850*dt);
    }
    this.held=hold;
    this.move();
    if(this.y<this.floor-385){this.falls++;this.hp--;this.respawn();return;}
    if(fire && this.breath<=0)this.shoot();
    this.combat();
    this.feathers=this.feathers.filter(([x,y])=>{
      if(Math.hypot(x-this.x,y-this.y-110)>=122)return true;
      this.hp=Math.min(4,this.hp+1);this.cue('quill');return false;
    });
    if(this.flames===3 && this.x>10425 && this.y>=990){
      this.won=true;this.shots=[];this.cue('bell');
    }
  }
}
