const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const output=buildSync({entryPoints:['ui/flight/island.ts'],bundle:true,platform:'node',write:false,format:'cjs'});
const lib={};
new Function('module',output.outputFiles[0].text)(lib);
const {Island,ledges}=lib.exports;

test('The complete one-island route works with movement, two jump presses and fire',()=>{
  const sounds=[];
  const game=new Island(name=>sounds.push(name));
  let air=0,shield=false,open=false;
  for(let frame=0;frame<2400 && !game.won;frame++){
    air=game.grounded?0:air+1;
    const x=game.x;
    const jump=game.grounded
      ?ledges.some(([,edge,,small])=>!small && edge-x<89 && edge-x>6)
      :air===26 && x<8450 && !(x>3300 && x<3800);
    const wait=(game.wind && x>9160 && game.y<1010) || (game.keeper && x>7760);
    if(game.keeper?.phase==='dive')shield=true;
    if(game.keeper?.phase==='return')open=true;
    game.step(wait?0:1,jump,air!==25,true,false);
  }
  assert(game.won,JSON.stringify(game));
  assert.equal(game.falls,0);
  assert.equal(game.flames,3);
  assert(shield && open && !game.keeper);
  assert.equal(sounds.at(-1),'bell');
  const time=game.time;
  game.step(-1,true,true,true,true);
  assert.equal(game.time,time);
});

test('Unlit braziers gate progress, first fire restores health and a fall returns to safety',()=>{
  const game=new Island();
  for(let i=0;i<200;i++)game.step(1,false,false,false,i===65);
  assert.equal(game.x,1095);
  game.hp=1;
  game.step(1,false,false,true,false);
  assert.equal(game.flames,1);
  assert.equal(game.hp,4);
  for(let i=0;i<120 && !game.falls;i++)game.step(1,false,false,false,false);
  assert.equal(game.falls,1);
  assert.equal(game.hp,3);
  assert(game.x<1190 && game.grounded && game.ready);
  game.step(1,true,true,false,false);
  for(let i=0;i<22;i++)game.step(1,false,false,false,false);
  game.step(1,true,true,false,false);
  assert(!game.ready && game.vy>700);
});

test('A diving keeper can be countered, the last brazier stays cold while it lives',()=>{
  const game=new Island();
  game.flames=2;game.x=8430;game.floor=game.y=310;
  const bird=game.keeper;
  bird.phase='dive';bird.startX=8460;bird.startY=405;
  game.step(1,false,false,true,true);
  assert.equal(game.flames,2);
  assert.equal(game.hp,4);
  assert.equal(bird.hp,2);
  assert.equal(bird.phase,'return');
});
