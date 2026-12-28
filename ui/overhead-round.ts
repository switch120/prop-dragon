import {dist,type Region} from './overhead-plan';

type Sound='pickup'|'pulse'|'jump'|'bonus';
const home=[0,0],bell=[1.5,0];
export const siteName=(i:number)=>i<0?'End':'ABCDEFGH'[i];
export const capacity=(a:number,b:number)=>'▰'.repeat(a)+'▱'.repeat(Math.max(0,b-a));
export const compass=(from:number[],to:number[])=>{
  const heading=Math.atan2(to[0]-from[0],from[1]-to[1]);
  return ['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(heading*4/Math.PI)+8)%8]+' '+Math.ceil(dist(from,to))+'m';
};

export class OverheadRound{
  readonly n:number;
  readonly game:Region['scenario'];
  pos=[0,0];
  yaw=0;
  elapsed=0;
  ticks=0;
  score=0;
  marked=0;
  returned=-1;
  following=-1;
  timid=-1;
  calm=0;
  leap=0;
  ride=0;
  letters=2;
  lowered=false;
  readonly links:number[];
  chain:number[]=[];
  load=1;
  route:number[]=[];
  cursor=0;
  sailed=0;
  leg=0;
  warning=false;

  constructor(readonly plan:Region,readonly sound:(cue:Sound)=>void=()=>{}){
    this.n=plan.pads.length;
    this.game=plan.scenario;
    this.links=plan.pads.map((_,i)=>i===0?1+(plan.seed&1):i<3?this.terminal:i+1===this.n?-1:i+1);
    if(this.game==='post'||this.game==='lotus'||this.game==='spirit')this.pos=[0,6];
  }
  get complete(){return this.score===this.n;}
  get terminal(){return this.n===3?-1:3;}
  get open(){return this.ticks%240<120;}
  get wantsEast(){return this.score<(this.n&~1)&&(this.score%4===1||this.score%4===2);}
  get refilling(){return this.game==='post'&&!this.letters;}
  get escort(){return this.following>=0;}
  get mustCalm(){return this.game==='spirit'&&this.escort&&this.following===this.timid&&this.calm<48;}
  get mustRide(){return this.game==='lotus'&&this.escort&&this.score>0;}
  get stop(){return this.plan.stops[this.following];}
  get choosing(){return this.game==='harbor'&&!this.sailed&&!this.complete;}
  has(i:number){return !!(this.marked&1<<i);}
  near(p:number[],radius=2.35){return dist(this.pos,p)<radius;}
  eligible(i:number){
    if(this.has(i))return false;
    return this.game!=='post'||!this.refilling&&this.wantsEast===(this.plan.pads[i][0]>4);
  }
  nearest(any=false){
    let at=-1,best=Infinity;
    this.plan.pads.forEach((p,i)=>{
      const d=dist(this.pos,p);
      if((any||this.eligible(i))&&d<best){at=i;best=d;}
    });
    return at;
  }
  // Power runs along the selected path. A disconnected tower draws double.
  // Stop on a repeated node so a two-way switch never creates free power.
  power(){
    let i=0,built=0;
    this.chain=[];
    for(let k=0;k<this.n;k++)if(this.has(k))built++;
    while(i>=0&&this.has(i)&&!this.chain.includes(i)){
      this.chain.push(i);i=this.links[i];
    }
    const c=this.chain.length;
    this.load=1+c+2*(built-c);
    this.score=c+Math.min(built-c,Math.floor((this.n-c)/2));
  }
  switchAt(i:number){
    if(!this.has(i)){
      this.marked|=1<<i;this.sound('pickup');
    }else{
      if(i>=3)return;
      this.links[i]=i===0?3-this.links[i]:this.links[i]===this.terminal?3-i:this.terminal;
      this.sound('bonus');
    }
    this.power();
  }
  // Once the first switch links both branches, a remaining B↔C loop
  // needs to be opened at the downstream switch to reach the last towers.
  get destination(){
    const first=this.links[0];
    return this.links[first]===this.terminal?first:3-first;
  }
  get redirect(){return this.links[this.destination]===this.terminal?3-this.destination:this.terminal;}
  get used(){
    let from=this.n,total=0;
    for(const i of this.route){total+=this.plan.costs[from][i];from=i;}
    return total;
  }
  get proposed(){
    return this.used+(this.route.length===this.n?0:this.plan.costs[this.route.at(-1)??this.n][this.cursor]);
  }
  get hintRoute(){
    const i=this.route.findIndex((v,k)=>v!==this.plan.route[k]);
    return i>=0?'Undo to stop '+(i+1):'Try '+(1+this.plan.route[this.route.length]);
  }
  next(dir:number){
    if(this.route.length===this.n)return;
    do{this.cursor=(this.cursor+dir+this.n)%this.n;}while(this.route.includes(this.cursor));
  }
  private chart(keys:ReadonlySet<string>){
    if(keys.has('KeyS')&&this.route.length){
      this.cursor=this.route.pop()!;
      this.warning=true;
    }else if(keys.has('KeyW')){
      if(this.route.length===this.n&&this.used<=this.plan.budget){
        this.sailed=1;this.sound('bonus');
      }else this.warning=true;
    }else if(keys.has('KeyE')&&this.route.length<this.n){
      this.route.push(this.cursor);this.sound('bonus');this.next(1);
    }else if(keys.has('KeyA'))this.next(-1);
    else if(keys.has('KeyD'))this.next(1);
  }
  private sail(){
    const i=this.route[this.score];
    const p=this.score?this.plan.pads[this.route[this.score-1]]:home;
    const q=this.plan.pads[i];
    const length=Math.max(1,Math.round(dist(p,q)*3));
    const t=++this.leg/length;
    this.pos=[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
    this.yaw=Math.atan2(q[0]-p[0],q[1]-p[1]);
    this.sailed++;
    if(t>=1){
      this.leg=0;this.marked|=1<<i;this.score++;this.sound('pickup');
    }
  }
  private deliver(){
    const i=this.following;
    if(!this.score)this.returned=i;
    this.marked|=1<<i;this.following=-1;this.score++;this.sound('pickup');
    if(this.game==='spirit'&&this.score===1){
      let far=-1;
      for(let j=0;j<this.n;j++){
        const d=dist(home,this.plan.pads[j]);
        if(!this.has(j)&&d>far){this.timid=j;far=d;}
      }
    }
  }
  private move(keys:ReadonlySet<string>,jump:boolean){
    const x=+keys.has('KeyD')-+keys.has('KeyA'),z=+keys.has('KeyS')-+keys.has('KeyW');
    if(this.leap)this.leap--;
    if(!x&&!z)return false;
    if(jump&&this.game==='lotus'&&!this.leap&&!this.escort){this.leap=69;this.sound('jump');}
    this.yaw=Math.atan2(-x,-z);
    const d=this.plan.speed/60*(this.leap>47?2:1)/Math.hypot(x,z);
    const clamp=(n:number)=>Math.max(-26,Math.min(26,n));
    let nx=clamp(this.pos[0]+x*d),nz=clamp(this.pos[1]+z*d);
    if(this.game==='post'){
      if(this.pos[0]>2.5&&this.pos[0]<5.5)nz=Math.max(-1.32,Math.min(1.32,nz));
      if(nx>2.5&&nx<5.5&&(!this.lowered||Math.abs(nz)>1.32))nx=this.pos[0]<=2.5?2.5:5.5;
    }
    this.pos=[nx,nz];
    return true;
  }
  tick(keys:ReadonlySet<string>,pressed:ReadonlySet<string>){
    if(this.complete)return;
    this.ticks++;
    if(this.game==='harbor'){
      if(this.sailed)this.sail();else this.chart(pressed);
      return;
    }
    if(this.ride){
      this.ride++;
      const k=(120-this.ride)/119;
      this.pos=this.stop.map(x=>x*k);
      if(this.ride===120){this.ride=0;this.deliver();}
      return;
    }
    const moved=this.move(keys,pressed.has('Space')),tap=pressed.has('KeyE');
    if(this.game==='outpost'){
      const i=this.nearest(true);
      if(tap&&this.near(this.plan.pads[i]))this.switchAt(i);
    }else if(this.refilling){
      if(this.near(home)){this.letters=2;this.lowered=false;this.sound('pulse');}
    }else if(this.escort){
      if(this.mustCalm){
        this.calm=!moved&&this.near(this.stop)?this.calm+1:0;
        if(this.calm===48)this.sound('bonus');
      }else if(this.mustRide){
        if(tap&&this.open&&this.near(this.stop)){this.ride=1;this.pos=this.stop.slice();this.sound('bonus');}
      }else if(this.near(home))this.deliver();
    }else if(tap){
      if(this.game==='post'&&this.wantsEast&&!this.lowered&&this.near(bell)){
        this.lowered=true;this.sound('bonus');return;
      }
      const i=this.nearest();
      if(i<0||!this.near(this.plan.pads[i]))return;
      if(this.game==='post'){
        this.letters--;this.marked|=1<<i;this.score++;this.sound('pickup');
        if(this.wantsEast&&this.letters){this.lowered=true;this.sound('bonus');}
      }else{this.following=i;this.leap=0;this.sound('pulse');}
    }
  }
  private readonly held=new Set<string>();
  private readonly none=new Set<string>();
  step(dt:number,keys:ReadonlySet<string>,pressed:ReadonlySet<string>){
    // Preserve a quick tap between two 60 Hz simulation steps. Flush it if
    // the preview loses focus before the next step.
    if(!dt){this.held.clear();return;}
    pressed.forEach(k=>this.held.add(k));
    this.elapsed+=Math.min(dt,.1);
    while(this.elapsed>=1/60){
      this.tick(keys,this.held.size?this.held:this.none);this.held.clear();this.elapsed-=1/60;
    }
  }
  get hint(){
    if(this.complete)return 'Complete · '+this.score+' / '+this.n+' · R to restart';
    if(this.game==='harbor'){
      if(this.sailed)return 'Supply run · '+this.score+' / '+this.n+' unloaded';
      const full=this.route.length===this.n;
      const used=(this.proposed/100).toFixed(2)+' / '+(this.plan.budget/100).toFixed(2)+' m';
      if(full)return this.used<=this.plan.budget?'W · Depart · '+used:'Over budget · S to undo · '+this.hintRoute;
      return 'A/D · E add '+(this.cursor+1)+' · S undo · If added '+used+(this.warning?' · '+this.hintRoute:'');
    }
    const focus=this.nearest(),cursor=this.nearest(true);
    if(this.game==='outpost'){
      const close=this.near(this.plan.pads[cursor]);
      const target=focus<0?this.destination:focus;
      const here=close&&this.has(cursor)&&cursor<3;
      const tip=close&&!this.has(cursor)?'E install '+siteName(cursor):
        here?'E reroute '+siteName(cursor)+(target===cursor?'':' · Next '+siteName(target)):
        (focus<0?'Switch ':'Build ')+siteName(target);
      return this.score+' / '+this.n+' powered · '+tip+' '+compass(this.pos,this.plan.pads[target]);
    }
    let goal=home,action='';
    if(this.game==='post'){
      if(this.refilling)action='Refill at post office';
      else if(this.wantsEast&&!this.lowered){
        goal=bell;action=this.near(bell)?'E · Ring bell':'Ring crossing bell';
      }else{
        goal=this.plan.pads[focus];action=this.near(goal)?'E · Deliver':this.wantsEast?'East mail':'West mail';
      }
      if(this.lowered&&(goal[0]-4)*(this.pos[0]-4)<0){
        goal=[this.pos[0]>4?1:7,0];action='Cross bridge';
      }
    }else if(this.ride)action='Raft crossing';
    else if(this.mustCalm){
      goal=this.stop;action=this.near(goal)?'Rest · '+capacity(Math.floor(this.calm/8),6):'Lead kitten to shelter';
    }else if(this.mustRide){
      goal=this.stop;action=!this.near(goal)?'Board lily raft':this.open?'E · Board now':'Next ripple in '+Math.ceil((240-this.ticks%240)/60)+'s';
    }else if(this.escort)action=this.game==='lotus'?'Walk to lotus':'Lead home';
    else{
      goal=this.plan.pads[focus];action=this.near(goal)?'E · Call':this.game==='lotus'?'Find tadpoles':'Call a kitten';
    }
    return this.score+' / '+this.n+' · '+action+' '+compass(this.pos,goal);
  }
}
