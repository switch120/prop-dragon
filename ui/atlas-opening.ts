import type {Round} from './atlas';

// The opening renderer samples the completed move. It never delays a command,
// changes the board, or writes display coordinates back to the controller.
export class OpeningMotion {
  age=1;
  originX=0;originY=0;
  source=-1;
  facing=1;
  stride=0;steer=0;
  travelX=0;travelY=0;
  trail:{x:number;y:number;age:number}[]=[];
  private distance=0;

  action(s:Round,dx:number,dy:number,key:string){
    const {x,y,turn,focus,score}=s;
    s.action(dx,dy,key);
    if(s.night||!s.b.after)return;
    if(key==='KeyU')this.age=1;
    else if(s.b.game==='cinder'&&s.focus!==focus){this.age=0;this.steer=s.focus-focus;}
    else if(turn!==s.turn||(s.b.game==='corsair'&&score!==s.score)){
      this.age=0;
      this.source=focus;
      this.originX=x;this.originY=y;
      if(s.b.game==='burrow'&&dx)this.facing=dx;
    }
  }

  step(s:Round,dt:number,x:number,y:number,reduced:boolean){
    if(reduced||s.night||!s.b.after){
      this.age=1;this.trail.length=0;
      this.travelX=this.travelY=this.stride=this.distance=0;
      return;
    }
    this.age=Math.min(1,this.age+dt);
    if(!dt||!(s.b.game==='kindle'||s.b.game==='trench'))return;
    const dx=s.x-x,dy=s.y-y,dist=Math.hypot(dx,dy);
    this.travelX=dist?dx/dist:0;this.travelY=dist?dy/dist:0;
    for(const spot of this.trail)spot.age+=dt;
    while(this.trail.length&&this.trail[0].age>=.65)this.trail.shift();
    if(!dist)return;
    this.stride+=dist/7;
    this.distance+=dist;
    if(this.distance>=17){
      this.distance%=17;
      const side=Math.sin(this.stride)>0?4:-4;
      this.trail.push({x:x-side*this.travelY,y:y+side*this.travelX,age:0});
    }
  }
}
