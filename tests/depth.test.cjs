const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {validRecipe}=require('../infra/starter/workspace.cjs');
const lib={};
const result=buildSync({stdin:{contents:`
  export * from './ui/depth/game';
  export {gameKits} from './ui/game-kits';
  export {valid,kitAssets,localEdit} from './ui/foundation';
`,resolveDir:process.cwd()},bundle:true,platform:'node',write:false,format:'cjs'});
new Function('module',result.outputFiles[0].text)(lib);
const {Run,gameKits,depthPlan,valid,kitAssets,localEdit,distance}=lib.exports;

for(const {recipe,title} of gameKits.filter(g=>g.recipe.mode==='depth')){
  test(title+' is a bounded 2.5D recipe with six reusable sprites',()=>{
    assert.equal(kitAssets(recipe).length,6);
    const command='faster with six '+(recipe.scenario==='tide'?'waves':'spires');
    assert.equal(localEdit(recipe,command),recipe,'Ask before assuming who should move faster');
    const edit=localEdit(recipe,'hero '+command);
    assert.equal(edit.count,6);
    assert.equal(edit.speed,7);
    assert.notDeepEqual(depthPlan(localEdit(recipe,'shuffle')).rooms,depthPlan(recipe).rooms);
    for(const check of [valid,validRecipe]){
      assert(check(recipe));
      for(const patch of [{v:2},{fits:1},{scenario:'trail'},{scenario:undefined},{mode:'survival'},{count:9}])
        assert(!check({...recipe,...patch}));
    }
  });
  test(title+' waits for input, can lose and can win across the editable range',()=>{
    const idle=new Run(depthPlan(recipe));
    for(let i=0;i<600;i++)idle.tick(1/60,0,0,false,false);
    assert.equal(idle.clock,0);
    idle.tick(1/60,0,0,true,false);
    for(let i=0;i<3600;i++)idle.tick(1/60,0,0,false,false);
    assert.equal(idle.hp,0);
    for(const speed of [3,6,9])for(let count=3;count<=8;count++)for(const seed of [1,recipe.seed,99999]){
      const plan=depthPlan({...recipe,speed,count,seed});
      const run=new Run(plan);
      for(let i=0;i<9000&&!run.over;i++){
        const h=run.hero;
        const nearest=items=>items.slice().sort((a,b)=>distance(h,a)-distance(h,b))[0];
        const foe=nearest(run.foes);
        const goal=run.vault?nearest(run.loot)??foe??{x:480,z:46}:foe??{x:h.x+300,z:h.z};
        const dx=goal.x-h.x,dz=goal.z-h.z;
        run.tick(1/60,Math.abs(dx)>12?Math.sign(dx):0,Math.abs(dz)>12?Math.sign(dz):0,true,!!foe&&distance(h,foe)<140);
      }
      assert(run.won,JSON.stringify({speed,count,seed,state:run.label}));
      assert.equal(run.score,count);
    }
  });
}
