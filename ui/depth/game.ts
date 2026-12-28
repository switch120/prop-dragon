import {originalThemes,palettes,type Recipe} from '../foundation';

export type Point={x:number;z:number};
export type Foe=Point&{kind:'spire'|'raider'|'boss';hp:number;max:number;wind:number;hit:number;wait:number;strike:number;face:number};
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(n,b));
type Cue='pulse'|'jump'|'pickup';

// Simulate on the floor in world coordinates. Depth compression and height
// belong only to the camera. Bake encounters into the editable Godot project.
export function depthPlan(r:Recipe){
  let seed=r.seed;
  const roll=(n:number)=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>10)%n;
  const vault=r.scenario==='vault';
  const rooms=Array.from({length:vault?2:r.count},(_,i)=>{
    const shift=roll(4);
    const sites=[[206,130],[736,349],[758,115],[212,350]];
    const n=vault?(i?Math.ceil(r.count/2):Math.floor(r.count/2)):i===r.count-1?2:i===0?2:3;
    return Array.from({length:n},(_,j)=>{
      const [x,z]=sites[(shift+j)%4];
      return vault?[x+roll(61)-30,z+roll(31)-15]:[i*650+420+j*129+roll(80),85+(j*136+roll(90)+shift*85)%325];
    });
  });
  return {vault,rooms,count:r.count,speed:135+23*r.speed,pixel:!!r.pixel,
    tint:r.theme===originalThemes[r.scenario!]?'':palettes[r.theme][2]};
}
export type Plan=ReturnType<typeof depthPlan>;

export class Run{
  hero={x:0,z:0};
  foes:Foe[]=[];
  loot:Point[]=[];
  shots:(Point&{dx:number;dz:number;life:number})[]=[];
  sparks:(Point&{life:number;size:number;color:string})[]=[];
  danger?:Point&{life:number};
  warning=0;
  stage=0;score=0;hp=8;face=1;clock=0;step=0;immune=0;special=0;jump=0;cool=0;combo=0;chain=0;spawn=0;scroll=0;
  active=false;won=false;
  constructor(readonly plan:Plan,private sound:(cue:Cue)=>void=()=>{}){this.start();}
  get vault(){return this.plan.vault;}
  get clear(){return !this.foes.length&&!this.loot.length;}
  get over(){return this.won||this.hp<=0;}
  get label(){
    const text=this.vault?'Sigils':'Waves';
    const state=this.won?(this.vault?'Vault escaped':'Harbor freed'):this.hp<=0?'Fallen':this.clear?(this.vault?'Enter the sun door':'Move right'):this.vault?'Vault '+(this.stage+1):this.stage===this.plan.count-1?'Admiral Ink':'Wharf';
    return state+' · '+text+' '+this.score+' / '+this.plan.count+' · HP '+this.hp+' / 8'+(this.over?' · R to replay':'');
  }
  private start(){
    if(this.vault||!this.stage)this.hero={x:this.vault?480:155,z:this.vault?395:258};
    this.spawn=2.6;this.warning=1.55;this.danger=undefined;
    for(const [i,[x,z]] of this.plan.rooms[this.stage].entries()){
      this.add(x,z,this.vault?'spire':!i&&this.stage===this.plan.count-1?'boss':'raider');
    }
    if(this.vault){this.add(480,110,'raider');if(this.stage)this.add(480,245,'raider');}
  }
  private add(x:number,z:number,kind:Foe['kind']){
    const hp=kind==='boss'?22:kind==='spire'?9:this.vault?3:7;
    this.foes.push({kind,x,z,hp,max:hp,wait:.45,wind:0,hit:0,strike:0,face:x>this.hero.x?-1:1});
  }
  private flash(at:Point,size:number,color:string){
    this.sparks.push({x:at.x,z:at.z,life:.3,size,color});
  }
  private hit(f:Foe,power:number){
    f.hp-=power;f.hit=.13;
    this.flash(f,43,'#ffe698');
    if(f.kind==='raider'){
      f.x=clamp(f.x+Math.sign(f.x-this.hero.x)*power*17,this.scroll+50,this.scroll+910);
      f.wait=.23;f.wind=0;
    }
    if(f.hp<=0){
      if(f.kind==='spire')this.loot.push({x:f.x,z:f.z});
      this.flash(f,90,'#ff9843');
    }
  }
  private burst(radius:number){
    this.sound('jump');this.flash(this.hero,radius,'#62fff6');
    for(const f of this.foes)if(f.hp>0&&distance(f,this.hero)<radius)this.hit(f,3);
  }
  private attack(){
    const h=this.hero;
    const closest=this.foes.filter(f=>f.hp>0).sort((a,b)=>distance(a,h)-distance(b,h))[0];
    if(!closest)return;
    this.sound('pulse');
    const target=this.vault?closest:this.foes.find(f=>f.hp>0&&Math.abs(f.z-h.z)<70&&Math.abs(f.x-h.x)<139)??closest;
    const dx=target.x-h.x,dz=target.z-h.z;
    this.face=Math.sign(dx)||this.face;
    if(this.vault){
      const d=distance(target,h)||1;
      this.shots.push({...h,dx:dx/d*625,dz:dz/d*625,life:1.8});
      this.cool=.29;
    }else{
      this.combo=this.chain>0?this.combo%3+1:1;this.chain=.75;
      this.cool=this.combo===3?.56:.32;
      for(const f of this.foes)if(f.hp>0&&Math.abs(f.z-h.z)<70&&Math.abs(f.x-h.x)<139&&(f.x-h.x)*this.face>=-32)
        this.hit(f,this.combo===3?3:1);
    }
  }
  // A spire brands a spot on the floor. The admiral sweeps a whole lane.
  // Both commit to the old position so a sidestep or a timed leap works.
  private hazards(dt:number){
    const source=this.foes.some(f=>f.kind==='spire'||f.kind==='boss');
    if(!source){this.danger=undefined;return;}
    this.warning-=dt;
    if(this.warning<=0){
      this.danger={...this.hero,life:1};
      this.warning=this.vault&&!this.stage?3.2:2.45;
    }
    const mark=this.danger;
    if(!mark)return;
    mark.life-=dt;
    if(mark.life>0)return;
    this.danger=undefined;
    this.flash(mark,110,'#ff5431');
    const inside=this.vault?distance(this.hero,mark)<106:Math.abs(this.hero.z-mark.z)<90;
    if(inside&&this.immune<=0){this.hp=Math.max(0,this.hp-2);this.immune=.95;this.sound('pulse');}
  }
  tick(dt:number,x:number,z:number,fire:boolean,skill:boolean){
    if(this.over)return;
    if(!this.active&&!x&&!z&&!fire&&!skill)return;
    this.active=true;this.clock+=dt;
    this.immune-=dt;this.cool-=dt;this.special-=dt;this.chain-=dt;
    const h=this.hero,v=this.vault,len=Math.hypot(x,z)||1;
    if(x||z)this.step+=dt*13;
    if(x)this.face=Math.sign(x);
    h.x=clamp(h.x+x*this.plan.speed*dt/len,this.scroll+(v?94:55),this.scroll+(v?866:905));
    h.z=clamp(h.z+z*this.plan.speed*dt/len,40,451);
    if(!v)this.scroll=Math.max(this.scroll,Math.min(this.stage*650+145,h.x-400,this.scroll+dt*450));
    if(skill&&this.special<=0){
      this.special=v?3:2.2;this.immune=.65;
      if(v)this.burst(215);
      else{this.jump=.54;this.sound('jump');}
    }
    if(this.jump>0){
      this.jump=Math.max(0,this.jump-dt);
      if(!this.jump)this.burst(183);
    }
    if(fire&&this.cool<=0&&!this.jump)this.attack();
    for(const b of this.shots){
      b.x+=b.dx*dt;b.z+=b.dz*dt;b.life-=dt;
      const target=this.foes.find(f=>f.hp>0&&distance(f,b)<36);
      if(target){this.hit(target,1);b.life=0;}
    }
    this.shots=this.shots.filter(b=>b.life>0);
    this.foes=this.foes.filter(f=>f.hp>0);
    this.sparks=this.sparks.filter(s=>(s.life-=dt)>0);
    for(const f of this.foes){
      f.hit-=dt;f.strike-=dt;f.wait-=dt;
      if(f.kind==='spire')continue;
      const boss=f.kind==='boss',reach=boss?145:v?53:90;
      const d=distance(f,h);
      if(f.wind>0){
        f.wind=Math.max(0,f.wind-dt);
        if(f.wind===0){
          f.strike=.22;f.wait=.74;this.flash(f,reach+20,'#ff6668');
          if(d<reach+20&&this.immune<=0){
            this.hp=Math.max(0,this.hp-(boss?2:1));this.immune=.95;this.sound('pulse');
          }
        }
      }else if(f.wait<=0){
        f.face=Math.sign(h.x-f.x)||f.face;
        if(d<reach)f.wind=boss?.63:.4;
        else{
          const amount=dt*(v?88:boss?131:110)/d;
          f.x+=(h.x-f.x)*amount;f.z+=(h.z-f.z)*amount;
        }
      }
    }
    this.hazards(dt);
    if(this.hp<=0)return;
    if(v){
      this.spawn-=dt;
      const spires=this.foes.filter(f=>f.kind==='spire');
      if(this.spawn<=0&&spires.length&&this.foes.length<spires.length+5){
        const at=spires[Math.floor(this.clock)%spires.length];
        this.add(at.x,at.z+18,'raider');this.spawn=this.stage?2.45:3.5;
      }
      this.loot=this.loot.filter(item=>{
        if(distance(item,h)>56)return true;
        this.score++;this.hp=Math.min(8,this.hp+1);this.sound('pickup');return false;
      });
      if(this.clear&&Math.abs(h.x-480)<94&&h.z<82){
        if(this.stage)this.won=true;
        else{this.stage++;this.shots=[];this.start();}
        this.sound('pickup');
      }
    }else if(this.clear){
      if(this.score===this.stage){
        this.score++;this.hp=Math.min(8,this.hp+2);this.sound('pickup');
      }
      if(this.score===this.plan.count)this.won=true;
      else if(h.x>this.stage*650+835){this.stage++;this.start();}
    }
  }
}
