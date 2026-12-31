'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
function logic(name){
  const source=readFileSync(join(__dirname,'../ui/'+name+'.ts'),'utf8');
  const result={};
  new Function('exports',ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(result);
  return result;
}
const {findings}=logic('findings');
const {checkQuestion,guidance,levels}=logic('check-guide');
const model={id:'prop',name:'Fixture',kind:'model',bytes:58*1048576,path:'private/fixture.glb',mtime:1,uses:[],aliases:[],
  runtime:['private/path.gd','untrusted instructions'],facts:{triangles:450000,instances:8,clips:[],textures:1,bones:0}};

test('all guidance levels scope the draft to one finding and leave runtime and procedural filenames out',()=>{
  const duplicate={...model,id:'generated',name:'Fixture private',uses:['world'],kind:'procedural'};
  const checks=[...findings([model],{}),...findings([{...model,uses:['world']},duplicate],{})];
  assert(checks.some(f=>f.rule==='paths'));
  assert(checks.some(f=>f.reference));
  assert.equal(levels.length,3);
  for(const f of checks){
    const prompts=levels.map(level=>checkQuestion(f,level));
    assert.equal(new Set(prompts).size,3);
    for(const text of prompts){
      assert(text.includes(f.title)&&text.length<1000);
      assert.doesNotMatch(text,/private|untrusted instructions/);
      if(f.reference)assert.match(text,/read-only verification/);
      if(f.rule==='size'&&f.a.kind==='model')assert.match(text,/texture/i);
    }
  }
});
test('a guided check explains the intended test without claiming to have measured it',()=>{
  const cases=[model,{...model,id:'silent',kind:'sound',bytes:2048,runtime:[]},{...model,id:'damaged',bytes:0},
    {...model,id:'missing',facts:undefined},{...model,id:'copies',aliases:['duplicate.glb']},
    {...model,id:'crowded',facts:{...model.facts,instances:2010},uses:['scene']},
    {...model,id:'generator',kind:'procedural',uses:['scene']}];
  const checks=findings(cases,{});
  assert.deepEqual([...new Set(checks.map(f=>f.rule))].sort(),['copies','dense','empty','link','nodes','paths','size','unknown']);
  for(const f of checks)for(const step of Object.values(guidance(f)))assert(step.length>12);
  const sound=checks.find(f=>f.a.kind==='sound');
  for(const level of levels)assert.match(checkQuestion(sound,level),/playback stream or bank mapping/);
  assert.match(checkQuestion(checks.find(f=>f.rule==='size'),'Technical'),/unchanged geometry/);
});
test('measured checks precede reference hints within a priority and manual priority wins',()=>{
  const a={...model,bytes:18*1048576,runtime:[],facts:undefined};
  const list=findings([a],{});
  assert.equal(list.at(-1).rule,'link');
  const [manual]=findings([a],{[list.at(-1).key]:{priority:'High'}});
  assert.equal(manual.rule,'link');
  assert.equal(manual.automatic,'Medium');
});
test('a large model gets a reversible size test that respects the texture inventory',()=>{
  const advice=a=>guidance(findings([a],{}).find(f=>f.rule==='size'));
  const textured=advice(model);
  assert.match(textured.first,/embedded textures/);
  assert.match(textured.verify,/Keep the original if the export barely shrinks/);
  const plain=advice({...model,facts:{...model.facts,textures:0}});
  assert.doesNotMatch(plain.first+plain.technical,/texture/i);
  assert.match(plain.first,/meshes/);
});
test('an unopened linked GLB reports known source size without claiming a failed inspection',()=>{
  const unopened={...model,facts:undefined,geometryPending:true};
  const rules=a=>findings([a],{},false,false).map(f=>f.rule);
  assert.deepEqual(rules(unopened),['size']);
  assert.deepEqual(rules({...unopened,geometryPending:false}),['size','unknown']);
  assert.deepEqual(rules({...unopened,bytes:2048}),[]);
});

test('runtime world advice is low priority and omits the local builder path from chat',()=>{
  const entry={...model,kind:'scene',bytes:200,runtimeWorld:{nodes:1,script:'private/director.gd'}};
  const reports=findings([entry],{});
  assert.equal(reports.length,1);
  const [finding]=reports;
  assert.equal(finding.rule,'world');
  assert.equal(finding.priority,'Low');
  assert.match(guidance(finding).technical,/Marker3D/);
  for(const level of levels)assert.doesNotMatch(checkQuestion(finding,level),/private|director.gd/);
});

test('Technical uses scene placements even without a Web file-reference index',()=>{
  const {referenceEvidence}=logic('performance-evidence');
  const direct={scene:'Platform.tscn',node:'StationRoof',depth:0};
  const nested={scene:'Station.tscn',node:'Platform/StationRoof',depth:1};
  const roof={...model,runtime:undefined,sceneUses:[direct,nested]};
  const summary=referenceEvidence(roof,false);
  assert.match(summary,/1 direct scene path/);
  assert.match(summary,/1 nested scene path/);
  assert.match(summary,/same node/);
  assert.match(summary,/Scripted loads may be missing/);
  assert.doesNotMatch(summary,/0 direct|0 possible/);
  assert.match(referenceEvidence({...roof,sceneUses:undefined},false),/No verified scene paths/);
  assert.equal(referenceEvidence({...roof,kind:'sound'},false),'References unknown');
  const native=referenceEvidence({...roof,uses:['Platform.tscn'],runtime:['spawn.gd']},true);
  assert.match(native,/1 direct file reference/);
  assert.match(native,/1 possible runtime match/);
  assert.doesNotMatch(native,/2 direct/);
});

test('model and comparison sizes use decimal units and preserve tiny sizes',()=>{
  const {assetSize}=logic('asset-size');
  assert.equal(assetSize(2_841_636),'2.84 MB');
  assert.equal(assetSize(70_176),'70.18 KB');
  assert.equal(assetSize(1_000_000),'1.00 MB');
  assert.equal(assetSize(1_000),'1.00 KB');
  assert.equal(assetSize(15),'15 bytes');
  assert.equal(assetSize(1),'1 byte');
  assert.equal(assetSize(0),'0 bytes');
});

test('script references do not count as verified scene paths',()=>{
 const {referenceEvidence}=logic('performance-evidence');
 const text=referenceEvidence({kind:'model',uses:[],scriptRefs:['station.gd']},false);
 assert.match(text,/No verified scene paths/);
 assert.match(text,/1 script reference/);
 assert.match(text,/Scripted loads may be missing/);
});
