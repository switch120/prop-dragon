const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const load=name=>{
  const source=fs.readFileSync(path.join(__dirname,'../ui',name+'.ts'),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const exports={};
  new Function('exports','require',js.outputText)(exports,load);
  return exports;
};
const {planData}=load('contribution');
const {motionTrack,motions,skeleton}=load('motion-library');

test('the contribution includes rotation keys without video, markers, notes or names of source files',()=>{
  const move=motions[0],track=motionTrack(move);
  const result=planData({kind:'animation',notes:'private',blob:{},filename:'private.mp4',
    meta:{tracks:[track],duration:move.seconds,aspect:1,cues:[{text:'private'}]}});
  assert.equal(result.tracks[0].keys.length,move.angles.length);
  assert.deepEqual(Object.keys(result.tracks[0].keys[0]),['time','degrees']);
  assert.doesNotMatch(JSON.stringify(result),/private|blob|pivot|\.mp4|poses|tip/);
  assert.throws(()=>planData({kind:'animation',meta:{duration:2},blob:{}}),/Fit the take/);
});
test('a rig contribution contains just the public structure and normalized joint positions',()=>{
  const joints=skeleton('Biped');
  const result=planData({kind:'rig',blob:{},filename:'private.jpg',notes:'private',
    meta:{joints:joints.map(j=>({...j,source:'private'})),source:'private'}});
  assert.deepEqual(result,{format:'rig-reference/1',joints});
  assert.throws(()=>planData({kind:'rig',meta:{joints:[]}}),/joint plan/);
});
