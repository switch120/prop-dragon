const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {buildSync}=require('esbuild');

const lib={};
const bundle=buildSync({stdin:{contents:"export * from './ui/atlas';export {generate} from './ui/foundation-godot';export {starterFile} from './ui/foundation-art'",resolveDir:process.cwd()},
  target:'node22',loader:{'.gd':'text','.gz':'binary','.wav':'binary'},bundle:true,platform:'node',write:false,format:'cjs'});
new Function('module',bundle.outputFiles[0].text)(lib);
const {Round,board,generate,starterFile}=lib.exports;
const recipe=(scenario,seed,count,speed=5)=>({v:3,scenario,seed,count,speed,seconds:45,fits:0,...(scenario==='batter'?
  {mode:'strategy',theme:'dusk'}:{mode:'survival',theme:'snow'})});
const defaults={batter:recipe('batter',16,5),kindle:recipe('kindle',81,4,6)};
const start=r=>{
  const s=new Round(board(r));
  // Intro is exercised separately. Advance via the same win gate on all seeds.
  s.score=s.b.n;s.outcome='Cleared';s.action(0,0,'KeyE');
  assert(s.night&&!s.done);
  return s;
};

test('night stages never replace saved v2 recipes, and the opening must be won',async()=>{
  for(const r of Object.values(defaults)){
    const legacy={...r,v:2},old=new Round(board(legacy));
    const first=board(r);
    const {after,...intro}=first;
    assert(after);
    assert.deepEqual(old.b,intro);
    old.score=old.b.n;old.outcome='Cleared';old.action(0,0,'KeyE');
    assert(old.done&&!old.night);
    const lost=new Round(first);lost.finish(false,'Lost');lost.action(0,0,'KeyE');
    assert(lost.done&&!lost.night);
    const v2=await generate(legacy,'old');
    const files=await generate(r,'new');
    assert.deepEqual(files['base.gd'],v2['controller.gd']);
    assert(!v2['assets/bonus.svg']&&!v2['base.gd']);
    assert.deepEqual(files['assets/bonus.svg'],await starterFile(r,'assets/bonus.svg'));
    const id=r.scenario==='batter'?'jam':'shelter';
    const guide=Buffer.from(files['README.txt']).toString();
    assert(guide.includes('assets/bonus.svg')&&guide.includes('sounds/'+id+'.wav'));
    const metadata=JSON.parse(Buffer.from(files['foundation.json'])).assets;
    for(const [path,suffix] of [['assets/bonus.svg',''],['sounds/'+id+'.wav','-sound']]){
      assert.equal(metadata.find(a=>a.path===path).source.id,'pd-v3-'+r.scenario+'-'+id+suffix);
      assert(files[path].length>1024);
    }
  }
});

// Use keyboard actions rather than editing the focused lane. Save the actual
// key sequence to replay in the exported Godot controller.
function siege(r,blind=false,trace){
  const s=start(r);
  function key(name){
    trace?.push([name,0,1]);
    if(name==='down')s.action(0,1);
    else s.action(0,0,name);
  }
  function aim(lane){for(let i=0;i<2&&s.focus!==lane;i++)key('down');}
  while(!s.done&&s.turn<60){
    if(blind){key('down');key('Space');continue;}
    const time=p=>Math.ceil(p[1]/p[2])+(s.jammed===p[0]?s.frozen:0);
    const threats=s.b.pieces.slice().sort((a,b)=>time(a)-time(b));
    const due=threats.filter(p=>time(p)===1);
    assert.equal(new Set(threats.map(([a,d])=>a*10+d)).size,threats.length,'Obscured enemy');
    if(due.length>=3&&s.charge===3){
      const double=due.find(p=>due.some(q=>q!==p&&p[0]===q[0]));
      if(double){aim(double[0]);key('KeyU');}
      else key('KeyE');
    }else{aim(threats[0][0]);key('Space');}
  }
  assert(s.done,'Unfinished siege');
  return s;
}
test('a deliberate defense beats every sampled siege while blind rotation cannot',()=>{
  for(const count of [3,4,5,6,7,8]){
    let wins=0;
    for(let seed=1;seed<=128;seed++){
      const r=recipe('batter',seed,count),s=siege(r);
      assert.equal(s.life,3,'Full defense '+seed+' / '+count);
      assert.equal(s.outcome,'Midnight feast saved');
      const failed=siege(r,true);
      if(failed.score===count)wins++;
      failed.action(0,0,'KeyE');
      assert.equal(failed.life,3);
      assert.equal(failed.turn,0);
      assert.deepEqual(failed.b.pieces,s.b.after.waves[0]);
    }
    assert(wins<=12,'Blind rotation clears too many waves');
  }
});

// All movement follows the same eight-direction input as Studio. We use calm
// weather for a full return trip. An alternative route spends a spare bundle
// on either of two sites, then waits there for the first storm to blow over.
function frost(r,route,trace){
  const s=start(r),b=s.b;
  const distance=([x,y])=>Math.hypot(x-s.x,y-s.y);
  let frames=0,first=0;
  function step(x=0,y=0){
    if(trace){
      const last=trace.at(-1);
      if(last?.[0]===x&&last[1]===y)last[2]++;
      else trace.push([x,y,1]);
    }
    s.step(1/60,x,y);
    if(++frames>12000)throw Error('No finish '+JSON.stringify(r));
    if(s.bag&&!first)first=frames;
  }
  function walk([x,y]){
    for(let i=0;i<600&&!s.done;i++){
      const dx=x-s.x,dy=y-s.y;
      if(Math.abs(dx)<2.2&&Math.abs(dy)<2.2)return;
      step(Math.abs(dx)<2.2?0:Math.sign(dx),Math.abs(dy)<2.2?0:Math.sign(dy));
    }
  }
  if(route==='build'){
    walk(b.pieces[0]);
    walk(b.after.sites[s.x<480?0:1]);
    const held=s.bag;
    for(let i=0;i<2;i++){trace?.push(['KeyE',0,1]);s.action(0,0,'KeyE');}
    assert(s.hut!==-1&&s.bag===held-1,'Exactly one log to build');
    assert(frames<=12*60,'Build within 12 seconds');
    while(!s.done&&s.elapsed<8)step();
    walk(b.home);
  }
  for(let i=0;!s.done&&i<12;i++){
    if(s.score===b.n){step();while(!s.done)step();break;}
    if(route!=='rush')while(!s.done&&s.active&&(s.reserve<99.99||(s.elapsed+3)%11>1))step();
    while(!s.done&&s.bag<(route==='rush'?2:1)&&b.pieces.length){
      walk(b.pieces.slice().sort((a,z)=>distance(a)-distance(z))[0]);
    }
    walk(b.home);
  }
  assert(s.done);
  assert(first>0&&first<=180,'First pickup within 3 seconds');
  if(s.score===b.n)assert(s.elapsed>=8,'Victory before blizzard');
  return s;
}
test('128 layouts support building or banking at all three speeds and rule out pair rushing',()=>{
  for(const speed of [3,6,9]){
    const sites=new Set();
    for(let seed=1;seed<=128;seed++){
      const r=recipe('kindle',seed,4,speed);
      const build=frost(r,'build');
      sites.add(build.hut);
      assert.equal(build.outcome,'Valley alight');
      assert.equal(frost(r,'bank').outcome,'Valley alight');
      assert.equal(frost(r,'rush').outcome,'Fire went dark');
    }
    assert.equal(sites.size,2);
    for(const count of [3,5,6,7,8]){
      const r=recipe('kindle',81,count,speed);
      assert.equal(frost(r,'build').outcome,'Valley alight');
      assert.equal(frost(r,'bank').outcome,'Valley alight');
    }
  }
});

if(process.env.FOUNDATION_GODOT){
  test('the exported Godot project replays measured Studio night decisions offline',async t=>{
    for(const scenario of ['batter','kindle']){
      const files=await generate(defaults[scenario],scenario);
      const vectors=[];
      for(const speed of scenario==='batter'?[5]:[3,6,9])for(let seed=1;seed<=128;seed++){
        const r={...defaults[scenario],seed,speed},actions=[];
        const s=scenario==='batter'?siege(r,false,actions):frost(r,'build',actions);
        const result={seed,speed,actions,after:s.b.after,life:s.life,score:s.score,hut:s.hut,bag:s.bag,elapsed:s.elapsed,reserve:s.reserve,outcome:s.outcome};
        // Exercise the exported project unmodified before the larger sweep.
        if(seed===defaults[scenario].seed&&speed===defaults[scenario].speed)vectors.unshift(result);
        else vectors.push(result);
      }
      const root=mkdtempSync(join(tmpdir(),'pd-night-'));
      t.after(()=>rmSync(root,{recursive:true,force:true}));
      for(const dir of ['assets','textures','sounds'])mkdirSync(join(root,dir),{recursive:true});
      for(const [file,bytes] of Object.entries(files))writeFileSync(join(root,file),bytes);
      writeFileSync(join(root,'routes.json'),JSON.stringify(vectors));
      copyFileSync(join(__dirname,'night-replay.gd'),join(root,'replay.gd'));
      for(const args of [['--import'],['--fixed-fps','60','--script','replay.gd']]){
        const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{timeout:60000,encoding:'utf8'});
        const log=p.stdout+' '+p.stderr;
        assert.equal(p.status,0,log);
        assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Parse Error/,log);
        if(args.includes('replay.gd'))assert(log.includes('NIGHT '+scenario+' '+vectors.length),log);
      }
    }
  });
}
