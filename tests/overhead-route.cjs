// Shared replay fixture. Each pulse is an ordinary key press, never an
// assignment to the game state. The same routes feed both exported stages.
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const m={};
const result=buildSync({stdin:{contents:"export {layout,opening,openingHeading,wayfinding,valid} from './ui/foundation'; export {gameKits} from './ui/game-kits'; export * from './ui/overhead-plan'; export * from './ui/overhead-round';export {generate} from './ui/foundation-godot'",resolveDir:process.cwd()},target:'node22',platform:'node',loader:{'.gd':'text','.gz':'binary','.wav':'binary'},bundle:true,write:false,format:'cjs'});
const Reader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(data=>{this.result=data;this.onloadend()});}};
new Function('module','FileReader',result.outputFiles[0].text)(m,Reader);
const {OverheadRound,overheadPlan,gameKits}=m.exports;
const stages=['post','spirit','lotus','outpost','harbor'];
const stock=gameKits.filter(g=>stages.includes(g.recipe.scenario)).map(g=>g.recipe);
function travel(current,goal,step){
  for(let k=0;k<3000;k++){
    const pos=current();
    const dx=goal[0]-pos[0],dz=goal[1]-pos[1];
    if(Math.hypot(dx,dz)<.23)return;
    const key=(Math.abs(dx)>.1?(dx>0?'D':'A'):'')+(Math.abs(dz)>.1?(dz>0?'S':'W'):'');
    step(key);
  }
  throw Error('Cannot travel to '+goal+' from '+current());
}
function record(list,key,tag=''){
  const last=list.at(-1);
  if(last&&!tag&&last[0]===key&&!last[2])last[1]++;
  else list.push([key,1,tag]);
}
function openingRoute(r){
  const pads=m.exports.layout(m.exports.opening(r)).pads;
  const op=[],post=r.scenario==='post',escort=['spirit','lotus'].includes(r.scenario);
  const pos=[0,post||escort?6:0];
  function go(goal){
    travel(()=>pos,goal,key=>{
      const d=r.speed/60/(key.length===2?Math.SQRT2:1);
      pos[0]+=d*(+key.includes('D')-+key.includes('A'));
      pos[1]+=d*(+key.includes('S')-+key.includes('W'));
      record(op,key);
    });
  }
  pads.forEach((p,i)=>{
    go(p);record(op,'E');record(op,'');
    if(escort||post&&(i&1))go([0,0]);
  });
  record(op,'','opening');record(op,'E');record(op,'','begin');return op;
}
function route(r,variant=0){
  const plan=overheadPlan(r),{pads,scenario:g}=plan;
  const sounds=[],s=new OverheadRound(plan,cue=>sounds.push(cue));
  const op=[],checks=[];
  const noKey=new Set();
  function tick(key='',tag=''){
    const input=new Set([...key].map(k=>'Key'+k));
    s.tick(input,key.length===1&&'EADSW'.includes(key)?input:noKey);
    record(op,key,tag);
    if(tag)checks.push([s.score,s.marked,s.ticks,s.calm,s.lowered,s.ride,s.load,s.following,s.timid]);
  }
  const press=(key='E',tag='')=>{tick(key);tick('',tag)};
  const go=target=>travel(()=>s.complete?target:s.pos,target,key=>tick(key));
  const wait=n=>{for(let i=0;i<n;i++)tick()};
  if(g==='post'){
    for(let i=0;i<s.n;i++){
      if(s.refilling)go([0,0]);
      const p=pads[s.nearest()];
      if(s.wantsEast&&!s.lowered){go([1.5,0]);press('E','bell');}
      if((p[0]-4)*(s.pos[0]-4)<0){
        go([s.pos[0]<4?1:7,0]);go([s.pos[0]<4?7:1,0]);
      }
      go(p);press('E',i===0?'act':'mail');
      if(s.refilling){
        if(s.pos[0]>4)go([7,0]);
        go([0,0]);
      }
    }
  }else if(g==='lotus'||g==='spirit'){
    for(let i=0;i<s.n;i++){
      go(pads[i]);press('E','call');
      if(s.mustCalm){
        go(s.stop);wait(18);tick('','act');wait(35);assert.equal(s.calm,48);
      }else if(s.mustRide){
        go(s.stop);
        if(variant&&i===1){
          while((s.ticks+1)%240<120)tick();
          press('E','miss');assert.equal(s.ride,0);
        }
        while((s.ticks+1)%240>=110)tick();
        tick('',i===1?'act':'raft');press('E','board');assert.ok(s.ride);wait(120);
        continue;
      }
      go([0,0]);tick('','home');
    }
  }else if(g==='outpost'){
    pads.forEach((p,i)=>{go(p);press('E',i===s.n-1?'act':'build')});
    assert.equal(s.score,s.n-1);
    if(variant){go(pads[0]);press('E','flip');}
    go(pads[s.destination]);press('E','link');
  }else{
    if(variant){
      for(let i=0;i<s.n;i++)press('E');
      for(let i=0;i<s.n;i++)press('S');
    }
    for(const [i,k] of plan.route.entries()){
      while(s.cursor!==k)press('D');
      press('E',i===s.n-2?'act':'add');
    }
    assert.ok(s.used<=plan.budget);
    press('W','depart');
    for(let i=0;!s.complete&&i<2000;i++)tick();
  }
  assert.ok(s.complete,g+' seed '+r.seed+' '+s.hint);
  tick('','finish');
  return {plan,op,checks,sounds,score:s.score,ticks:s.ticks};
}
module.exports={...m.exports,stock,stages,route,openingRoute};
