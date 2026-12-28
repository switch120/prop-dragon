import type {Extra} from './atlas-parts';
import {type Round,at,ports,rivalMove} from './atlas';

// The second room uses only this baked table. Exporting it with the recipe
// keeps the branch geometry, wind sequence and road choices reproducible.
export function voyageBoard(game:Extra,n:number,roll:(limit:number)=>number){
  const pieces:number[][]=[],targets:number[][]=[],obstacles:number[][]=[],gates:number[][]=[];
  const home=[0,0],start=[0,0];
  let wind:number[]=[];
  if(game==='prism'){
    // Before the split, the first three mirrors steer both rays. Then one
    // branch heads south and the other east. Remaining fixed reflectors
    // keep every count solvable without changing the optical rules.
    const flip=roll(2);
    const all=[[1,2,1],[1,0,1],[3,0,0],[3,4,0],[5,4,1],[5,3,1],[6,2,1],[6,1,1]];
    const order=[2,3,6,0,1,4,5,7];
    order.forEach((id,i)=>{
      const [x,y,d]=all[id];
      const wrong=i<3||i<n&&roll(2)===1;
      pieces.push([x,flip?4-y:y,d^flip^Number(wrong)]);
    });
    start[1]=2;
    targets.push([9,1],[9,3]);
  }else if(game==='burrow'){
    // A handled pot rides a brass rail. Cross each open passage to latch
    // it, allowing the same pot to slide through the arch to the next pad.
    start[1]=3;
    const side=roll(2)?1:-1;
    for(const [x,dy] of [[3,side],[6,-side]]){
      gates.push([x,3+dy]);
      for(let y=0;y<7;y++)if(y!==3&&y!==3+dy)obstacles.push([x,y]);
    }
    const slots=[[7,side],[1,-side],[4,side],[2,side],[7,-side],[5,-side],[1,side],[4,-side]];
    for(const [x,dy] of slots.slice(0,n)){
      pieces.push([x,3+dy*2]);targets.push([x,3+dy*3]);
    }
  }else if(game==='corsair'){
    for(let i=0;i<12;i++){
      const x=i%4,y=Math.floor(i/4);
      pieces.push([222+x*173,116+y*138+(x%2)*32,1,0]);
      if(x)targets.push([i-1,i]);
      if(y)targets.push([i-4,i]);
    }
    // The forecast walks a circuit of ports. Occupied docks
    // drop out of the circuit once either captain plants a flag.
    wind=[4,0,1,5,6,2,3,7,11,10,9,8];
    if(roll(2))wind=[4,5,9,8,0,1,2,3,7,11,10,6];
    if(roll(2))wind=wind.map(i=>i<4?i+8:i>=8?i-8:i);
    // The rival holds the eastern flagship. Its one-point head start
    // makes it worthwhile to intercept a moving dock even in short races.
    pieces[7][3]=2;
    pieces[wind[0]][2]=2;
  }else if(game==='trench'){
    home.splice(0,2,108,139);start.splice(0,2,205,161);
    const spots=[[191,333],[369,118],[566,124],[840,140],[844,400],[608,401],[97,422],[397,400]];
    for(const [x,y] of spots.slice(0,n))pieces.push([x+roll(21)-10,y+roll(21)-10]);
    for(let i=0;i<3;i++)obstacles.push([302+i*212,roll(5),[78,83,62][i]]);
  }else{
    start[0]=1;
    for(let i=0;i<n*3;i++){
      const wall=i?roll(3):1,safe=(wall+1+roll(2))%3;
      pieces.push([wall,i%3===0?safe:-1,i%3===0?3-safe-wall:-1]);
    }
  }
  return {start,home,pieces,targets,obstacles,gates,wind,vent:[749,173,2,25]};
}
export const voyageName={
  prism:'Split the beam',burrow:'Latch the garden',corsair:'Ride the trade winds',
  trench:'Dive deeper',cinder:'Cross the scrap yard'
};
export function beginVoyage(s:Round){
  const b=s.b,v=b.after!.voyage!;
  s.night=true;s.outcome=s.note='';s.active=false;
  s.history=[];s.elapsed=s.turn=s.score=s.pirates=s.focus=s.bag=s.immune=s.flash=s.latches=0;
  s.life=3;s.face=s.pot=1;s.reserve=100;s.usedAir=false;
  b.start=v.start.slice();b.home=v.home.slice();[s.x,s.y]=b.start;
  b.obstacles=v.obstacles;b.targets=v.targets;b.pieces=v.pieces.map(p=>p.slice());
  if(b.game==='corsair'){s.pirates=1;s.focus=portCursor(s);}
  if(b.game==='cinder')s.focus=1;
  s.cue('jump');
}

export function beams(b:Round['b']){
  // An individual path through a mirror can only enter from four sides.
  function follow(x:number,y:number,dx:number,dy:number,initial:boolean){
    const path=[[x,y]],hits:number[]=[];
    for(let j=0;j<=32;j++){
      do{x+=dx;y+=dy;}while(x>=0&&x<9&&y>=0&&y<5&&!(x===3&&y===2)&&at(b.pieces,x,y)<0);
      path.push([x,y]);
      const k=at(b.pieces,x,y);
      if(k===-1)break;
      hits.push(k);
      const f=b.pieces[k][2]?-1:1;
      [dx,dy]=[dy*f,dx*f];
    }
    const split=initial&&x===3&&y===2;
    return {path,hits,split,stone:initial?-1:at(b.targets,x,y)};
  }
  const first=follow(-1,2,1,0,true),rays=[first];
  if(first.split)rays.push(follow(3,2,0,b.pieces[0][1]===0?1:-1,false),follow(3,2,1,0,false));
  return {rays,lit:new Set(rays.map(r=>r.stone).filter(i=>i!==-1))};
}

// Once an acorn hits an outside wall, its future moves are confined
// to one uninterrupted row or column. A planter beyond a rock cannot help.
export function trapped(s:Round,x:number,y:number){
  if(at(s.b.targets,x,y)!==-1)return false;
  function clear(a:number,z:number){
    for(let i=x,j=y;i!==a||j!==z;i+=Math.sign(a-x),j+=Math.sign(z-y)){
      if(at(s.b.obstacles,i,j)!==-1)return false;
    }
    return true;
  }
  return (x===0||x===8)&&!s.b.targets.some(([a,z])=>a===x&&clear(a,z))||
    (y===0||y===6)&&!s.b.targets.some(([a,z])=>z===y&&clear(a,z));
}

export function gateOpen(s:Round,i:number){
  return !!(s.latches&1<<i)||s.pot===s.b.after!.voyage!.gates[i][0]-1;
}
export function nextWind(s:Round){
  const order=s.b.after!.voyage!.wind;
  const index=order.findIndex(i=>s.b.pieces[i][2]===2);
  for(let step=1;step<order.length;step++){
    const i=order[(index+step)%order.length];
    if(!s.b.pieces[i][3])return i;
  }
  return -1;
}
function portCursor(s:Round){
  const open=ports(s.b,1);
  return open.find(i=>s.b.pieces[i][2]===1)??open[0];
}
function claim(s:Round,move:number,fire:boolean){
  const b=s.b,choices=ports(b,1);
  if(move){s.focus=choices[(choices.indexOf(s.focus)+move+choices.length)%choices.length];return;}
  if(!fire||!choices.includes(s.focus))return;
  const p=b.pieces[s.focus];
  p[3]=1;s.score+=p[2];s.turn++;
  if(s.score>=b.n){s.finish(true,'Trade winds mastered');return;}
  const rival=b.pieces[rivalMove(b)];
  if(rival){rival[3]=2;s.pirates+=rival[2];}
  if(s.pirates>=b.n){s.finish(false,'Pirates won the race');return;}
  const open=ports(b,1);
  if(!open.length){s.finish(false,'Trade route cut');return;}
  const next=nextWind(s);
  for(const port of b.pieces)port[2]=1;
  if(next!==-1)b.pieces[next][2]=2;
  s.focus=portCursor(s);s.cue('bonus');
}

export function voyageAction(s:Round,dx:number,dy:number,key:string){
  const b=s.b,g=b.game,v=b.after!.voyage!;
  const move=dx||dy,fire=key==='Space'||key==='KeyE';
  if(g==='trench')return;
  if(g==='cinder'){
    if(dx||fire){s.active=true;s.focus=Math.min(2,Math.max(0,s.focus+dx));}
    return;
  }
  s.note='';
  if(g==='corsair'){claim(s,move,fire);return;}
  if(key==='KeyU'){
    const p=s.history.pop();
    if(p){
      s.x=p.x;s.y=p.y;s.focus=p.focus;s.score=p.score;s.turn--;
      s.pot=p.pot!;s.latches=p.latches!;b.pieces=p.pieces;s.flash=0;
    }
    return;
  }
  if(g==='prism'&&move){s.focus=(s.focus+move+b.n)%b.n;return;}
  if(g==='prism'?!fire:!move)return;
  const previous={x:s.x,y:s.y,focus:s.focus,score:s.score,pot:s.pot,latches:s.latches,pieces:b.pieces.map(p=>p.slice())};
  let bonus=false;
  if(g==='prism'){
    b.pieces[s.focus][2]^=1;
    const {rays,lit}=beams(b);
    s.score=lit.size;bonus=rays.length>1;
    if(s.score===2)s.finish(true,'Twin stones alight');
  }else{
    const x=s.x+dx,y=s.y+dy;
    const blocked=(a:number,z:number)=>a<0||a>=9||z<0||z>=7||at(b.obstacles,a,z)>=0||
      v.gates.some(([gx,gy],i)=>a===gx&&!(s.latches&1<<i)&&(z!==gy||!gateOpen(s,i)));
    if(blocked(x,y))return;
    if(y===3&&x===s.pot){
      if(!dx||x+dx<1||x+dx>5||blocked(x+dx,3)||at(b.pieces,x+dx,3)!==-1){
        s.note='Slide the pot along the rail · Cross an open gate to lock it';return;
      }
      s.pot+=dx;bonus=s.pot===2||s.pot===5;
      if(bonus)s.flash=.18;
    }
    const acorn=at(b.pieces,x,y);
    if(acorn!==-1){
      const a=x+dx,z=y+dy;
      if(blocked(a,z)||at(b.pieces,a,z)!==-1||(z===3&&a===s.pot)){
        s.note='Blocked · U to undo';return;
      }
      b.pieces[acorn]=[a,z];
      if(trapped(s,a,z))s.note='Acorn trapped at edge · U to undo';
    }
    const gate=at(v.gates,x,y);
    if(gate!==-1&&!(s.latches&1<<gate)){s.latches|=1<<gate;bonus=true;}
    s.x=x;s.y=y;
    s.score=b.pieces.filter(([a,z])=>at(b.targets,a,z)!==-1).length;
    if(s.score===b.n&&s.latches===3)s.finish(true,'Both gates in bloom');
  }
  if(s.history.length>=256)s.history.shift();
  s.history.push(previous);s.turn++;
  if(!s.done)s.cue(bonus?'bonus':'jump');
}

export function nightDrive(s:Round,dt:number,brake:boolean){
  if(!s.active)return;
  const rate=.44+s.b.speed*.035;
  const advance=dt*rate*(brake?.6:1);
  s.elapsed+=advance;s.reserve-=advance*(brake?16:12)/3;
  s.x+=Math.sign(s.focus-s.x)*Math.min(dt*7,Math.abs(s.focus-s.x));
  if(s.reserve<=0){s.finish(false,'Out of fuel');return;}
  if(s.elapsed<s.turn+1)return;
  const [wall,fuel,repair]=s.b.pieces[s.turn++],lane=Math.round(s.x);
  s.note='';
  if(lane===wall){
    s.life--;s.flash=.34;s.cue('pulse');
    if(!s.life){s.finish(false,'Engine wrecked');return;}
  }else if(lane===fuel){
    if(s.turn<=6||brake){
      s.reserve=Math.min(100,s.reserve+36);s.cue('bonus');s.note='Tank filled · +36 fuel';
    }else s.note='Hold ↓ at a pump for fuel';
  }else if(lane===repair){
    s.note=s.life===3?'Hull full':'Hull repaired · +1';
    s.life=Math.min(3,s.life+1);s.cue('bonus');
  }
  s.score=Math.floor(s.turn/3);
  if(s.score===s.b.n)s.finish(true,'Across the scrap yard');
}
export function deepDive(s:Round,dt:number,dx:number,dy:number){
  if(dx||dy)s.active=true;
  if(!s.active)return;
  const b=s.b,pace=85+b.speed*19,v=dt*pace/(Math.hypot(dx,dy)||1);
  s.elapsed+=dt;s.immune=Math.max(0,s.immune-dt);
  if(dx)s.face=Math.sign(dx);
  s.x=Math.max(45,Math.min(915,s.x+dx*v));s.y=Math.max(91,Math.min(449,s.y+dy*v));
  const near=([x,y]:number[])=>Math.hypot(s.x-x,s.y-y);
  if(near(b.home)<65){
    s.score+=s.bag;s.bag=0;
    s.reserve=Math.min(100,s.reserve+dt*85);s.note=s.reserve<99?'Refilling at bell':'';
    if(s.score===b.n)s.finish(true,'Abyss collection complete');
    return;
  }
  const vent=b.after!.voyage!.vent;
  s.reserve-=dt*Math.min(1,pace/192)*(s.x>630?13:8);
  if(!s.immune&&b.obstacles.some(p=>near([p[0],s.jelly(p)])<41)){
    s.reserve-=26;s.immune=1.25;s.cue('pulse');
  }
  if(s.reserve<=0){s.finish(false,'Out of oxygen');return;}
  const index=b.pieces.findIndex(p=>near(p)<43);
  if(index>=0&&s.bag<2){b.pieces.splice(index,1);s.bag++;s.cue('pickup');}
  if(s.score>=vent[2]&&s.bag&&!s.usedAir&&near(vent)<54){
    s.reserve=Math.min(100,s.reserve+vent[3]);s.usedAir=true;s.flash=1.3;s.cue('bonus');
  }
  s.note=s.flash>0?'Air pocket used · Bring pearls back to the bell':s.immune?'Stung · Lost oxygen':
    s.reserve<36||s.bag===2||!b.pieces.length?'Return to the bell':s.x>630?'High pressure · Faster oxygen loss':'';
}
