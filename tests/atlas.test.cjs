const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const lib={};
const {outputFiles}=buildSync({entryPoints:['ui/atlas.ts'],bundle:true,write:false,format:'cjs',platform:'node'});
new Function('module',outputFiles[0].text)(lib);
const {board,Round,ports,trace}=lib.exports;

// Try each legal claim against the actual deterministic pirate, stopping at a winning line.
function canWin(s){
  if(s.done)return s.outcome==='Sky routes secured';
  for(const port of ports(s.b,1)){
    const b={...s.b,pieces:s.b.pieces.map(p=>p.slice())};
    const next=Object.assign(new Round(b),{focus:port,score:s.score,pirates:s.pirates,turn:s.turn});
    next.action(0,0,'Space');
    assert.equal(b.pieces[port][3],1);
    if(canWin(next))return true;
  }
  return false;
}
test('Cloud Corsairs can be won at every target and layout',()=>{
  const recipe={v:2,mode:'strategy',scenario:'corsair',theme:'desert',fits:0,speed:5,seconds:45};
  for(let count=3;count<=8;count++){
    // The graph is fixed. Only compass values vary within a target.
    const checked=new Set();
    for(let seed=1;seed<=99999;seed++){
      const b=board({...recipe,count,seed});
      const key=b.pieces.map(p=>p[2]).join('');
      if(checked.has(key))continue;
      assert(canWin(new Round(b)),`No winning route for count ${count}, seed ${seed}`);
      checked.add(key);
    }
  }
});
function defend(state,aim=true){
  for(let i=0;i<40&&!state.done;i++){
    const threats=state.b.pieces.filter(p=>p[1]<=7);
    assert(threats.length,'unfinished wave has no visible attacker');
    assert.equal(new Set(threats.map(([lane,x])=>lane*10+x)).size,threats.length,'hidden attacker');
    if(state.charge===3)state.action(0,0,'KeyE');
    else {
      const urgent=threats.sort((a,b)=>a[1]/a[2]-b[1]/b[2]||a[1]-b[1])[0];
      if(aim)for(let j=0;j<2&&state.focus!==urgent[0];j++)state.action(0,1);
      state.action(0,0,'Space');
    }
  }
  return state.outcome;
}
test('Batter Brigade has a full-health defense and visible targets for every layout',()=>{
  const recipe={v:2,mode:'strategy',scenario:'batter',theme:'dusk',fits:0,speed:5,seconds:45};
  for(let count=3;count<=8;count++){
    const checked=new Set();
    for(let seed=1;seed<=99999;seed++){
      const b=board({...recipe,count,seed});
      const key=JSON.stringify(b.pieces);
      if(checked.has(key))continue;
      const state=new Round(b);
      assert.equal(defend(state),'Castle defended',`Count ${count}, seed ${seed}`);
      assert.equal(state.life,3);
      checked.add(key);
    }
  }
  const fixedLane=new Round(board({...recipe,count:5,seed:16}));
  assert.equal(defend(fixedLane,false),'Cake overrun');
});
const delta = {w:[0,-1],a:[-1,0],s:[0,1],d:[1,0]};
const pos = ([x,y]) => y * 10 + x;
const advance = (p,k) => p + pos(delta[k]);
const move = (r,k) => r.action(...delta[k]);
// Solve one acorn at a time, allowing pushes only of the chosen acorn.
// State is (badger, acorn, route). Walls and all other acorns stay fixed.
function route(r,idx){
  const goal = pos(r.b.targets[idx]), start=pos(r.b.pieces[idx]);
  const occupied = new Set([...r.b.obstacles, ...r.b.pieces.filter((_,i)=>i!==idx)].map(pos));
  const free = n => n>=0 && n<=68 && n%10!==9 && !occupied.has(n);
  const q=[[pos([r.x,r.y]),start,'']], seen = new Set();
  for(let front=0;front<q.length;front++){
    const [p,a,path] = q[front];
    if(a===goal)return path;
    for(const k of Object.keys(delta)){
      const next=advance(p,k), acorn=next===a?advance(a,k):a, id=next*100+acorn;
      if(free(next) && free(acorn) && !seen.has(id)){
        seen.add(id);q.push([next,acorn,path+k]);
      }
    }
  }
  throw new Error('No route for piece '+idx+' on '+JSON.stringify(r.b));
}
function burrow(b) {
  const r = new Round(b);
  const sideways = i => Number(b.pieces[i][0]!==b.targets[i][0]);
  const order = b.pieces.map((_,i)=>i).sort((a,z)=>sideways(z)-sideways(a));
  for(const i of order) {
    const path=route(r,i);
    for(const k of path)move(r,k);
    assert.equal(pos(b.pieces[i]),pos(b.targets[i]));
  }
  assert.equal(r.outcome,'Garden in bloom');
  return r.turn;
}
function prism(b) {
  assert.equal(trace(b).win,false);
  const r=new Round(b);
  for(let i=0;i<b.n&&!r.done;i++){
    const [x,y,direction]=b.pieces[i];
    const j=i-(i%2);
    const expected=Number((b.pieces[j+1]??b.home)[1]<b.pieces[j][1]);
    if(direction!==expected)r.action(0,0,'Space');
    if(i+1<b.n&&!r.done)move(r,'d');
  }
  assert.equal(r.outcome,'Sanctuary alight');
  assert.equal(r.score,b.n);
  return r.turn;
}
test('every generated puzzle can be solved and reflected beams never grant false wins',()=>{
  for(const scenario of ['prism','burrow'])for(let count=3;count<=8;count++){
    const seen=new Set(),layouts=new Set();
    for(let seed=1;seed<=99999;seed++){
      const b=board({v:2,mode:'puzzle',theme:scenario==='prism'?'desert':'forest',speed:5,count,seconds:45,seed,fits:0,scenario});
      const key=JSON.stringify([b.start,b.home,b.pieces,b.targets]);
      if(seen.has(key))continue;
      seen.add(key);
      if(scenario==='burrow'){burrow(b);continue;}
      const layout=JSON.stringify([b.start,b.home,b.pieces.map(p=>p.slice(0,2))]);
      if(!layouts.has(layout)){
        layouts.add(layout);
        for(let mask=0;mask<1<<count;mask++){
          const c={...b,pieces:b.pieces.map(([x,y],i)=>[x,y,(mask>>i)&1])};
          const {win}=trace(c);
          c.pieces[0][2]^=1;
          const r=new Round(c);
          r.action(0,0,'Space');
          assert.equal(r.done,win);
          assert.equal(r.score===count,win);
          assert.ok(r.score>=0&&r.score<=count);
        }
      }
      prism(b);
    }
  }
});
// Verify achievable eight-direction routes in both directions. Each item
// gets its own outing, including a wait at camp to refill before departure.
test('survival pickups can be returned at every speed without a reserve upgrade',()=>{
  for(const scenario of ['kindle','trench'])for(let speed=3;speed<=9;speed++){
    const b=board({v:2,scenario,mode:'survival',seed:scenario==='kindle'?81:11,theme:'snow',count:8,speed,fits:0,seconds:45});
    const r=new Round(b);
    const walk=([x,y])=>{
      for(let i=0;i<600&&!r.done;i++){
        const dx=x-r.x,dy=y-r.y;
        if(Math.abs(dx)<2.2&&Math.abs(dy)<2.2)return;
        r.step(.016,Math.abs(dx)<2.2?0:Math.sign(dx),Math.abs(dy)<2.2?0:Math.sign(dy));
      }
    };
    walk(b.home);
    for(const p of b.pieces.slice()){
      if(!b.pieces.includes(p))continue;
      for(let i=0;i<90;i++)r.step(.016,0,0);
      // Wait out blizzards under cover. Use the clear corridor above
      // the jellyfish before diving vertically down a pearl column.
      if(scenario==='kindle'){
        for(let t=0;t<751&&r.elapsed%12>1&&!r.done;t++)r.step(.016,0,0);
      }else walk([p[0],b.home[1]]);
      walk([p[0],Math.min(449,p[1])]);
      if(scenario==='trench')walk([p[0],b.home[1]]);
      walk(b.home);
    }
    assert.equal(r.score,8,scenario+' at speed '+speed+' '+r.outcome);
  }
});

test('Cinder Mile has fuel on safe lanes at every checkpoint, costs fuel to brake and can be lost',()=>{
  const race=(seed=73,speed=6,count=6)=>new Round(board({v:2,scenario:'cinder',mode:'survival',theme:'desert',speed,count,seconds:45,seed,fits:0}));
  const full=race(),slow=race();
  full.step(.05,0,0);
  assert.equal(full.reserve,100);
  for(const r of [full,slow])r.action(0,0,'Space');
  full.step(.05,0,0);slow.step(.05,0,1);
  assert.equal(full.reserve,slow.reserve);
  assert(full.elapsed>slow.elapsed);
  for(let i=0;i<400;i++)slow.step(.05,0,1);
  assert(slow.done&&slow.score<slow.b.n);
  for(const speed of [3,6,9])for(const count of [3,6,8])for(const seed of [1,73,9831,99999]){
    const r=race(seed,speed,count);
    for(const [wall,fuel,other] of r.b.pieces){
      const where=fuel>=0?fuel:[0,1,2].find(x=>x!==wall&&x!==other);
      assert(where!==undefined&&where!==wall&&where!==other);
      assert.equal(fuel>=0,r.turn%3===0);
      while(r.focus!==where)r.action(Math.sign(where-r.focus),0);
      r.action(0,0,'Space');
      const start=r.turn;
      for(let i=0;i<60&&r.turn===start;i++)r.step(.05,0,0);
      assert.equal(r.turn,start+1);
    }
    assert.equal(r.life,3);assert.equal(r.score,count);
    assert.equal(r.outcome,'Reached the refuge');
  }
});
