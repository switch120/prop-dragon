// Deterministic player scripts use only the same five inputs as the preview.
const {buildSync}=require('esbuild');
const {join}=require('node:path');
const js=buildSync({stdin:{contents:"export * from './ui/action-plan';export * from './ui/game-kits';export * from './ui/foundation'",resolveDir:join(__dirname,'..')},
  target:'node22',bundle:true,platform:'node',format:'cjs',write:false});
const lib={};new Function('module',js.outputFiles[0].text)(lib);
const {ActionRun,gameKits,layout}=lib.exports;
const games=gameKits.filter(x=>['rally','airmail','umbra','swarm','reactor'].includes(x.recipe.scenario));
const idle={right:0,back:0,turn:0,fire:false,space:false};
function drive(s,variant,plan){
  const cmd={...idle},leg=s.leg;
  if(plan.goal!==s.score){plan.goal=s.score;plan.next=0;}
  function toward([x,z],radius=.2){
    const dx=x-s.x,dz=z-s.z;
    if(Math.hypot(dx,dz)<radius)return true;
    const a=dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw),b=dz*Math.cos(s.yaw)+dx*Math.sin(s.yaw);
    cmd.right=Math.abs(a)<.38*Math.abs(b)?0:Math.sign(a);
    cmd.back=Math.abs(b)<.38*Math.abs(a)?0:Math.sign(b);
    return false;
  }
  if(s.shooter){
    if(s.hot&&variant==='prop'){toward(s.prop);return cmd;}
    if(s.hot&&variant==='direct'&&!plan.next){
      const t=leg.vent.map((v,i)=>leg.start[i]+leg.goal[i]-v);
      if(!toward(t,.35))return cmd;
      plan.next++;
    }
    const trap=s.game==='swarm'&&variant==='prop';
    // A late first attempt at the third shutter must be recoverable.
    if(s.game==='umbra'&&variant==='direct'&&s.powered&&s.score===2&&s.phase<300){
      cmd.fire=s.phase===190;
      return cmd;
    }
    if(s.lock||trap&&s.armed||s.game==='umbra'&&s.powered&&!s.open)return cmd;
    const point=trap||s.game==='umbra'&&!s.powered?s.prop:s.goal;
    const a=s.angle(point),angle=Math.atan2(Math.sin(a),Math.cos(a));
    if(s.distance(point)>s.range-.6)toward(point);
    else if(trap&&s.aim(point)&&s.aim(s.goal)&&s.phase%240<90)cmd.right=1;
    else if(s.aim(point)&&(!trap||!s.aim(s.goal))&&!plan.fired)cmd.fire=true;
    else if(Math.abs(angle)>.02)cmd.turn=-Math.sign(angle);
    plan.fired=cmd.fire;
    return cmd;
  }
  if(s.game==='airmail'){
    cmd.space=variant!=='prop';
    toward(variant==='prop'&&!s.spent?leg.inlet:leg.goal);
    return cmd;
  }
  const pos=(d,w)=>leg.gap.map((g,i)=>g+d*leg.f[i]+w*leg.right[i]);
  if(variant==='prop'){
    if(!plan.next&&toward(pos(-1.06,0),.14)){plan.next++;cmd.fire=true;}
    if(plan.next)toward(leg.goal);
  }else{
    const side=leg.side*4.2;
    if(!plan.next&&toward(pos(-1.65,side),.28))plan.next++;
    if(plan.next===1&&toward(pos(1.85,side),.28))plan.next++;
    if(plan.next===2)toward(leg.goal);
  }
  return cmd;
}
function journey(recipe,variant,record=false){
  const pads=layout(recipe).pads;
  const run=new ActionRun(recipe,pads),plan={},events=[],inputs=[];
  const start=run.time;
  for(let i=0;!run.stopped&&i<10800;i++){
    const before=run.score,cmd=drive(run,variant,plan);
    run.tick(cmd);
    if(run.score!==before)events.push(run.ticks);
    if(record){
      const a=[cmd.right,cmd.back,cmd.turn,+cmd.space,+cmd.fire];
      const prev=inputs.at(-1);
      if(prev&&a.every((n,k)=>prev[k+1]===n))prev[0]++;
      else inputs.push([1,...a]);
    }
  }
  return {run,events,inputs,config:{...recipe,legs:run.legs,pads},start};
}
module.exports={games,drive,idle,journey,...lib.exports};
