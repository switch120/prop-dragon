const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {join,dirname}=require('node:path');
const {tmpdir}=require('node:os');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const {games,journey,layout,idle,ActionRun}=require('./action-probe.cjs');

const variants=['prop','direct'];
const stock=scenario=>{
  const r=games.find(x=>x.recipe.scenario===scenario).recipe;
  return new ActionRun(r,layout(r).pads);
};

test('all five second stages support two routes on 128 seeds at standard and extreme speeds',()=>{
  assert.equal(games.length,5);
  for(const {recipe} of games){
    assert.equal(recipe.v,3);
    for(const speed of [3,recipe.speed,9])for(let seed=1;seed<=128;seed++){
      const count=speed===recipe.speed?recipe.count:3+seed%6;
      for(const variant of variants){
        const {run,events}=journey({...recipe,seed,speed,count},variant);
        const info=`${recipe.scenario} seed ${seed}, speed ${speed}, ${variant}: ${run.label()}`;
        assert(run.won,info);
        assert.equal(events.length,count,info);
        assert(events.every((t,i)=>t>(events[i-1]||0)),info);
        if(run.budget)assert(run.time>0,info);
        if(variant==='prop'&&recipe.scenario==='airmail')assert.equal(run.boosts,count,info);
        if(variant==='direct'&&recipe.scenario==='rally')assert.equal(run.boosts,0,info);
      }
    }
    const alternate=journey(recipe,'direct').run;
    const primary=journey(recipe,'prop').run;
    assert.notEqual(primary.ticks,alternate.ticks);
    if(recipe.scenario==='umbra'){
      assert.equal(alternate.time+alternate.ticks+180,primary.time+primary.ticks);
    }else{
      assert.equal(primary.boosts,recipe.scenario==='reactor'?recipe.count-2:recipe.count);
      assert.equal(alternate.boosts,0);
    }
  }
});

test('time expires before firing and a lost round stays frozen',()=>{
  for(const game of ['umbra','rally','swarm','reactor']){
    const run=stock(game);
    run.time=1;
    run.tick({...idle,fire:true});
    assert(run.stopped&&!run.won);
    assert.match(run.label(),/Time up .* E replay/);
    run.tick({...idle,back:-1});
    assert.deepEqual([run.x,run.z,run.score,run.ticks],[0,0,0,1]);
  }
});

test('rally gap blocks driving straight through, ramp bonus requires a landing',()=>{
  const s=stock('rally');
  s.yaw=-s.angle(s.leg.goal);
  const drive={...idle,back:-1};
  for(let i=0;i<180;i++)s.tick(drive);
  assert.equal(s.score,0);
  assert.equal(s.notice,'Jump or detour');
  [s.x,s.z]=s.leg.ramp;
  s.tick({...drive,fire:true});
  assert(s.y>0&&!s.spent);
  for(let i=0;i<48;i++)s.tick(drive);
  assert.equal(s.y,0);
  assert.equal(s.boosts,1);
});

test('releasing boost at the sock launches once and still requires steering into the hoop',()=>{
  const s=stock('airmail');
  [s.x,s.z]=s.leg.inlet;
  s.tick({...idle,space:true});
  assert(!s.spent);
  for(let i=0;i<15;i++)s.tick(idle);
  assert.deepEqual([s.x,s.z],s.leg.launch);
  assert.equal(s.score,0);
  assert(s.distance(s.goal)>2.9);
  [s.x,s.z]=s.leg.inlet;
  s.tick(idle);
  assert.equal(s.boosts,1);
  assert(!s.leap);
});

test('a beetle only triggers an armed pod and a purge blocks rapid fire for two seconds',()=>{
  const s=stock('swarm');
  for(let i=0;i<240;i++)s.tick(idle);
  assert.equal(s.score,0);
  s.tick({...idle,fire:true});
  assert(s.armed);
  for(let i=0;i<239;i++)s.tick(idle);
  assert.equal(s.score,1);
  assert(!s.armed);
  const r=stock('reactor');
  r.hot=true;r.score=2;
  [r.x,r.z]=r.goal;
  r.z+=2;
  r.tick({...idle,fire:true});
  assert(!r.hot&&r.lock===120);
  for(let i=0;i<119;i++)r.tick({...idle,fire:true});
  assert.equal(r.score,2);
  r.tick({...idle,fire:true});
  assert.equal(r.score,3);
});

// Include the original scripted opening so the second round can only run
// after winning a playable imported game. No save editing or score injection.
if(process.env.FOUNDATION_GODOT){
  const bundle=buildSync({entryPoints:['ui/foundation-godot.ts'],bundle:true,platform:'node',
    write:false,format:'cjs',target:'node22',loader:{'.gd':'text','.gz':'binary','.wav':'binary'}});
  const lib={};
  new Function('module','FileReader',bundle.outputFiles[0].text)(lib,class{
    readAsArrayBuffer(blob){blob.arrayBuffer().then(b=>{this.result=b;this.onloadend();});}
  });
  const opening=fs.readFileSync(join(__dirname,'play-foundation.gd'),'utf8').split('    game.set_physics_process(false)');
  assert.equal(opening.length,2,'Stock Godot driver stop point changed');
  const replay=opening[0]+fs.readFileSync(join(__dirname,'action-replay.gd'),'utf8');
  function pack(recipe,variant){
    const {run,inputs,config,events}=journey(recipe,variant,true);
    assert(run.won);
    return {config,variant,inputs,events,time:run.time,boosts:run.boosts};
  }
  for(const {title,recipe:r} of games){
    test('Godot plays and replays '+title+' and matches 256 Studio routes',async t=>{
      const root=fs.mkdtempSync(join(tmpdir(),'action-test-'));
      t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
      const files=await lib.exports.generate(r,title);
      const legacy=await lib.exports.generate({...r,v:2},title);
      assert.deepEqual(files['base.gd'],legacy['controller.gd']);
      assert(!legacy['assets/bonus.glb']);
      assert(files['assets/bonus.glb'].length>1024);
      for(const [rel,bytes] of Object.entries(files)){
        const target=join(root,rel);
        fs.mkdirSync(dirname(target),{recursive:true});
        fs.writeFileSync(target,bytes);
      }
      const cases=[],stock=variants.map(v=>pack(r,v));
      for(let seed=1;seed<=128;seed++)for(const variant of variants)cases.push(pack({...r,seed},variant));
      fs.writeFileSync(join(root,'checks.json'),JSON.stringify({cases,stock}));
      fs.writeFileSync(join(root,'complete.gd'),replay);
      for(const args of [['--import'],['--fixed-fps','60','--quit-after','17000','--script','complete.gd']]){
        const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{timeout:60000,encoding:'utf8'});
        const log=p.stdout+' '+p.stderr;
        assert.equal(p.status,0,log);
        assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Parse Error/,log);
        if(args.includes('complete.gd')){
          assert(log.includes('Compared 256/256 action routes'),log);
          for(const route of variants)assert(log.includes('Second round '+r.scenario+' '+route+' Complete'),log);
          assert(log.includes('Restored '+r.scenario),log);
        }
      }
    });
  }
}
