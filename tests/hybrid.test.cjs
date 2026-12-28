const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {GameIndex}=require('../dist/api/game-links');
const {clipEvents}=require('../dist/api/clip-events');
const {hybridPlan,motionContext,motionAdvice}=require('../dist/api/motion-advice');
const {readReport,reportSummary}=require('../dist/api/hybrid-review');
const mod={exports:{}};
new Function('module',buildSync({entryPoints:['ui/hybrid-data.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(mod);
const {schedule,writeMarkers,atCrossing,cueBank}=mod.exports;
const actor={id:'a',version:'v2',facts:{clips:['Step','Reach'],bones:8},gameLinks:{animation:[{name:'secret'}],rig:[],sounds:[{cue:'click',path:'private.wav',name:'trigger'}]}};
const sound={key:'s',title:'untitled',cue:{path:'private.wav',id:'sound',cueKeys:['step'],version:'1'}};
const point={name:'Heel',time:.2,index:0,clip:'Step',version:'v2'};
const item={kind:'sound',modelId:'a',id:'l',meta:{cueId:'sound',point,version:'1'}};
const timeline=(items,events=[])=>schedule(actor,[sound],items,['Step','Reach'],[1,2],[events,[]]);

test('external cue identity is exact, deduplicated, and never guessed for alternate recordings',()=>{
  const bank=new GameIndex();
  bank.cue('step','private.wav','fx.json');bank.cue('step','private.wav','fx.json');
  assert.deepEqual(bank.soundKeys().get('private.wav'),['step']);
  const resolve=cueBank(actor,[sound,{key:'other',cue:{path:'alt.wav',cueKeys:['step']}}]);
  assert.deepEqual(resolve('step'),{sound:undefined,ambiguous:true});
  assert.equal(resolve('click').sound,sound);
  assert.equal(resolve('private.wav').sound,undefined);
});
test('timing supports seconds and frame markers, rejects malformed metadata and preserves stop commands',()=>{
  const valid=[{name:'tap',frame:6},{name:'cancel',time:.8,stop:true},{name:'play',cue:'click',time:.05,rate:1.2}];
  assert.deepEqual(clipEvents({fps:30,events:[...valid,null,{name:'',time:0},{name:'late',time:9},{name:'bad',frame:-1},{name:'unknown',time:'1'}]},1),[
    {name:'play',time:.05,cue:'click',rate:1.2},{name:'tap',time:.2,cue:'tap'},{name:'cancel',time:.8,stop:true}]);
  assert.deepEqual(clipEvents({events:[valid[0]]},1),[]);
  assert.deepEqual(clipEvents({events:Array(1025).fill(valid[1])},1),[]);
  assert.deepEqual(atCrossing([{time:0},{time:.3},{time:.8},{time:1}],.8,.3),[{time:1},{time:0},{time:.3}]);
  assert.deepEqual(atCrossing([{time:.3}],.3,.4),[]);
});
test('Studio attachments override a missing marker, stale model, sound and clip links stay silent',()=>{
  const event={name:'Heel',time:.2,cue:'noMatch'};
  const t=timeline([item],[event]);
  assert.equal(t.rows[0].length,1);assert.equal(t.rows[0][0].sound,sound);
  assert.equal(t.rows[1].length,0);
  for(const edit of [{version:'old'},{index:1},{clip:'Something else'},{time:1.1}]){
    const m=timeline([{...item,meta:{...item.meta,point:{...point,...edit}}}]);
    assert.equal(m.issues.length,1);assert.deepEqual(m.rows,[[],[]]);
  }
  assert.equal(timeline([{...item,meta:{...item.meta,version:'0'}}]).issues.length,1);
  assert.equal(timeline([{...item,modelId:'b'}]).rows[0].length,0);
  assert.equal(timeline([item,{...item,id:'other'}]).rows[0][0].sound,undefined);
});
test('marker copy preserves extras and writes neither project paths nor sound data',()=>{
  const t=timeline([item]);
  const doc={animations:[{extras:{custom:true}},{name:'Reach'}]};
  assert.equal(writeMarkers(doc,t.rows),1);
  assert.equal(writeMarkers(doc,t.rows),0);
  assert.deepEqual(doc.animations[0].extras,{custom:true,events:[{name:'Heel',time:.2,cue:'Heel'}]});
  assert.deepEqual(doc.animations[1],{name:'Reach'});
  assert.throws(()=>writeMarkers({animations:[{extras:{events:'unsupported'}},{}]},t.rows));
});
test('Copper applies shared guidance to static, authored and game-driven models without disclosing names',()=>{
  assert.equal(hybridPlan({}).library,false);
  assert.equal(hybridPlan({},undefined,0,1).library,true);
  assert.match(motionAdvice({},1).reason,/1 candidate clip\./);
  assert.doesNotMatch(motionAdvice({},0).reason,/candidate/);
  assert.equal(hybridPlan({gameLinks:{animation:[{name:'Pose'}],rig:[],sounds:[]}}).library,true);
  assert.match(hybridPlan(actor).loading,/p95/);
  assert.doesNotMatch(JSON.stringify(motionContext(actor)),/private\.wav|secret|Step|Reach/);
});
test('limits imported observations to the measured roster and fixed vocabulary',()=>{
  const timing={median:7,p95:8,overBudget:0};
  const r={format:'copper-hybrid-1',revision:'a'.repeat(40),scope:'roster',samples:30,budget:16.6,
    models:[{source:'d'.repeat(64),candidate:'f'.repeat(64),clips:6}],current:timing,demand:timing,preload:timing,
    setupMS:7,extraMiB:5,contactsMM:1,reachMM:2,reviewReach:true,decision:'review-preload',notes:'private'};
  assert.doesNotMatch(reportSummary(readReport(r)),/private/);
  for(const patch of [{models:[...r.models,...r.models]},{revision:'bad'},{decision:'deploy'},{preload:{...timing,p95:1}},{current:{...timing,overBudget:31}},{extraMiB:-1}]){
    assert.throws(()=>readReport({...r,...patch}));
  }
});
test('reports reject external, ambiguous, and malformed sound routes',()=>{
  const time={median:1,p95:2,overBudget:0};
  const route={path:'effects/click.wav',cue:'click',rate:1};
  const record={format:'copper-hybrid-1',scope:'roster',samples:4,budget:16,revision:'f'.repeat(40),
    current:time,demand:time,preload:time,decision:'retain',setupMS:0,extraMiB:0,contactsMM:0,reachMM:0,reviewReach:false};
  const load=(routes,events)=>readReport({...record,models:[{routes,events,source:'a'.repeat(64),candidate:'b'.repeat(64),clips:1}]});
  const trace={clip:0,time:.5,cue:'tap',observations:2,voices:[route]};
  assert.ok(load([], [trace]));
  for(const change of [{clip:1},{time:-1},{stop:true},{observations:0},{voiceGroup:'unknown'},{voices:[]},{voices:[{...route,path:'../x.wav'}]}])
    assert.throws(()=>load([], [{...trace,...change}]));
  assert.throws(()=>load([], [trace,trace]));
  assert.ok(load([route]));
  for(const path of ['../a.wav','/a.wav','local/../a.wav','data:x.wav','https://remote.test/a.wav','bad.txt','effects\\a.wav']){
    assert.throws(()=>load([{...route,path}]));
  }
  assert.throws(()=>load([route,route]));
  assert.throws(()=>load([{...route,rate:Infinity}]));
  const rows=routes=>schedule(actor,[sound],[],['Step'],[1],[[{name:'tap',cue:'step',time:.5}]],routes).rows[0];
  assert.equal(rows(undefined)[0].sound,sound);
  assert.equal(rows([])[0].sound,undefined);
  assert.equal(rows([{...route,cue:'step'}])[0].sound,undefined);
  const event=rows([{cue:'tap',path:'unused.wav',rate:1},{cue:'step',path:'private.wav',rate:1.5}])[0];
  assert.equal(event.sound,sound);assert.equal(event.rate,1.5);
});

test('traces distinguish repeated actions, preserve layers together and stop marker voices only',()=>{
  const layer={key:'s2',cue:{path:'other.wav'}};
  const events=[.2,.4,.6].map(time=>({name:'Heel',cue:'step',time}));
  const trace={clip:0,cue:'step',observations:2,time:.2,voices:[{path:'other.wav',rate:.9},{path:'private.wav',rate:1.2}]};
  const resolve=(sounds,links=[])=>schedule(actor,sounds,links,['Step'],[1],[events],[],[
    {...trace,voiceGroup:'effect'},{...trace,time:.4,voices:[],stop:true,voiceGroup:'marker'},{...trace,clip:1,time:.6}
  ]).rows[0];
  const [a,b,c]=resolve([sound,layer]);
  assert.equal(a.sound,layer);assert.equal(a.layers[0].sound,sound);assert.equal(a.layers[0].rate,1.2);
  assert.equal(b.stop,true);assert.equal(c.sound,undefined);
  assert.equal(resolve([layer])[0].sound,undefined);
  assert.equal(resolve([layer,sound],[item])[0].layers,undefined);
  const module={exports:{}},players=[];
  class Audio{
    constructor(){players.push(this)}
    play(){return Promise.resolve()}
    pause(){this.paused=true}
    removeAttribute(){} load(){}
  }
  new Function('module','Audio',buildSync({entryPoints:['ui/cue-player.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(module,Audio);
  const player=new module.exports.CuePlayer();
  sound.url='blob:test';layer.url='blob:other';
  player.playEvent({...events[0],sound},assert.fail);
  player.playEvent(a,assert.fail);
  player.playEvent(b,assert.fail);
  assert.deepEqual(players.map(p=>!!p.paused),[true,false,false]);
  player.dispose();assert.ok(players.every(p=>p.paused));
  delete sound.url;
});

test('library matching verifies both files again after indexing and honors cancellation',async()=>{
  const mod={exports:{}};
  new Function('module',buildSync({entryPoints:['ui/hybrid-library.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(mod);
  const {identity,indexCandidates,verifyPair}=mod.exports,controller=new AbortController();
  const original=new File(['a'.repeat(48)],'same.glb'),candidate=new File(['b'.repeat(48)],'same.glb');
  const a=await original.arrayBuffer(),b=await candidate.arrayBuffer();
  const model={source:await identity(a),candidate:await identity(b)},report={models:[model]};
  const found=await indexCandidates([candidate,original],report,controller.signal);
  assert.equal(found.size,1);
  assert.equal(found.get(model.candidate),candidate);
  await verifyPair({model,report},a,b);
  await assert.rejects(verifyPair({model,report},b,b),/changed/);
  await assert.rejects(verifyPair({model,report},a,a),/changed/);
  controller.abort();
  await assert.rejects(indexCandidates([candidate],report,controller.signal),{name:'AbortError'});
});

test('invalid or stop events cannot suppress playable marker exports',()=>{
  for(const marker of [{time:'0.2'},{time:.2,cue:3},{time:.2,stop:true},{frame:'2'}]){
    const original={name:'Heel',...marker};
    const extras={fps:10,events:[original]};
    const doc={animations:[{extras},{}]};
    const {rows}=timeline([item]);
    assert.equal(writeMarkers(doc,rows,[1,2]),1);
    assert.equal(writeMarkers(doc,rows,[1,2]),0);
    assert.deepEqual(extras.events[0],original);
    assert.deepEqual(clipEvents(extras,1).filter(e=>!e.stop),[{name:'Heel',time:.2,cue:'Heel'}]);
  }
  const frames={fps:10,events:[{name:'Heel',frame:2}]};
  assert.equal(writeMarkers({animations:[{extras:frames},{}]},timeline([item]).rows,[1,2]),0);
});

test('Copper keeps every release target before long model or roster evidence',()=>{
  const {modelSummary}=mod.exports;
  const targets='Release targets · Web, Steam, Desktop, Windows, macOS, Linux, iPad, iPhone, iOS, Android, Apple TV, Console';
  const context=modelSummary(targets,['Model evidence '+'x'.repeat(940),'advice'],'Game');
  assert.equal(context.length,950);
  assert(context.startsWith(targets+' Model evidence'));
  assert.equal(modelSummary('',[undefined,'note'],''),'note');
});

test('Desktop candidate questions use the mounted browser composer and project questions keep the thread',()=>{
  const {composerFor}=mod.exports;
  assert.equal(composerFor(false,true,false),'browser');
  assert.equal(composerFor(false,true,true),'thread');
  assert.equal(composerFor(false,false,false),'guide');
  assert.equal(composerFor(false,false,true),'thread');
  assert.equal(composerFor(true,false,true),'browser');
  assert.equal(composerFor(true,true,false),'browser');
});

test('native project task targets exclude preview candidates even after returning to the original',()=>{
  const {projectTaskTargets}=mod.exports;
  const original={id:'a',kind:'model'},candidate={id:'trial:abc',kind:'model'};
  const library=[original,candidate];
  assert.deepEqual(projectTaskTargets(library,candidate.id),{models:[original],last:undefined});
  assert.deepEqual(projectTaskTargets(library,original.id),{models:[original],last:original});
  assert.deepEqual(projectTaskTargets(library,'non-model'),{models:[original],last:undefined});
  assert.equal(library.length,2);
});
