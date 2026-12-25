const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const source=readFileSync(join(__dirname,'../ui/motion-library.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
const lib={};
new Function('exports',js.outputText)(lib);
const {bodies,skeleton,fitDrawing,validJoints,removeBranch,motions,motionTrack,matchBones,readTracks}=lib;

test('included motions retain all poses through their exact end time',()=>{
  for(const m of motions){
    const t=motionTrack(m);
    assert.equal(t.poses.at(-1).time,m.seconds);
    assert.deepEqual(readTracks([structuredClone(t)],m.seconds),[t]);
    assert.deepEqual(readTracks([t],m.seconds-.01),[]);
    assert.deepEqual(readTracks([{...t,axis:'w'}],m.seconds),[]);
  }
});
test('retarget by unique bone name only, leaving conflicting or unknown targets for manual binding',()=>{
  const track={...motionTrack(motions[0]),index:0};
  const bones=['Spine','Arm','Forearm','Arm'];
  const missing={...track,bone:'Tail'},ambiguous={...track,bone:'Arm'};
  const {matched,unbound}=matchBones([track,missing,ambiguous,track],bones);
  assert.deepEqual(matched,[{...track,index:2}]);
  assert.deepEqual(unbound,[missing,ambiguous,track]);
  assert.equal(track.index,0);
});
test('invalid or unbounded track data cannot enter the motion preview',()=>{
  const t=motionTrack(motions[0]),d=motions[0].seconds,p=t.poses[0];
  assert.deepEqual(readTracks([t],Infinity),[]);
  assert.deepEqual(readTracks(Array(1025).fill(t),d),[]);
  for(const change of [{gain:NaN},{poses:[p,p]},{poses:[null]},{poses:[{...p,pivot:{x:-1,y:0}}]}]){
    assert.deepEqual(readTracks([{...t,...change}],d),[]);
  }
});
test('all body templates are editable trees and removing a branch renumbers surviving parents',()=>{
  for(const b of bodies){
    const joints=skeleton(b);assert(validJoints(joints));assert.notEqual(joints,skeleton(b));
    assert(!validJoints([{...joints[0],parent:0}]));
    assert(!validJoints([{...joints[0],x:1.1}]));
    assert.equal(removeBranch(joints,0),joints);
  }
  const input=skeleton('Biped'),left=removeBranch(input,4);
  assert(validJoints(left));assert.equal(input.length-left.length,3);
  assert.equal(left[4].name,'Right shoulder');assert.equal(left[5].parent,4);
});
test('plain, contrasting sketches fit landmarks to the drawing and blank backgrounds fall back',()=>{
  const w=100,h=80,pixels=new Uint8ClampedArray(w*h*4).fill(255);
  assert.equal(fitDrawing('Biped',pixels,w,h),null);
  const dot=(x,y)=>pixels.fill(0,4*(x+w*y),4*(x+w*y)+3);
  for(let x=14;x<=52;x++)dot(x,32);
  for(let y=20;y<=70;y++)dot(33,y);
  const joints=fitDrawing('Biped',pixels,w,h);
  assert(validJoints(joints));
  assert(joints.every(j=>j.x>=.14&&j.x<=.53&&j.y>=.25&&j.y<.9));
  assert.equal(joints[0].x,.335);
  for(let x=0;x<w;x++)dot(x,0);
  assert.equal(fitDrawing('Biped',pixels,w,h),null);
});
