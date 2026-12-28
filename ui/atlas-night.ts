import type {Round} from './atlas';

// The first act is the original game. Export this second layout as plain data;
// the offline controller reads the exact same waves, logs and camp sites.
export function nightBoard(game:'batter'|'kindle',n:number,roll:(limit:number)=>number,color:string){
  const waves:number[][][]=[],sites:number[][]=[],logs:number[][]=[],trees:number[][]=[];
  if(game==='batter'){
    for(let i=0;i<n;i++){
      const a=roll(3),b=(a+1+roll(2))%3,c=3-a-b;
      // Turn deadlines, not distance, determine the threat. A volley clears
      // three lanes. Two attacks arriving together in one lane need a trap.
      const stack=i===0?false:i===1||roll(2)===1;
      const wave=stack?[[a,1,1],[a,2,2],[b,1,1],[c,4+roll(3),1]]:
        [[a,2,2],[b,1,1],[c,1,1],[a,3,1],[b,2,1],[c,4,1]];
      waves.push(wave);
    }
  }else{
    // An extra bundle pays for a single lean-to. Banking every log is also
    // viable. Clear weather must always allow an out-and-back trip on foot.
    sites.push([250,280],[710,280]);
    trees.push([48,234],[181,103],[347,430],[579,150],[793,424],[918,217]);
    const points=[[106,160],[854,400],[845,145],[115,406],[124,293],[836,270],[355,131],[610,423],[655,103]];
    const flip=roll(2);
    for(const [x,y] of points.slice(0,n+1)){
      logs.push([(flip?960-x:x)+roll(25)-12,y+roll(19)-9]);
    }
  }
  return {color,waves,sites,logs,trees};
}

export function beginNight(s:Round){
  const b=s.b,night=b.after!;
  s.night=true;s.outcome='';s.note='';s.score=0;s.life=3;s.turn=0;
  s.charge=3;s.shot=-1;s.flash=0;s.jammed=-1;s.frozen=0;
  s.bag=0;s.elapsed=0;s.reserve=100;s.active=false;s.face=1;s.hut=-1;
  if(b.game==='batter'){
    b.pieces=night.waves[0].map(p=>p.slice());s.focus=1;
  }else{
    b.home=[480,280];s.x=480;s.y=280;
    b.obstacles=night.trees;
    b.pieces=night.logs.slice();
  }
  s.cue('jump');
}

export const site=(s:Round)=>s.b.after!.sites.findIndex(([x,y])=>Math.hypot(x-s.x,y-s.y)<62);
// Start with a short warning before the first whiteout. Subsequent clear
// intervals last six seconds. Slower character speeds also slow the weather.
export const weather=(s:Round)=>(s.elapsed+3)%11;
export function nightAction(s:Round,move:number,key:string){
  const b=s.b;
  s.note='';
  if(b.game==='kindle'){
    if(key!=='KeyE'||s.hut!==-1)return;
    const here=site(s);
    if(here===-1||!s.bag){
      s.note=here===-1?'Bring one log to a marked site':'Pick up one log first';
      s.flash=1.2;return;
    }
    s.hut=here;s.bag--;s.cue('bonus');
    return;
  }
  if(move){s.focus=(s.focus+move+3)%3;return;}
  if(!['KeyU','KeyE','Space'].includes(key))return;
  const jam=key==='KeyU',burst=key==='KeyE';
  if((jam||burst)&&s.charge<3){s.note='Three hits refill a jar · Space to fire';return;}
  if(jam){
    if(!b.pieces.some(p=>p[0]===s.focus)){s.note='Aim at an occupied lane';return;}
    s.charge=0;s.jammed=s.focus;s.frozen=2;
    s.cue('bonus');return;
  }
  s.flash=.26;s.shot=burst?3:s.focus;
  if(burst)s.charge=0;
  for(const lane of burst?[0,1,2]:[s.focus]){
    const closest=b.pieces.filter(([a])=>a===lane).sort((a,z)=>a[1]-z[1])[0];
    if(closest){
      b.pieces.splice(b.pieces.indexOf(closest),1);
      if(!burst)s.charge=Math.min(3,s.charge+1);
    }
  }
  for(const p of b.pieces)if(p[0]!==s.jammed&&(p[1]-=p[2])<=0)s.life--;
  b.pieces=b.pieces.filter(p=>p[1]>0);
  if(s.frozen>0&&--s.frozen===0)s.jammed=-1;
  s.turn++;
  if(s.life<=0){s.finish(false,'Midnight breach');return;}
  if(!b.pieces.length){
    if(++s.score===b.n){s.finish(true,'Midnight feast saved');return;}
    b.pieces=b.after!.waves[s.score].map(p=>p.slice());
    s.jammed=-1;s.frozen=0;s.shot=-1;
    s.cue('pickup');
  }else s.cue('pulse');
}

export function nightTravel(s:Round,dt:number,dx:number,dy:number){
  const b=s.b;
  if(dx||dy)s.active=true;
  if(!s.active)return;
  const pace=85+b.speed*19,v=pace*dt/(Math.hypot(dx,dy)||1);
  if(dx)s.face=Math.sign(dx);
  s.x=Math.max(45,Math.min(915,s.x+dx*v));
  s.y=Math.max(91,Math.min(449,s.y+dy*v));
  const tick=dt*Math.min(1,pace/192);
  s.elapsed+=tick;
  const near=([x,y]:number[])=>Math.hypot(x-s.x,y-s.y);
  const camp=near(b.home)<65,here=site(s),inside=here!==-1&&here===s.hut,storm=weather(s)>=6;
  if(camp||inside){
    s.reserve=Math.min(100,s.reserve+dt*(inside?115:85));
    if(camp&&s.bag){
      s.score=Math.min(b.n,s.score+s.bag);s.bag=0;
      s.cue('pickup');
    }
  }else{
    s.reserve-=tick*(storm?49:16);
    if(s.reserve<=0){s.finish(false,'Fire went dark');return;}
  }
  const i=b.pieces.findIndex(p=>near(p)<43);
  if(i!==-1&&s.bag<2){b.pieces.splice(i,1);s.bag++;s.cue('pickup');}
  if(s.score===b.n&&s.elapsed>=8){s.finish(true,'Valley alight');return;}
  if(s.score===b.n){s.note='Fire stocked · Keep warm until the storm passes';return;}
  if(s.flash>0)return;
  s.note=inside?'Safe here · The lean-to keeps you warm in a blizzard':
    here!==-1&&s.hut===-1&&s.bag?'E  Build here for one log   ·   Or carry it back to camp':
    camp&&s.reserve<99?'Refilling warmth':s.reserve<35?'Low warmth · Reach fire or shelter':
    camp&&storm?'Wait for the skies to clear':storm?'Blizzard · Head for warmth':'';
}
