const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const bundle=buildSync({stdin:{contents:`
  export {Scene,Group,PerspectiveCamera} from 'three';
  export {firstPlay} from './ui/first-play';
  export {firstKit} from './ui/first-kit';
  export {firstHorizon,drawPilot} from './ui/first-platform';
  export {gameKits} from './ui/game-kits';
  export {atlas,layout} from './ui/foundation';
`,resolveDir:process.cwd()},bundle:true,platform:'node',write:false,format:'cjs'});
const lib={};
new Function('module',bundle.outputFiles[0].text)(lib);
const {Scene,Group,PerspectiveCamera,firstPlay,firstKit,atlas,gameKits,firstHorizon,layout,drawPilot}=lib.exports;
const games=gameKits.filter(g=>!atlas(g.recipe)&&g.recipe.mode!=='depth');

test('opening dressing moves independently of the camera, pilot path and goal positions',()=>{
  let count=0;
  for(const {title,recipe} of games){
    if(recipe.mode==='platform')continue;
    const scene=new Scene(),pilot=new Group(),camera=new PerspectiveCamera(),goal=new Group();
    pilot.position.set(2,1,-5);pilot.rotation.y=.61;
    camera.position.set(3,1,-1);camera.rotation.y=.36;
    goal.position.set(11,2,5);
    const opening=firstPlay(recipe,scene,pilot,camera,[goal]);
    const first=scene.children[0];
    const wake=first.children[1],instrument=first.children[3],pulse=instrument.children[0];
    opening.draw(.1,true,1,true,true,false);
    if(recipe.mode==='shooter'){
      assert(pulse.visible,title);
      assert.notEqual(goal.rotation.z,0,title);
    }else{
      assert(wake.visible,title);
      assert.notEqual(pilot.rotation.z,0,title);
    }
    opening.draw(.1,true,1,true,true,true);
    if(recipe.mode==='shooter')assert.equal(pulse.visible,false,title);
    else assert.equal(wake.visible,false,title);
    assert(!goal.rotation.z&&!pilot.rotation.z&&!pilot.rotation.x,title);
    assert.deepEqual(pilot.position.toArray(),[2,1,-5],title);
    assert.deepEqual(camera.position.toArray(),[3,1,-1],title);
    assert.deepEqual(goal.position.toArray(),[11,2,5],title);
    assert.equal(camera.rotation.y,.36);assert.equal(pilot.rotation.y,.61);
    opening.clear();
    assert(!first.visible,title);
    assert.equal(pilot.rotation.order,'XYZ',title);
    assert(firstKit(recipe).pieces.length<128,title);
    count++;
  }
  assert.equal(count,11);
});

test('first-stage platform dressing follows the forked layout and leaves the pilot hitbox untouched',()=>{
  const platform=games.filter(g=>g.recipe.mode==='platform');
  assert.equal(platform.length,2);
  for(const {recipe} of platform){
    const finch=recipe.scenario==='clock';
    for(const seed of [1,99999]){
      const {pads}=layout({...recipe,seed,count:8});
      const image=firstHorizon('<svg></svg>',finch,pads);
      for(const [x,y] of pads)assert(image.includes('translate('+x+' '+y+')'));
      assert.doesNotMatch(image,/href=|<script|<image/);
    }
    const turns=[];
    const ctx=new Proxy({rotate:a=>turns.push(a)},{get:(t,k)=>t[k]??(()=>{})});
    for(const air of [-1,1])drawPilot(ctx,{naturalWidth:36},40,464,finch,0,0,1,air);
    assert.equal(turns[1],-turns[3]);
    assert(turns[1]<0);
  }
});
