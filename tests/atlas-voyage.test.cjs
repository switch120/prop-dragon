const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {kits,route,Round,board,generate}=require('./atlas-voyage-routes.cjs');

test('illustrated upgrades preserve the opening and exports for existing v2 recipes',async()=>{
  for(const r of kits){
    const legacy={...r,v:2},old=new Round(board(legacy));
    const {after,...intro}=board(r);
    assert(after.voyage);
    assert.deepEqual(old.b,intro);
    old.score=old.b.n;old.outcome='Cleared';old.action(0,0,'KeyE');
    assert(old.done&&!old.night);
    const lost=new Round(board(r));lost.finish(false,'Lost');lost.action(0,0,'KeyE');
    assert(lost.done&&!lost.night);
    const v2=await generate(legacy,'old'),files=await generate(r,'new');
    assert.deepEqual(files['base.gd'],v2['controller.gd']);
    assert(!v2['assets/bonus.svg']&&!v2['base.gd']);
    const metadata=JSON.parse(Buffer.from(files['foundation.json'])).assets;
    for(const path of ['assets/bonus.svg','sounds/'+r.scenario+'.wav']){
      assert(files[path]?.length>1024,path);
      assert(metadata.some(item=>item.path===path),path);
    }
  }
});

test('every illustrated stage has a playable route on 128 layouts for each count and speed extreme',()=>{
  for(const r of kits){
    route(r,true);
    for(let seed=1;seed<=128;seed++)for(const count of [3,4,5,6,7,8]){
      for(const speed of [3,6,9])route({...r,seed,count,speed});
    }
  }
});

test('repeated Space cannot win the race without choosing a port',()=>{
  const r=kits.find(r=>r.scenario==='corsair');
  for(let seed=1;seed<=128;seed++)for(let count=3;count<=8;count++){
    const s=new Round(board({...r,count,seed}));
    s.score=count;s.finish(true,'Won');s.action(0,0,'KeyE');
    assert.equal(s.pirates,1);
    for(let turn=0;turn<12&&!s.done;turn++)s.action(0,0,'Space');
    assert(s.done&&s.score<count);
  }
});

test('the diver can run out of air, and the hauler can wreck or run dry before the finish',()=>{
  for(const g of ['trench','cinder']){
    const b=board({...kits.find(r=>r.scenario===g),count:8}),s=new Round(b);
    s.score=b.n;s.finish(true,'Won');s.action(0,0,'KeyE');
    if(g==='trench'){
      for(let i=0;i<1200&&!s.done;i++)s.step(1/60,1,0);
      assert.equal(s.outcome,'Out of oxygen');
    }else{
      function run(wreck){
        for(const [wall,,repair] of b.pieces){
          const lane=wreck?wall:repair===-1?(wall+1)%3:repair;
          while(!s.done&&s.focus!==lane)s.action(Math.sign(lane-s.focus),0);
          s.action(0,0,'Space');
          const turn=s.turn;
          for(let i=0;i<200&&s.turn===turn&&!s.done;i++)s.step(1/60,0,1);
          if(s.done)break;
        }
      }
      run(true);assert.equal(s.outcome,'Engine wrecked');
      s.action(0,0,'KeyE');run(false);assert.equal(s.outcome,'Out of fuel');
    }
    s.action(0,0,'KeyE');assert(s.night&&!s.done&&s.life===3&&s.reserve===100);
  }
});

test('burrow warns immediately on an edge trap and undo clears the warning',()=>{
  const r=kits.find(r=>r.scenario==='burrow');
  const s=new Round(board({...r,seed:1,count:4}));
  s.action(0,-1);s.action(1,0);s.action(1,0);s.action(1,0);
  assert.match(s.note,/trapped.*undo/);
  assert.deepEqual(s.b.pieces[0],[8,2]);
  s.action(0,0,'KeyU');
  assert.equal(s.note,'');
  assert.deepEqual(s.b.pieces[0],[7,2]);
});

test('a vent supplies a single capped refill and never deposits a pearl',()=>{
  const r=kits.find(r=>r.scenario==='trench');
  const s=new Round(board(r));s.score=r.count;s.finish(true,'Won');s.action(0,0,'KeyE');
  const [x,y]=s.b.after.voyage.vent;
  Object.assign(s,{x,y,active:true,reserve:90,score:1,bag:1});
  s.step(1/60,0,0);assert(!s.usedAir);
  s.score=2;s.bag=0;s.step(1/60,0,0);assert(!s.usedAir);
  s.bag=1;s.step(1/60,0,0);
  assert(s.usedAir&&s.reserve===100&&s.bag===1&&s.score===2);
  s.x=x-62;s.step(1/60,0,0);s.x=x;
  for(let i=0;i<600&&!s.done;i++)s.step(1/60,0,0);
  assert.equal(s.outcome,'Out of oxygen');
  s.action(0,0,'KeyE');assert(!s.usedAir&&!s.bag&&!s.score);
});

test('six miles allow continuous braking and a 1.1 second reaction at every crossing',()=>{
  const r=kits.find(r=>r.scenario==='cinder');
  for(let seed=1;seed<=128;seed++)for(const speed of [6,9])for(const brake of [0,1]){
    const s=new Round(board({...r,speed,seed,count:6}));
    s.score=6;s.finish(true,'Won');s.action(0,0,'KeyE');s.action(0,0,'Space');
    for(const [wall,,repair] of s.b.pieces){
      const turn=s.turn;
      for(let i=0;i<200&&s.turn===turn&&!s.done;i++){
        if(i===66){
          const lane=repair===-1?(wall+1)%3:repair;
          for(let j=0;j<2&&s.focus!==lane;j++)s.action(Math.sign(lane-s.focus),0);
        }
        s.step(1/60,0,brake);
      }
      assert.equal(s.turn,turn+1);
      assert.equal(s.life,3);
    }
    assert.equal(s.score,6);
    assert(Math.abs(s.reserve-(brake?4:28))<.05,'No accidental refuels');
  }
});

if(process.env.FOUNDATION_GODOT){
  test('the exported controllers replay both acts with Studio input and matching results',async t=>{
    for(const r of kits){
      const files=await generate(r,r.scenario),vectors=[route(r,true)];
      for(let seed=1;seed<=128;seed++)for(const count of [3,8])for(const speed of [3,9]){
        vectors.push(route({...r,seed,count,speed}));
      }
      const root=mkdtempSync(join(tmpdir(),'pd-voyage-'));
      t.after(()=>rmSync(root,{recursive:true,force:true}));
      for(const dir of ['assets','textures','sounds'])mkdirSync(join(root,dir),{recursive:true});
      for(const [file,bytes] of Object.entries(files))writeFileSync(join(root,file),bytes);
      writeFileSync(join(root,'routes.json'),JSON.stringify(vectors));
      copyFileSync(join(__dirname,'verify-atlas-voyage.gd'),join(root,'replay.gd'));
      for(const args of [['--import'],['--fixed-fps','60','--script','replay.gd']]){
        const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{timeout:60000,encoding:'utf8'});
        const log=p.stdout+' '+p.stderr;
        assert.equal(p.status,0,log);
        assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Parse Error/,log);
        if(args.includes('replay.gd'))assert(log.includes('VOYAGE '+r.scenario+' '+vectors.length),log);
      }
    }
  });
}
