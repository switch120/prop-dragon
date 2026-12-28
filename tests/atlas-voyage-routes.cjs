const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const lib={};
const bundle=buildSync({stdin:{contents:"export * from './ui/atlas';export * from './ui/atlas-voyage';export {generate} from './ui/foundation-godot';export {gameKits} from './ui/game-kits'",resolveDir:process.cwd()},
  target:'node22',loader:{'.gd':'text','.gz':'binary','.wav':'binary'},bundle:true,platform:'node',write:false,format:'cjs'});
new Function('module',bundle.outputFiles[0].text)(lib);
const {Round,board,beams,at,gameKits,generate}=lib.exports;
const games=['prism','burrow','corsair','trench','cinder'];
const kits=games.map(g=>gameKits.find(({recipe})=>recipe.scenario===g).recipe);

const directions={a:[-1,0],w:[0,-1],d:[1,0],s:[0,1]};
function route(r,opening=false){
  const g=r.scenario,s=new Round(board(r)),b=s.b;
  const intro=[],actions=[];
  let log=intro;
  function tap(k){
    log.push(k);
    s.action(...(directions[k]||[0,0]),k===' '?'Space':'Key'+k.toUpperCase());
  }
  function step(keys,n=1){
    const last=log.at(-1);
    if(Array.isArray(last)&&last[0]===keys)last[1]+=n;
    else log.push([keys,n]);
    const dx=Number(keys.includes('d'))-Number(keys.includes('a'));
    const dy=Number(keys.includes('s'))-Number(keys.includes('w'));
    for(let i=0;i<n;i++)s.step(s.night?1/60:.016,dx,dy);
  }
  function drive(){
    for(const [wall,fuel,other] of b.pieces){
      let lane=[0,1,2].find(i=>i!==wall&&i!==other);
      if(s.night&&s.turn===0)lane=wall; // Scrape the wall, then take a repair.
      if(s.night&&s.turn===3)lane=other;
      const brake=s.night&&fuel===lane&&s.turn>=6;
      for(let i=0;i<2&&s.focus!==lane;i++)tap(lane<s.focus?'a':'d');
      if(!s.active)tap(' ');
      const turn=s.turn;
      for(let i=0;i<225&&turn===s.turn&&!s.done;i++)step(brake?'s':'');
      assert.equal(s.turn,turn+1);
      if(s.night&&s.turn===4)assert.equal(s.life,3);
      if(s.night&&s.turn===7)assert(s.reserve>99.9);
    }
  }
  if(opening){
    if(g==='cinder')drive();
    else if(g==='trench'){
      for(const [k,n] of [['aw',5],['a',32],['',240],['s',30],['ds',53],['ds',41],['d',35],['dw',6],['d',129],['a',143],['aw',130],['',65],['d',116],['ds',73],['aw',64],['a',22],['aw',10],['a',94]])step(k,n);
    }else for(const k of {prism:' d d dd d ',burrow:'awwsddsdwwssasswaawass',corsair:'ss d w a '}[g])tap(k);
    assert(s.done&&s.score>=b.n,'Opening '+g);
  }else{
    s.score=b.n;s.finish(true,'Cleared');
  }
  assert(s.next);s.action(0,0,'KeyE');
  assert(s.night&&!s.done);
  const v=b.after.voyage;
  log=actions;
  let capture=0;
  const mark=()=>{capture=actions.length;};
  if(g==='prism'){
    // Enumerate reflector settings, then replay the shortest route by key.
    const original=b.pieces;
    let best=Infinity,solution;
    for(let mask=0;mask<1<<b.n;mask++){
      b.pieces=original.map(([x,y,d],i)=>[x,y,d^(mask>>i&1)]);
      const turns=mask.toString(2).split('1').length-1;
      if(turns<best&&beams(b).lit.size===2){best=turns;solution=mask;}
    }
    b.pieces=original;assert(best>=3&&best<=b.n);
    tap(' ');tap('u');assert.deepEqual(b.pieces,v.pieces);
    for(let i=0;i<b.n&&!s.done;i++){
      if(i)tap('d');
      if(s.score===1)mark();
      if(solution>>i&1)tap(' ');
    }
  }else if(g==='burrow'){
    // Unlock one passage at a time, then route around all live pieces.
    for(const [i,[,y]] of v.gates.entries()){
      for(const k of i?'ddd':'d')tap(k);
      const down=y===4;
      tap(down?'s':'w');tap('d');tap('d');
      if(i===0){tap('u');assert.equal(s.latches,0);tap('d');mark();}
      assert.equal(s.latches,i?3:1);
      if(i===0){tap('a');tap('a');tap(down?'w':'s');}
    }
    for(const [a,z] of b.targets){
      const queue=[[s.x,s.y,'']],seen=new Set();
      let path;
      for(const [x,y,moves] of queue){
        if(x===a&&y===(z===0?2:4)){path=moves;break;}
        if(seen.has(y*9+x))continue;
        seen.add(y*9+x);
        for(const [k,[dx,dy]] of Object.entries(directions)){
          const i=x+dx,j=y+dy;
          if(i>=0&&i<9&&j>=0&&j<7&&!(j===3&&i===s.pot)&&at(b.obstacles,i,j)<0&&at(b.pieces,i,j)<0)queue.push([i,j,moves+k]);
        }
      }
      assert.notEqual(path,undefined);
      for(const k of path)tap(k);
      tap(z===0?'w':'s');
    }
  }else if(g==='corsair'){
    for(let j=0;j<6&&!s.done;j++){
      const i=b.pieces.findIndex(p=>p[2]===2);
      for(let k=0;k<12&&i!==s.focus;k++)tap('d');
      assert.equal(i,s.focus);tap(' ');
      if(j===0)mark();
    }
  }else if(g==='trench'){
    function swim(x,y){
      for(let i=0;i<500&&!s.done;i++){
        const dx=x-s.x,dy=y-s.y;
        const keys=(Math.abs(dx)<2.3?'':dx>0?'d':'a')+(Math.abs(dy)<2.3?'':dy>0?'s':'w');
        if(!keys)return;
        step(keys);
      }
    }
    function bank(){
      swim(...b.home);
      for(let i=0;i<80&&!s.done&&s.reserve<99.99;i++)step('');
      assert(!s.bag);
    }
    swim(191,333);swim(191,118);swim(369,118);bank();
    assert.equal(s.score,2);
    swim(566,124);mark();swim(749,153);
    assert(s.usedAir&&s.bag===1);
    if(b.n>=4)swim(840,140);
    bank();
    // Approach the seabed via the west wall to avoid all three jellyfish.
    for(let i=0;i<2&&!s.done;i++){
      swim(108,424);swim(844,424);swim(108,424);bank();
    }
  }else {
    drive();
    // Capture the brake once the truck has fully entered its chosen lane.
    const pump=actions.findIndex(a=>Array.isArray(a)&&a[0]==='s');
    if(pump!==-1){
      actions[pump][1]-=28;
      actions.splice(pump,0,['s',28]);capture=pump+1;
    }
  }
  assert(s.done&&s.score>=s.goal&&s.life===3,JSON.stringify({r,outcome:s.outcome,score:s.score,oxygen:s.reserve}));
  const result={after:b.after,seed:r.seed,speed:r.speed,count:r.count,intro,actions,capture,life:s.life,score:s.score,bag:s.bag,
    elapsed:s.elapsed,reserve:s.reserve,turn:s.turn,latches:s.latches,usedAir:s.usedAir,pirates:s.pirates,outcome:s.outcome};
  s.action(0,0,'KeyE');assert(s.night&&!s.done&&!s.turn&&!s.score&&!s.usedAir&&!s.latches);
  assert.deepEqual(s.b.pieces,v.pieces);
  return result;
}
module.exports={kits,route,Round,board,generate};
