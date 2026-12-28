'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const laneSign=([text])=>/^[×＋] (Fire|Fuel)$/.test(text);

const {outputFiles}=buildSync({
  stdin:{contents:"export {play} from './ui/foundation-play'; export {gameKits} from './ui/game-kits'; export {layout} from './ui/foundation'",resolveDir:process.cwd()},
  bundle:true,write:false,target:'node22',platform:'node',format:'cjs',
  loader:{'.gd':'text','.gz':'binary','.wav':'binary','.webp':'binary'}
});

// Drive the regular preview loop. Record drawing commands instead of taking
// pixel snapshots, which differ across browsers when scaling the same art.
function preview(t,id,version=3){
  let next,now=0,label;
  const labels=[],glows=[];
  const noop=()=>{},gradient={addColorStop:noop};
  const context=new Proxy({
    createLinearGradient:()=>gradient,
    createRadialGradient:(x,y)=>{glows.push([x,y]);return gradient;},
    fillText:(text,x,y)=>labels.push([text,x,y])
  },{get:(o,k)=>o[k]??noop});
  const canvas=Object.assign(new EventTarget(),{getContext:()=>context,style:{}});
  const environment={
    module:{},window:new EventTarget(),document:Object.assign(new EventTarget(),{
      activeElement:canvas,hasFocus:()=>true,createElement:()=>canvas
    }),
    matchMedia:()=>({matches:false}),performance:{now:()=>now},
    Image:class {complete=true;naturalWidth=100;width=100;height=100;},
    requestAnimationFrame:fn=>{next=fn;return 1;},cancelAnimationFrame:noop
  };
  new Function(...Object.keys(environment),outputFiles[0].text)(...Object.values(environment));
  const {play,gameKits,layout}=environment.module.exports;
  const recipe={...gameKits.find(g=>g.recipe.scenario===id).recipe,v:version};
  t.after(play(canvas,recipe,text=>{label=text;},()=>true));
  function key(code,down=true){
    canvas.dispatchEvent(Object.assign(new Event(down?'keydown':'keyup'),{code}));
  }
  function advance(ticks=1){
    for(let i=0;i<ticks;i++){
      glows.length=labels.length=0;
      next(now+=1000/60);
    }
    return label;
  }
  advance();
  return {key,advance,glows,labels,pads:layout(recipe).pads};
}

test('Star Chase ties its opening light to the first live star through a jump and restart',t=>{
  const {key,advance,glows,pads}=preview(t,'star');
  const [[x,y]]=pads;
  assert.deepEqual(glows,[[x,y-52]]);
  key('KeyD');advance(14);key('Space');
  assert.match(advance(26),/^1 \/ /);
  assert.deepEqual(glows,[]);
  key('KeyD',false);key('Space',false);key('KeyR');
  assert.match(advance(),/^0 \/ /);
  assert.deepEqual(glows,[[x,y-52]]);
});

test('Cinder Mile signals the opening lanes before steering and restores them on restart',t=>{
  const {key,advance,labels}=preview(t,'cinder');
  const lanes=()=>labels.filter(laneSign);
  const initial=lanes();
  assert.deepEqual(initial.map(([text,x])=>[text.slice(2),x]),[['Fire',480],['Fuel',680]]);
  assert(initial.every(([,,y])=>y>75&&y<120)); // clear of fuel gauge and horizon
  key('KeyA');advance(100);
  assert.notDeepEqual(lanes(),initial);
  key('KeyA',false);key('KeyR');advance();
  assert.deepEqual(lanes(),initial);
});

test('legacy Cinder Mile omits the new lane signs',t=>{
  const {labels}=preview(t,'cinder',2);
  assert(!labels.some(laneSign));
});
