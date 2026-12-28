const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {dirname,join}=require('node:path');
const {stock,layout,opening,openingHeading,wayfinding,stages,route,openingRoute,generate,valid,overheadPlan,OverheadRound}=require('./overhead-route.cjs');

if(process.env.FOUNDATION_GODOT)for(const r of stock){
  test(r.scenario+' exported controller replays both acts, restart and remixes',async()=>{
    const root=mkdtempSync(join(tmpdir(),'overhead-'));
    try{
      const files=await generate(r,r.scenario);
      for(const [file,b] of Object.entries(files)){
        const dest=join(root,file);
        mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,b);
      }
      const presses=[...openingRoute(r),...route(r).op];
      const variants=Array.from({length:128},(_,i)=>{
        const {op,plan,checks}=route({...r,seed:i+1},i%2);
        return {op,plan,checks};
      });
      writeFileSync(join(root,'keys.json'),JSON.stringify({presses,variants}));
      copyFileSync(join(__dirname,'overhead-replay.gd'),join(root,'replay.gd'));
      for(const args of [['--import'],['--fixed-fps','60','--script','replay.gd']]){
        const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{
          timeout:60000,encoding:'utf8',env:{...process.env,HOME:root,XDG_DATA_HOME:root}
        });
        const log=p.stdout+'\n'+p.stderr;
        assert.equal(p.status,0,log.slice(-1600));
        assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR/);
        if(args[0]!=='--import'){
          assert.ok(log.includes('FINISH '+r.scenario+' '+r.count+'/'+r.count),log);
          assert.ok(log.includes('SEEDS 128 errors 0'),log);
        }
      }
    }finally{rmSync(root,{recursive:true,force:true});}
  });
}

function begin(game){
  return new OverheadRound(overheadPlan(stock.find(r=>r.scenario===game)));
}
const keys=(...names)=>new Set(names.map(k=>'Key'+k));
const none=keys(),press=(s,key)=>s.tick(none,keys(key));

test('both routes through each district can finish on 128 seeds and the recipe limits',()=>{
  assert.deepEqual(stock.map(r=>r.scenario).sort(),[...stages].sort());
  for(const r of stock){
    function check(v,variant){
      assert.ok(valid(v));
      const t=route(v,variant);
      assert.equal(t.score,v.count);
      assert.equal(t.checks.at(-1)[1],(1<<v.count)-1);
      assert.equal(t.sounds.filter(k=>k==='pickup').length,v.count);
      assert.ok(t.sounds.includes('bonus'));
      assert.ok(t.plan.stops.flat().every(Number.isFinite));
    }
    for(let seed=1;seed<=128;seed++){
      check({...r,seed},0);check({...r,seed},1);
    }
    for(let count=3;count<=8;count++)for(const speed of [3,9]){
      check({...r,count,speed,seed:1,pixel:true},0);
      check({...r,count,speed,seed:99999},1);
    }
  }
});

test('mail stays on its own bank until delivered and the bridge requires a crossing',()=>{
  const s=begin('post');
  for(let k=0;k<120;k++)s.tick(keys('D'),none);
  assert.equal(s.pos[0],2.5);
  press(s,'E');assert.equal(s.letters,2);assert(!s.lowered);
  const east=s.plan.pads.find(([x])=>x>4);
  s.pos=east;press(s,'E');assert.equal(s.score,0);
  s.pos=s.plan.pads[s.nearest()];press(s,'E');
  assert.equal(s.letters,1);assert(s.lowered&&s.wantsEast);
  s.pos=[2.5,5];s.tick(keys('D'),none);assert.equal(s.pos[0],2.5);
  s.pos=[2.5,0];s.tick(keys('D'),none);assert(s.pos[0]>2.5);
  s.pos=east;press(s,'E');assert(s.refilling);
  s.pos=[0,0];s.tick(none,none);assert(!s.lowered&&!s.refilling);
  press(s,'E');assert(s.lowered);
});

test('interrupting a rest resets it, and the shy kitten needs all 48 ticks',()=>{
  const s=begin('spirit');
  s.pos=s.plan.pads[0];press(s,'E');
  s.pos=[0,0];s.tick(none,none);
  s.pos=s.plan.pads[s.timid];press(s,'E');
  s.pos=[0,0];s.tick(none,none);assert.equal(s.score,1);
  s.pos=s.stop;
  for(let i=0;i<47;i++)s.tick(none,none);
  assert.equal(s.calm,47);
  s.tick(keys('A'),none);assert.equal(s.calm,0);
  for(let i=0;i<48;i++)s.tick(none,none);
  assert(!s.mustCalm);
  s.pos=[0,0];s.tick(none,none);assert.equal(s.score,2);
});

test('walking home, jumping or boarding between tides cannot skip the ferry',()=>{
  const s=begin('lotus');
  s.pos=s.plan.pads[0];press(s,'E');
  s.pos=[0,0];s.tick(none,none);
  s.pos=s.plan.pads[1];press(s,'E');
  s.pos=[0,0];s.tick(keys('D'),new Set(['Space']));
  assert(!s.leap&&s.mustRide);
  s.pos=s.stop;
  while(s.ticks<119)s.tick(none,none);
  press(s,'E');assert.equal(s.ride,0);
  while(s.ticks<239)s.tick(none,none);
  press(s,'E');assert.equal(s.ride,1);
  for(let i=0;i<119;i++)s.tick(keys('D'),keys('E'));
  assert.equal(s.score,2);assert.equal(s.ride,0);assert(!s.escort);
});

test('power loops cost capacity and the HUD separates the nearby switch from the next destination',()=>{
  const s=begin('outpost');
  function tap(i){s.pos=s.plan.pads[i];press(s,'E');}
  s.plan.pads.forEach((_,i)=>tap(i));
  assert.equal(s.score,s.n-1);assert(s.load>s.n+1);
  tap(0);assert.match(s.hint,/E reroute A · Next C/);
  tap(1);tap(2);
  assert.deepEqual(s.chain,[0,2,1]);
  assert(!s.complete&&s.load>s.n+1);
  assert.match(s.hint,/E reroute C · Next B/);
  tap(1);assert(s.complete);assert.equal(s.load,s.n+1);
});

test('shipping requires a full affordable itinerary and ignores stale taps on blur',()=>{
  const s=begin('harbor');
  s.step(1/120,none,keys('E'));s.step(0,none,none);s.step(1/120,none,none);
  assert.equal(s.route.length,0);
  s.step(1/120,none,keys('E'));s.step(1/120,none,none);
  assert.equal(s.route.length,1);
  press(s,'W');assert(!s.sailed);
  for(let i=1;i<s.n;i++)press(s,'E');
  assert(s.used>s.plan.budget);assert.match(s.hint,/Over budget/);
  press(s,'W');assert(!s.sailed);
  press(s,'S');assert.equal(s.route.length,s.n-1);assert.equal(s.cursor,s.n-1);
});

test('stock and forked pilots face the first nearest stop with the same transform in Godot',async()=>{
  for(const recipe of stock){
    const game=recipe.scenario;
    const original=opening(recipe);
    assert.equal(openingHeading(original),undefined);
    assert.equal(wayfinding(recipe,true).pilot,wayfinding(original).pilot);
    if(!['lotus','post','outpost'].includes(game)){
      assert.equal(openingHeading(recipe),undefined);
      assert.deepEqual(wayfinding(recipe),wayfinding(original));
      continue;
    }
    // The two count-three forks include equidistant addresses/pads.
    const z=game==='outpost'?0:6;
    for(const seed of [1,1604,9789,99999])for(let count=3;count<=8;count++){
      const fork={...recipe,seed,count};
      const rank=([x,y])=>x*x+(y-z)**2;
      const [x,y]=layout(fork).pads.sort((a,b)=>rank(a)-rank(b))[0];
      assert.equal(openingHeading(fork),Math.atan2(-x,z-y));
    }
    const files=await generate(recipe,game);
    const pilot=new TextDecoder().decode(files['Main.tscn']).split('[node name="Pilot"')[1].split('[node')[0];
    const s=wayfinding(recipe).pilot;
    assert(pilot.includes('position = Vector3(0, 0, '+z+')'));
    assert(pilot.includes('scale = Vector3('+s+', '+s+', '+s+')'));
    assert(pilot.includes('rotation = Vector3(0, '+openingHeading(recipe)+', 0)'));
  }
});
