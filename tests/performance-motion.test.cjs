const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const source=readFileSync(join(__dirname,'../ui/performance-motion.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
const motion={};
new Function('exports',js.outputText)(motion);
const {insertPose,rotationAt,rotationKeys,trackPoint}=motion;
const pose=(time,x,y)=>({time,pivot:{x:0.5,y:0.5},tip:{x,y}});

test('key poses remain ordered and a correction replaces just the marked time',()=>{
  const original=[pose(1,0.9,0.2),pose(2,0.8,0.7)];
  const earlier=insertPose(original,pose(0,0.7,0.5));
  const corrected=insertPose(earlier,pose(1.001,0.8,0.4));
  assert.deepEqual(corrected.map(k=>k.time),[0,1.001,2]);
  assert.equal(original[0].tip.y,0.2);
});

test('aspect ratio, neutral calibration, gain and interpolation are independent of frame rate',()=>{
  const poses=[pose(0,0.8,0.5),pose(1,0.7,0.1),pose(2,0.5,0.1)];
  const keys=rotationKeys({poses,gain:1},2);
  assert.equal(rotationAt(keys,-1),0);
  assert.ok(Math.abs(rotationAt(keys,0.5)-22.5)<1e-6);
  assert.equal(rotationAt(keys,3),90);
  assert.equal(rotationAt(rotationKeys({poses,gain:-0.5},2),2),-45);
  assert.equal(rotationAt([],0.1),0);
});

test('rotating through the angle seam takes the short arc',()=>{
  const keys=rotationKeys({poses:[pose(0,0.1,0.49),pose(1,0.1,0.51)],gain:1},1);
  assert.ok(keys[1].degrees>0 && keys[1].degrees<4);
});

test('local tracking follows synthetic texture and declines flat, occluded and edge patches',()=>{
  const frame=()=>({width:65,height:65,values:new Uint8Array(65*65)});
  const first=frame(), next=frame(), blank=frame();
  for(let i=0;i<81;i++){
    const x=28+i%9,y=28+Math.floor(i/9);
    first.values[y*65+x]=next.values[(y-4)*65+x+7]=(i*19)%256;
  }
  const center={x:0.5,y:0.5};
  assert.deepEqual(trackPoint(first,next,center),{x:0.5+7/64,y:0.5-4/64});
  assert.equal(trackPoint(first,blank,center),null);
  assert.equal(trackPoint(blank,next,center),null);
  assert.equal(trackPoint(first,next,{x:0,y:0}),null);
});
