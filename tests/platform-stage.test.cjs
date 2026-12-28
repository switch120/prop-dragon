'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const lib={};
const bundle=buildSync({stdin:{contents:"export * from './ui/platform-stage'; export {overheadBackdrop} from './ui/overhead-plan'; export {gameKits} from './ui/game-kits'; export {valid,opening,kitAssets} from './ui/foundation'",resolveDir:process.cwd()},platform:'node',bundle:true,write:false,format:'cjs'});
new Function('module',bundle.outputFiles[0].text)(lib);
const {Traverse,platformPlan,gameKits,valid,opening,kitAssets}=lib.exports;
const {validRecipe}=require('../infra/starter/workspace.cjs');
const silent=()=>{};
const courses=gameKits.map(t=>t.recipe).filter(r=>r.mode==='platform');
test('each v3 starter has a single mode, preserves its opening and names its new part',()=>{
  assert.equal(gameKits.length,22);
  const ids=new Set();
  for(const {recipe:r} of gameKits){
    assert.equal(r.v,3);
    for(const gate of [valid,validRecipe]){
      assert(gate(r));assert(gate(opening(r)));
      assert(!gate({...r,mode:r.mode==='platform'?'rpg':'platform'}));
      if(['star','outpost','trail','vault','tide'].includes(r.scenario))assert(!gate({...r,v:2}));
    }
    ids.add(kitAssets(r).find(a=>a.id.startsWith('pd-v3-')).id);
  }
  assert.equal(ids.size,22);
});
function play(r,high,dt){
  const run=new Traverse(platformPlan(r));
  for(let t=0;t<60/dt&&!run.complete;t++){
    const x=run.plan.steps[run.next][0]+(high||run.plan.clock?0:115);
    const near=Math.abs(x-run.x)<10;
    const low=run.plan.clock&&!near&&run.score>0;
    run.tick(dt,near?0:Math.sign(x-run.x),near&&run.grounded,low,silent);
  }
  return run;
}
for(const r of courses)test(r.scenario+' routes across 128 seeds, shortest through longest, fast and slow',()=>{
  for(let seed=1;seed<=128;seed++)for(const speed of [3,r.speed,9])for(const high of [false,true]){
    const recipe={...r,seed,speed,count:3+seed%6};
    const run=play(recipe,high,high?1/60:0.035);
    assert(run.complete,JSON.stringify([recipe,run.label(),run.x,run.y]));
    if(!run.plan.clock)assert.equal(run.shortcut,high?recipe.count:0);
    assert(run.camera>0);
    assert(run.camera<=run.plan.width-960);
    const previous=run.label();
    run.tick(0.035,1,true,true,silent);
    assert.equal(run.label(),previous);
  }
});
test('walking cannot claim stars, ice breaks then reforms, and a fresh course is independent',()=>{
  const plan=platformPlan(courses.find(r=>r.scenario==='star'));
  const run=new Traverse(plan);
  for(let i=0;i<1000;i++)run.tick(1/60,1,false,false,silent);
  assert.equal(run.score,0);
  const ice=new Traverse(plan);
  ice.x=plan.steps[0][0];
  for(let i=0;i<70;i++)ice.tick(1/60,0,i===0,false,silent);
  assert(ice.fracture[0]>0&&ice.grounded);
  assert.equal(ice.score,0);
  for(let i=0;i<90;i++)ice.tick(1/60,0,false,false,silent);
  assert.equal(ice.y,464);
  for(let i=0;i<120;i++)ice.tick(1/60,0,false,false,silent);
  assert.equal(ice.fracture[0],-1);
  assert.equal(new Traverse(plan).x,66);
});

test('alternate palette reaches the exported and playable district and platform art',()=>{
  for(const {recipe:r} of gameKits.filter(g=>['rpg','sim','platform'].includes(g.recipe.mode))){
    const generate=r.mode==='platform'?lib.exports.platformBackdrop:lib.exports.overheadBackdrop;
    const variants=['snow','forest','desert','dusk'].map(theme=>generate({...r,theme}));
    assert.equal(new Set(variants).size,4,r.scenario);
    assert(!generate(r).includes('opacity=".24"'),r.scenario);
  }
});
