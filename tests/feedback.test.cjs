const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
function ui(name){
  const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../ui/'+name+'.ts'),'utf8'),
    {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const result={};
  new Function('exports','require',code.outputText)(result,name=>{
    assert.equal(name,'../api/wav');return require('../dist/api/wav');
  });
  return result;
}
const {feedback,packet,reviewKey,readReview,reason,matches,conflict}=ui('feedback');
const {waveFile}=ui('takes');
const {waveFormat}=require('../dist/api/wav');
const {modelReview}=require('../dist/api/review-metadata');

test('feedback stays per account, project, pass and use, with stale and draft notes excluded',()=>{
  assert.notEqual(reviewKey('a','b'),reviewKey('c','b'));
  assert.notEqual(reviewKey('a','b'),reviewKey('a','b2'));
  const asset={name:'Hit',id:'a',version:'one',path:'hit.wav',kind:'sound',referenceVersions:{'bank.gd':'one'}};
  const first={...feedback(asset,{}),state:'queued',note:'Protect the tail',use:'Door'};
  const other={...feedback(asset,{}),state:'queued',note:'Lower gain',use:'Footstep'};
  const review=readReview(JSON.stringify({pass:1,passes:[[first],[first,other,feedback(asset,{}),{...other,state:'removed'}]]}));
  const exportFor=a=>packet('project','Game',review,[a]);
  assert.deepEqual(exportFor(asset).items.map(x=>x.use),['Door','Footstep']);
  assert.equal(exportFor(asset).approved,false);
  assert.equal(exportFor({...asset,version:'two'}).items.length,0);
  assert.equal(exportFor({...asset,referenceVersions:{'bank.gd':'two'}}).items.length,0);
  assert.equal(exportFor({...asset,referenceVersions:{}}).items.length,0);
  assert.equal(conflict(first),'Source unavailable');
  assert.throws(()=>readReview('{"pass":0,"passes":[[{}]]}'));
});
test('review catalog uses named columns including quoted commas and embedded newlines',()=>{
  const labels=modelReview('Decision,Model,Notes,GLB\r\nopen,"Rig, left","one\ntwo",assets/prop.glb\nkeep,Rope,,rope.glb\n');
  const a={name:'Prop',kind:'model',path:'assets/prop.glb',aliases:[],uses:[],review:labels.get('assets/prop.glb')};
  assert.equal(reason(a),'Open model review');
  assert(matches(a,'rig, left')&&matches(a,'prop.glb'));
  assert.equal(reason({...a,review:labels.get('rope.glb')}),'');
});
test('WAV target reads original PCM rate and rejects truncated or unexpected chunks',()=>{
  const bytes=new Uint8Array(waveFile(new Float32Array(32000),32000));
  assert.deepEqual(waveFormat(bytes),{bits:16,rate:32000,channels:1,pcm:true});
  assert.equal(new DataView(bytes.buffer).getUint32(28,true),64000);
  assert.equal(waveFormat(bytes.slice(0,32)),undefined);
  bytes[12]=0;
  assert.equal(waveFormat(bytes),undefined);
});

test('restore is project scoped, rejects stale entries and never imports approvals',()=>{
  const {restorePass}=ui('feedback');
  const a={name:'Lamp',kind:'model',id:'asset',version:'first',path:'lamp.glb'};
  const row={...feedback(a,{}),state:'queued',note:'Lower the shade',approved:true};
  const raw=JSON.stringify(packet('p','Game',{pass:0,passes:[[row]]},[a]));
  const [restored]=restorePass(raw,'p',[a]);
  assert.equal(restored.note,row.note);
  assert.notEqual(restored.id,row.id);
  assert.equal(restored.approved,undefined);
  assert.throws(()=>restorePass(raw,'p2',[a]));
  assert.throws(()=>restorePass(raw,'p',[{...a,version:'second'}]));
  assert.throws(()=>restorePass(raw,'p',[]));
});

const {compareWaves}=ui('feedback-wave');
test('comparison uses source sample times and a shared vertical scale',()=>{
  const source=new Float32Array(640),copy=new Float32Array(640);
  source[320]=-.5;copy[160]=-.25;
  const {duration,lanes:[a,b]}=compareWaves(waveFile(source,8000),waveFile(copy,8000));
  assert.equal(duration,.08);
  assert.equal(a.peakMs,40);
  assert.equal(b.peakMs,20);
  assert.equal(a.peak,'-6.0 dBFS');
  assert.equal(b.peak,'-12.0 dBFS');
  assert.match(a.path,/M320 500V960/);
  assert.match(b.path,/M160 500V730/);
  assert.throws(()=>compareWaves(waveFile(source,8000),waveFile(copy,16000)));
  assert.throws(()=>compareWaves(waveFile(source),waveFile(copy.subarray(0,300))));
});
test('waveforms preserve stereo peaks and model silence without NaN',()=>{
  const stereo=waveFile(new Float32Array(1280),8000);
  const v=new DataView(stereo);v.setUint16(22,2,true);v.setUint32(28,32000,true);v.setUint16(32,4,true);
  const silent=stereo.slice(0);
  v.setInt16(44,16384,true);v.setInt16(46,-16384,true);
  const r=compareWaves(stereo,silent);
  assert.equal(r.duration,.08);
  assert.match(r.lanes[0].path,/M0 40V960/);
  assert.equal(r.lanes[1].rms,'Silent');
  assert.doesNotMatch(compareWaves(silent,silent).lanes[1].path,/NaN|Infinity/);
});

test('duplicate names keep the shortest unique folder and browser paths copy relative to project.godot',()=>{
  const {distinguishingFolders,relativeResource}=ui('resource-paths');
  const file=path=>({id:'file:'+path,path:'HarborShift/'+path,name:path.split('/').at(-1)});
  const assets=['districts/east/beacon.glb','districts/west/beacon.glb','shared/crate.glb',
    'night/east/beacon.glb','beacon.glb'].map(file);
  const labels=distinguishingFolders(assets);
  assert.deepEqual(assets.map(a=>labels.get(a.id)),['districts/east','west',undefined,'night/east','res://']);
  assert.equal(relativeResource(assets[0]),'districts/east/beacon.glb');
  assert.equal(relativeResource({id:'project:abc',name:'upload.glb',path:'upload.glb'}),'');
  assert.equal(relativeResource({id:'native',name:'a.glb',path:'res://level/a.glb'}),'level/a.glb');
});

test('lookup supports pasted resource paths, direct scenes and nested node paths independently of alias labels',()=>{
  const make=side=>({id:'file:districts/'+side+'/beacon.glb',path:'HarborShift/districts/'+side+'/beacon.glb',
    name:'beacon.glb',aliases:[],uses:[],sceneUses:side==='east'?
      [{scene:'scenes/Pier.tscn',node:'Beacon',depth:0},{scene:'scenes/Harbor.tscn',node:'Pier/Beacon',depth:1}]:[]});
  const east=make('east'),west=make('west');
  for(const q of ['res://districts/east/beacon.glb','pier','pier.tscn','pier/beacon','scenes/harbor.tscn']){
    assert.ok(matches(east,q),q);
    assert.ok(!matches(west,q),q);
  }
  assert.ok(matches(west,'beacon.glb'));
});
