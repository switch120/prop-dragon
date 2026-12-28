import {atlas,originalThemes,palettes,type Recipe} from './foundation';
import {beginVoyage,deepDive,nightDrive,trapped,voyageAction,voyageBoard,voyageName} from './atlas-voyage';
import {nightBoard,beginNight,nightAction,nightTravel} from './atlas-night';

// Bake the same finite board into the Godot download and the Studio player.
// Coordinates are grid cells for puzzles, logical pixels for free movement.
export function board(r:Recipe){
  const game=atlas(r)!;
  let seed=r.seed;
  const roll=(n:number)=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>12)%n;
  const pieces:number[][]=[],targets:number[][]=[],obstacles:number[][]=[];
  const start=[0,0],home=[0,0];
  const n=r.count;
  switch(game){
    case 'prism':{
      // Pairs always leave the beam heading east. An odd final mirror
      // redirects it through the top or bottom edge instead.
      let y=3+roll(2);
      start[1]=y;
      for(let i=0;i<n;i+=2){
        const x=1+i, next=y>2?roll(2):3+roll(2),slash=Number(next<y);
        pieces.push([x,y,i===0?1-slash:roll(2)]);
        if(i+1===n){home[0]=x;home[1]=slash?-1:5;break;}
        pieces.push([x,next,roll(2)]);
        y=next;home[0]=9;home[1]=y;
      }
      break;
    }
    case 'burrow':{
      start[0]=4;start[1]=3;
      const columns=[3,5,1,7];
      if(roll(2))columns.reverse();
      for(let i=0;i<n;i++){
        const x=columns[i>>1],bottom=i%2;
        pieces.push([x,bottom?4+roll(2):2-roll(2)]);
        targets.push([x+(i===1||i===2?(x<4?-1:1):0),bottom?6:0]);
      }
      // Leave the full middle aisle clear, including room for sideways pushes.
      obstacles.push([0,2],[8,4],[4,1],[4,5]);
      break;
    }
    case 'batter':{
      // Each wave has two attackers. Equal speeds keep lanes readable.
      // A fast bat replaces one cookie on alternate waves.
      const flightLane=roll(3);
      for(let i=0;i<n;i++){
        const lane=(flightLane+1+roll(2))%3;
        const base=3+2*i;
        pieces.push([lane,base,1],[i%2?flightLane:3-lane-flightLane,i%2?(base+1)*2:base+1,i%2?2:1]);
      }
      break;
    }
    case 'corsair':{
      // Twelve ports. The two captains enter from opposite coasts.
      for(let i=0;i<12;i++){
        const x=i%4,y=Math.floor(i/4);
        pieces.push([222+x*173,116+y*138+(x%2)*32,1,0]);
        if(x)targets.push([i-1,i]);
        if(y)targets.push([i-4,i]);
      }
      const bonuses=Array.from({length:4},()=>roll(3));
      // If the rival can win in two moves, we must also have such a route.
      if(n===4&&bonuses[2]===bonuses[3])bonuses[0]=bonuses[1];
      bonuses.forEach((row,x)=>pieces[x+4*row][2]=2);
      break;
    }
    case 'cinder':{
      // Three crossings per mile. Every third gate carries fuel on a safe lane.
      start[0]=1;
      for(let i=0;i<n*3;i++){
        const wall=i?roll(3):1,safe=(wall+1+roll(2))%3;
        pieces.push([wall,i%3===0?safe:-1,i%4===2?3-safe-wall:-1]);
      }
      break;
    }
    case 'kindle':
    case 'trench':{
      const ice=game==='kindle';
      const points=ice?[[635,365],[170,410],[710,135],[236,155],[855,278],[456,110],[94,255],[504,447]]:
        [[230,329],[432,431],[634,275],[847,417],[434,150],[100,431],[630,420],[818,144]];
      home[0]=ice?460:106;home[1]=ice?285:119;
      start[0]=home[0]+115;start[1]=home[1]+12;
      for(const [x,y] of points.slice(0,n))pieces.push([x+roll(21)-10,y+roll(21)-10]);
      if(ice)obstacles.push([54,163],[353,393],[791,372],[917,131],[306,217]);
      else for(let i=0;i<3;i++)obstacles.push([330+i*201,roll(5),i%2?74:105]);
      break;
    }
  }
  const color=r.theme===originalThemes[game]?'':palettes[r.theme][3];
  const after:After|undefined=r.v!==3?undefined:game==='batter'||game==='kindle'?
    nightBoard(game,n,roll,color):{color,logs:[],trees:[],sites:[],waves:[],voyage:voyageBoard(game,n,roll)};
  return {game,n,speed:r.speed,start,home,pieces,targets,obstacles,color,pixel:!!r.pixel,...(after?{after}:{})};
}
type After=ReturnType<typeof nightBoard>&{voyage?:ReturnType<typeof voyageBoard>};
export type Level=ReturnType<typeof board>;
export const at=(a:number[][],x:number,y:number)=>a.findIndex(p=>p[0]===x&&p[1]===y);

export function trace(b:Level){
  let x=0,y=b.start[1],dx=1,dy=0;
  const path=[[-1,y]],hits:number[]=[];
  // There are at most four incident headings for each mirror.
  for(let i=0;i<4*b.n+1;i++){
    while(x>=0&&x<9&&y>=0&&y<5&&at(b.pieces,x,y)<0){x+=dx;y+=dy;}
    path.push([x,y]);
    const j=at(b.pieces,x,y);
    if(j<0)break;
    hits.push(j);
    const sign=b.pieces[j][2]?-1:1;
    [dx,dy]=[sign*dy,sign*dx];x+=dx;y+=dy;
  }
  return {path,hits,win:x===b.home[0]&&y===b.home[1]};
}

export function ports(b:Level,team:number){
  return b.pieces.map((_,i)=>i).filter(i=>!b.pieces[i][3]&&
    (i%4===(team===1?0:3)||b.targets.some(([a,z])=>
      a===i&&b.pieces[z][3]===team||z===i&&b.pieces[a][3]===team)));
}
export function rivalMove(b:Level){
  const candidates=ports(b,2);
  return candidates.sort((a,z)=>b.pieces[z][2]-b.pieces[a][2]||a%4-z%4||a-z)[0];
}

export type Cue='jump'|'pickup'|'pulse'|'bonus';
export class Round {
  x:number;y:number;
  focus=0;score=0;turn=0;life=3;charge=0;pirates=0;
  reserve=100;bag=0;elapsed=0;immune=0;active=false;face=1;
  outcome='';note='';flash=0;shot=-1;
  night=false;jammed=-1;frozen=0;hut=-1;
  pot=1;latches=0;usedAir=false;
  history:{pot?:number;latches?:number;pieces:number[][];x:number;y:number;focus:number;score:number}[]=[];
  constructor(public b:Level,public cue:(c:Cue)=>void=()=>{}){
    [this.x,this.y]=b.start;
    if(b.game==='cinder')this.focus=1;
    if(b.game==='corsair')this.focus=ports(b,1)[0];
    if(b.game==='batter')this.focus=b.pieces[0][0];
  }
  get done(){return !!this.outcome;}
  get goal(){return this.night&&this.b.game==='prism'?2:this.b.n;}
  get next(){
    if(!this.done||!this.b.after||(!this.night&&this.score<this.b.n))return '';
    const game=this.b.game;
    if(game==='kindle'||game==='batter')return 'E  '+(this.night?'Replay night':game==='batter'?'Defend at midnight':'Face the blizzard');
    return 'E  '+(this.night?'Replay stage':voyageName[game]);
  }
  get moving(){return this.b.game==='cinder'||this.b.game==='kindle'||this.b.game==='trench';}
  finish(win:boolean,message:string){
    this.outcome=message;this.cue(win?'pickup':'pulse');
  }
  action(dx:number,dy:number,button=''){
    if(this.done){
      if(button==='KeyE'&&this.next){if(this.b.after!.voyage)beginVoyage(this);else beginNight(this);}
      return;
    }
    if(this.night){
      if(this.b.after?.voyage)voyageAction(this,dx,dy,button);
      else nightAction(this,dx||dy,button);
      return;
    }
    if(this.b.game==='cinder'){
      if(dx||button==='Space'||button==='KeyE'){
        this.active=true;this.focus=Math.min(2,Math.max(0,this.focus+dx));
      }
      return;
    }
    if(this.moving)return;
    const b=this.b,g=b.game,move=dx||dy,fire=button==='Space'||button==='KeyE';
    this.note='';
    if(button==='KeyU'){
      const prev=this.history.pop();
      if(prev){
        this.x=prev.x;this.y=prev.y;this.focus=prev.focus;b.pieces=prev.pieces;this.score=prev.score;this.turn--;
      }
      return;
    }
    if(g==='prism'||g==='burrow'){
      if(g==='prism'&&move){this.focus=(this.focus+move+b.n)%b.n;return;}
      if(g==='prism'?!fire:!move)return;
      const undo={x:this.x,y:this.y,focus:this.focus,score:this.score,pieces:b.pieces.map(p=>p.slice())};
      if(g==='prism'){
        b.pieces[this.focus][2]^=1;
        const t=trace(b);
        this.score=t.win?b.n:Math.max(0,new Set(t.hits).size-1);
        if(t.win)this.finish(true,'Sanctuary alight');
        else if(b.after&&new Set(t.hits).size<t.hits.length)this.note='Double ring · Turn a revisited mirror';
      }else{
        const x=this.x+dx,y=this.y+dy;
        const blocked=(a:number,z:number)=>a<0||a>=9||z<0||z>=7||at(b.obstacles,a,z)>=0;
        if(blocked(x,y))return;
        const i=at(b.pieces,x,y);
        if(i>=0){
          if(blocked(x+dx,y+dy)||at(b.pieces,x+dx,y+dy)>=0){this.note='Blocked · U to undo';return;}
          b.pieces[i]=[x+dx,y+dy];
          if(b.after&&trapped(this,x+dx,y+dy))this.note='Acorn trapped at edge · U to undo';
        }
        this.x=x;this.y=y;
        this.score=b.pieces.filter(([a,z])=>at(b.targets,a,z)>=0).length;
        if(this.score===b.n)this.finish(true,'Garden in bloom');
      }
      if(this.history.length>=256)this.history.shift();
      this.history.push(undo);
    }else if(g==='batter'){
      if(move){this.focus=(this.focus+move+3)%3;return;}
      if(!fire)return;
      const burst=button==='KeyE';
      if(burst&&this.charge<3){this.note='Charge with three hits';return;}
      this.shot=burst?3:this.focus;this.flash=.35;
      if(burst)this.charge=0;
      for(const lane of burst?[0,1,2]:[this.focus]){
        const target=b.pieces.filter(p=>p[0]===lane&&p[1]<=7).sort((a,z)=>a[1]-z[1])[0];
        if(target){
          if(!burst)this.charge=Math.min(3,this.charge+1);
          b.pieces.splice(b.pieces.indexOf(target),1);
        }
      }
      do{
        for(const p of b.pieces)if((p[1]-=p[2])<=0)this.life--;
        b.pieces=b.pieces.filter(p=>p[1]>0);
      }while(b.pieces.length&&b.pieces.every(p=>p[1]>7));
      this.score=b.n-Math.ceil(b.pieces.length/2);
      if(this.life<=0)this.score=Math.min(this.score,b.n-1);
      if(this.life<=0)this.finish(false,'Cake overrun');
      else if(!b.pieces.length)this.finish(true,'Castle defended');
    }else if(g==='corsair'){
      const options=ports(b,1);
      if(move){this.focus=options[(options.indexOf(this.focus)+move+options.length)%options.length];return;}
      if(!fire||!options.includes(this.focus))return;
      const own=b.pieces[this.focus];own[3]=1;this.score+=own[2];
      if(this.score>=b.n){this.finish(true,'Sky routes secured');return;}
      const ai=b.pieces[rivalMove(b)];
      if(ai){ai[3]=2;this.pirates+=ai[2];}
      if(this.pirates>=b.n)this.finish(false,'Pirates took the skies');
      this.focus=ports(b,1)[0]??0;
      if(!ports(b,1).length&&!this.done)this.finish(false,'Routes blocked');
    }else return;
    this.turn++;
    if(!this.done)this.cue(g==='batter'?'pulse':'jump');
  }
  private drive(dt:number,brake:boolean){
    if(!this.active)return;
    const rate=.42+this.b.speed*.048;
    this.elapsed+=dt*rate*(brake?.55:1);
    this.reserve-=dt*rate*12;
    this.x+=Math.sign(this.focus-this.x)*Math.min(dt*7,Math.abs(this.focus-this.x));
    if(this.reserve<=0){this.finish(false,'Out of fuel');return;}
    if(this.elapsed<this.turn+1)return;
    const [wall,fuel,other]=this.b.pieces[this.turn++];
    const lane=Math.round(this.x);
    if(lane===wall||lane===other){
      this.life--;this.flash=.43;this.cue('pulse');
      if(!this.life){this.finish(false,'Engine wrecked');return;}
    }else if(lane===fuel){
      this.reserve=Math.min(100,this.reserve+40);this.cue('pickup');
    }
    this.score=Math.floor(this.turn/3);
    if(this.score===this.b.n)this.finish(true,'Reached the refuge');
  }
  jelly(p:number[]){return 285+Math.sin(this.elapsed*1.24+p[1])*p[2];}
  step(dt:number,dx:number,dy:number){
    this.flash=Math.max(0,this.flash-dt);
    if(!this.moving||this.done)return;
    if(this.night&&this.b.after?.voyage){
      if(this.b.game==='cinder')nightDrive(this,dt,dy>0);
      else deepDive(this,dt,dx,dy);
      return;
    }
    if(this.b.game==='cinder'){this.drive(dt,dy>0);return;}
    if(this.night){nightTravel(this,dt,dx,dy);return;}
    if(dx||dy)this.active=true;
    if(!this.active)return;
    const b=this.b,ice=b.game==='kindle',v=(85+b.speed*19)*dt/(Math.hypot(dx,dy)||1);
    this.elapsed+=dt;
    if(dx)this.face=Math.sign(dx);
    this.x=Math.max(45,Math.min(915,this.x+dx*v));
    this.y=Math.max(91,Math.min(449,this.y+dy*v));
    const dist=(x:number,y:number)=>Math.hypot(this.x-x,this.y-y);
    const camp=dist(b.home[0],b.home[1])<65;
    const shelter=ice&&b.obstacles.some(p=>dist(p[0],p[1])<58);
    const storm=ice&&this.elapsed%12>=8;
    this.immune=Math.max(0,this.immune-dt);
    if(camp){
      this.score+=this.bag;this.bag=0;
      this.reserve=Math.min(100,this.reserve+dt*85);
      if(this.score===b.n){this.finish(true,ice?'Fire until sunrise':'Treasures recovered');return;}
    }else{
      this.reserve-=dt*Math.min(1,(85+b.speed*19)/192)*(ice?shelter?0:storm?31:15:8);
      if(!ice&&!this.immune&&b.obstacles.some(p=>dist(p[0],this.jelly(p))<41)){
        this.reserve-=26;this.immune=1.25;this.cue('pulse');
      }
    }
    if(this.reserve<=0){this.finish(false,ice?'Lost in the cold':'Out of oxygen');return;}
    const i=b.pieces.findIndex(p=>dist(p[0],p[1])<43);
    if(i>=0&&(!ice||this.bag<2)){
      b.pieces.splice(i,1);this.bag++;this.cue('pickup');
    }
    this.note=camp?(this.reserve<99?'Refilling':''):ice&&this.bag===2||!b.pieces.length||this.reserve<32?
      (ice?'Return to the fire':'Return to the bell'):shelter?'Sheltered under pines':storm?'Blizzard · Find cover':this.immune?'Stung · Lost oxygen':'';
  }
}
