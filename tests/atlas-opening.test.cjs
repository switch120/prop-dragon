const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const lib={};
const {outputFiles}=buildSync({stdin:{contents:"export * from './ui/atlas'; export * from './ui/atlas-opening'; export {gameKits} from './ui/game-kits'",resolveDir:process.cwd()},bundle:true,write:false,format:'cjs',platform:'node'});
new Function('module',outputFiles[0].text)(lib);
const {board,Round,OpeningMotion,gameKits}=lib.exports;
function setup(scenario,v=3){
  const {recipe}=gameKits.find(it=>it.recipe.scenario===scenario);
  const round=()=>new Round(board({...recipe,v}));
  return {direct:round(),played:round(),motion:new OpeningMotion()};
}

test('opening poses never defer, skip or repeat a command, even during a gesture',()=>{
  for(const scenario of ['prism','burrow','corsair','batter','cinder','kindle','trench']){
    const {direct,played,motion}=setup(scenario);
    for(const [dx,dy,key] of [[1,0,'KeyD'],[0,0,'Space'],[0,1,'KeyS'],[0,0,'KeyU'],[-1,0,'KeyA'],[0,0,'KeyE']]){
      direct.action(dx,dy,key);
      motion.action(played,dx,dy,key);
      assert.equal(JSON.stringify(played),JSON.stringify(direct),scenario);
      const {x,y}=played;
      played.step(.05,dx,dy);
      direct.step(.05,dx,dy);
      motion.step(played,.05,x,y,false);
      assert.equal(JSON.stringify(played),JSON.stringify(direct),scenario);
    }
  }
});

test('opening motion follows successful turns only and stops for undo, reduced motion and v2',()=>{
  const {motion,played}=setup('burrow');
  const {x,y}=played;
  motion.action(played,1,0,'KeyD');
  assert.deepEqual([motion.age,motion.originX,motion.originY],[0,x,y]);
  motion.step(played,0,x,y,false);
  assert.equal(motion.age,0);
  motion.action(played,0,0,'KeyU');
  assert.equal(motion.age,1);
  assert.deepEqual([played.x,played.y],[x,y]);
  const cannon=setup('batter');
  cannon.motion.action(cannon.played,0,0,'KeyE');
  assert.equal(cannon.motion.age,1);
  cannon.motion.action(cannon.played,0,0,'Space');
  assert.equal(cannon.motion.age,0);
  cannon.motion.step(cannon.played,.05,0,0,true);
  assert.equal(cannon.motion.age,1);
  const old=setup('prism',2);
  old.motion.action(old.played,0,0,'Space');
  assert.equal(old.motion.age,1);
});

test('footprints and wakes sample travel distance, age on game time and clear immediately for reduced motion',()=>{
  for(const name of ['kindle','trench']){
    const {played,motion}=setup(name);
    for(let i=0;i<10;i++){
      const {x,y}=played;
      played.step(.05,1,0);
      motion.step(played,.05,x,y,false);
    }
    assert(motion.trail.length>0);
    const count=motion.trail.length;
    motion.step(played,0,played.x,played.y,false);
    assert.equal(motion.trail.length,count);
    motion.step(played,.05,played.x,played.y,true);
    assert.equal(motion.trail.length,0);
    assert.equal(motion.stride,0);
  }
});

test('Corsair plays the winning flight even when the round ends before the next turn',()=>{
  const {played,motion}=setup('corsair');
  const last=played.focus;
  played.score=played.b.n-1;
  motion.action(played,0,0,'Space');
  assert(played.done);
  assert.equal(motion.age,0);
  assert.equal(motion.source,last);
});
