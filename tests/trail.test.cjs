const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {validRecipe,tuned}=require('../infra/starter/workspace.cjs');

const source=buildSync({stdin:{contents:`
  export * from './ui/trail-route';
  export {valid,extent,kitAssets,layout,localEdit} from './ui/foundation';
  export {gameKits} from './ui/game-kits';
  export {generate} from './ui/foundation-godot';
  export {nightCue} from './ui/atlas-parts';
  export {starterFile} from './ui/foundation-art';`,resolveDir:process.cwd()},
  target:'node22',loader:{'.gd':'text','.gz':'binary','.wav':'binary'},bundle:true,platform:'node',write:false,format:'cjs'});
const lib={};
const Reader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(bytes=>{this.result=bytes;this.onloadend();});}};
new Function('module','FileReader',source.outputFiles[0].text)(lib,Reader);
const {TrailRun,blocked,cameraReach,elevation,trailState,valid,extent,kitAssets,layout,localEdit,gameKits,generate,starterFile}=lib.exports;
const {recipe:stock,title}=gameKits.find(k=>k.title==='Lantern Trail');
const legacy={v:2,mode:'adventure',theme:'dusk',fits:7,speed:5,count:5,seconds:45,seed:2};

test('Lantern Trail v3 is opt-in and classic saved projects keep their original rules',async()=>{
  assert.deepEqual(stock,{...legacy,v:3,scenario:'trail'});
  for(const recipe of [legacy,{...legacy,v:1},stock]){
    assert(valid(recipe)&&validRecipe(recipe));
    assert.equal(localEdit(recipe,'faster').v,recipe.v);
    const {mode,v,scenario,...settings}=recipe;
    const copper=tuned({recipe},JSON.stringify({...settings,speed:6})).recipe;
    assert.deepEqual(copper,{...recipe,speed:6});
  }
  for(const recipe of [{...legacy,v:3},...[
    {v:1},{v:2},{mode:'rpg'},{scenario:'rally'},{scenario:'unknown'},
    {seed:0},{speed:10},{count:2},{count:9},{pixel:1},{crossed:true}
  ].map(patch=>({...stock,...patch}))]){
    assert(!valid(recipe)&&!validRecipe(recipe),JSON.stringify(recipe));
  }
  assert.equal(extent(legacy).edge,26);
  assert.equal(extent(stock).edge,52);
  const classic=await generate(legacy,title);
  assert.equal(kitAssets(legacy).length,3);
  assert.equal(classic['assets/ferry.glb'],undefined);
  assert.equal(classic['sounds/relay.wav'],undefined);
  assert.doesNotMatch(Buffer.from(classic['controller.gd']).toString(),/resume_trail/);
  const files=await generate(stock,title);
  const scene=Buffer.from(files['Main.tscn']).toString();
  const manifest=JSON.parse(Buffer.from(files['foundation.json']));
  assert.deepEqual(manifest.recipe,stock);
  assert.ok(Buffer.from(files['controller.gd']).toString().includes('const PLAN = '+JSON.stringify(trailState(stock))));
  const ids=Array.from(scene.matchAll(/^\[ext_resource .* id="([^"]+)"/gm),m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,'Sound and model resource IDs must not overlap');
  const latch='sounds/relay.wav';
  assert.match(scene,/res:\/\/sounds\/relay\.wav/);
  assert.deepEqual(files[latch],lib.exports.nightCue('relay'));
  assert.deepEqual(manifest.assets.find(a=>a.path===latch).source,{origin:'prop-dragon',id:'pd-v3-trail-relay-sound'});
  assert.equal(Object.keys(files).filter(f=>f.endsWith('.wav')).length,4);
  for(const path of ['sounds/jump.wav','sounds/pickup.wav','sounds/pulse.wav']){
    assert.deepEqual(files[path],classic[path]);
  }
  const props=kitAssets(stock).filter(s=>s.role==='scenery');
  assert.deepEqual(props.map(s=>s.path),['assets/relay.glb','assets/ferry.glb']);
  for(const {path,id} of props){
    assert.deepEqual(files[path],await starterFile(stock,path));
    assert.deepEqual(manifest.assets.find(a=>a.path===path).source,{origin:'prop-dragon',id});
    assert.ok(scene.includes('res://'+path));
  }
});

test('relay effect is a repeatable, short PCM one-shot with distinct catch and bolt transients',()=>{
  const wav=Buffer.from(lib.exports.nightCue('relay'));
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,12),'WAVE');
  assert.equal(wav.readUInt16LE(20),1);
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt16LE(34),16);
  assert.equal(wav.readUInt32LE(40),wav.length-44);
  const rate=wav.readUInt32LE(24);
  const frames=(wav.length-44)/2;
  assert.equal(frames/rate,.48);
  const samples=Array.from({length:frames},(_,i)=>Math.abs(wav.readInt16LE(44+2*i)));
  const peak=(start,end)=>Math.max(...samples.slice(Math.round(rate*start),Math.round(rate*end)));
  assert(Math.max(...samples)<30000);
  assert(peak(0,.015)>9000&&peak(.064,.085)>9000);
  assert(peak(.05,.06)<1000&&peak(.45,.48)<200);
});

// Use the same movement steps as the keyboard controller, never teleports.
function walk(run,x,z){
  for(let n=0;n<3000;n++){
    const dx=x-run.x,dz=z-run.z;
    if(Math.hypot(dx,dz)<.35)return;
    const axis=n=>Math.abs(n)<.14?0:Math.sign(n);
    run.move(1/60,axis(dx),axis(dz),0,false);
    assert(!blocked(run.x,run.z));
  }
  assert.fail('Unreachable: '+JSON.stringify({x,z,from:[run.x,run.z],recipe:run.recipe}));
}
function visit(run,i){
  const {x,z}=run.sites[i];
  walk(run,x,z);
  assert.equal(run.nearby,i);
  assert(run.interact());
  assert(!run.interact(),'Collecting the same item twice must do nothing');
}
function waitFor(run,phase){
  for(let tick=0;tick<500;tick++){
    if(phase(run.tide))return;
    run.move(1/60,0,0,0,false);
  }
  assert.fail('Tide never changed');
}

test('every site count and seed offset has a dry two-repair route and a tide-gated ending',()=>{
  for(const seed of [1,2,3,4,5,6,7,99999])for(const count of [3,4,5,6,7,8]){
    const recipe={...stock,seed,count,speed:[3,5,9][count%3]};
    const run=new TrailRun(recipe);
    assert.equal(run.sites.length,count);
    assert.deepEqual(layout(recipe).pads,run.sites.map(s=>[s.x,s.z]));
    assert(!run.interact());
    // The perimeter route is usable without entering the darker caves.
    walk(run,-38,36);
    visit(run,0);
    assert.equal(elevation(run.x),6);
    walk(run,-38,-21);
    walk(run,run.sites[2].x,-21);
    visit(run,2);
    assert.equal(run.jobs,2);
    assert.match(run.hint(),/Dock/);
    walk(run,40,-42);
    walk(run,40,36);
    walk(run,0,36);
    assert.match(run.hint(),/Launch ferry/);
    assert(!run.crossed&&run.interact()&&run.crossed);
    assert(!run.interact());
    walk(run,5,36);
    assert.match(run.hint(),/Marsh coupling/);
    walk(run,40,36);
    walk(run,40,run.sites[1].z);
    waitFor(run,t=>t>=4);
    assert.match(run.hint(),/low tide in [1-4]s/);
    assert(!run.interact());
    assert.equal(run.jobs,2);
    waitFor(run,t=>t<4);
    visit(run,1);
    assert.equal(run.jobs,3);
    assert.equal(run.count,3);
    const resumed=new TrailRun(recipe);
    resumed.restore(run.checkpoint());
    assert.equal(resumed.hint(),'Night ferry running');
  }
});

test('all six repair orders survive every checkpoint across 128 seeds at both speed limits',()=>{
  const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const seeds=Array.from({length:128},(_,i)=>1+Math.floor(i*99998/127));
  for(const seed of seeds)for(const speed of [3,9])for(const order of orders){
    const recipe={...stock,seed,speed,count:3+seed%6};
    let run=new TrailRun(recipe);
    function resume(){
      const saved=JSON.parse(JSON.stringify(run.checkpoint()));
      run=new TrailRun(recipe);
      run.restore(saved);
      assert.deepEqual(run.checkpoint(),saved);
      assert(run.atDock);
    }
    for(const [step,i] of order.entries()){
      // Go around the ridge or take the tunnel to the mill.
      const {x,z}=run.sites[i];
      if(i===2)walk(run,0,-21);
      else walk(run,x,36);
      if(i===1){
        walk(run,x,z);
        waitFor(run,t=>t<4);
      }
      visit(run,i);
      assert.equal(run.jobs,step+1);
      resume();
      assert.equal(run.jobs,step+1);
      if(step===1){
        assert(!run.crossed&&run.interact());
        resume();
      }else assert(!run.interact());
      assert.equal(run.crossed,step>=1);
    }
    assert.equal(run.hint(),'Night ferry running');
    run.reset();
    resume();
    assert(!run.crossed&&!run.jobs&&!run.count);
    assert.equal(run.tide,0);
  }
});

test('optional finds never repair the ferry and all eight are reachable through both caves',()=>{
  const run=new TrailRun({...stock,count:8});
  assert.match(run.hint(),/Marsh coupling/);
  walk(run,0,12);
  assert.match(run.hint(),/· Crystal grotto/);
  visit(run,3);
  walk(run,0,0);
  assert.match(run.hint(),/· Echo vault/);
  for(let i=0;i<120;i++)run.move(1/60,1,0,0,false);
  assert(run.x>4&&run.x<=4.25);
  assert(cameraReach(run.x,run.z,Math.PI/2)<.5);
  assert.equal(cameraReach(run.x,run.z,-Math.PI/2),5);
  walk(run,0,0);
  visit(run,4);
  assert.equal(run.jobs,0);
  walk(run,0,-21);
  visit(run,6);
  visit(run,0);
  visit(run,5);
  walk(run,0,36);
  assert(!run.interact()&&run.jobs===1);
  walk(run,40,36);
  walk(run,40,run.sites[1].z);
  waitFor(run,t=>t<4);
  visit(run,1);
  visit(run,7);
  visit(run,2);
  assert.equal(run.count,8);
  assert.equal(run.jobs,3);
  assert(!run.crossed);
  walk(run,0,-21);
  walk(run,0,36);
  assert(run.interact()&&run.crossed);
});

test('movement is relative to yaw, diagonal speed is bounded and jumps land inside the world',()=>{
  const run=new TrailRun(stock);
  run.move(.05,1,1,0,true);
  assert(Math.abs(Math.hypot(run.x,run.z-36)-stock.speed*.05)<1e-9);
  assert(run.y>0);
  for(let i=0;i<60;i++)run.move(Math.PI/240,0,0,1,false);
  const before=run.x;
  for(let i=0;i<300;i++)run.move(.05,0,-1,0,false);
  assert(run.x<before);
  assert.equal(run.x,-52);
  assert.equal(run.y,0);
  assert.equal(run.dy,0);
});

test('checkpoints restore at the dock, reject invalid data and reset independently of other recipes',()=>{
  const run=new TrailRun(stock);
  visit(run,3);
  const saved=run.checkpoint();
  assert.deepEqual(saved,{flags:8,crossed:false,tide:run.tide});
  for(const data of [null,{},'old',...[
    {flags:-1},{flags:1.5},{flags:1<<stock.count},{flags:'1'},{tide:-.1},{tide:8},{tide:Infinity},{crossed:1}
  ].map(patch=>({...saved,...patch}))]){
    run.restore(data);
    assert.deepEqual(run.checkpoint(),saved);
    assert(!run.atDock);
  }
  run.restore({...saved,crossed:true,x:52,z:52});
  assert(run.atDock&&!run.crossed);
  assert.deepEqual(run.checkpoint(),saved);
  run.reset();
  assert.deepEqual(run.checkpoint(),{flags:0,crossed:false,tide:0});
  for(const patch of [{seed:9},{count:6},{speed:6},{theme:'snow'},{seconds:90},{fits:6},{pixel:true}]){
    assert.notDeepEqual(trailState(stock),trailState({...stock,...patch}));
  }
});
