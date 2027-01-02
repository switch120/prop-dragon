const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const {readFileSync}=require('node:fs');
const exported={};
const source=readFileSync('ui/preview.ts','utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
new Function('exports','require',js.outputText)(exported,()=>({}));
const {ClipPlayer,fraction}=exported;
const cue={key:'clip',title:'Original'};
const samples={duration:4,length:400,sampleRate:100};
function engine(read=async()=>samples){
  global.requestAnimationFrame=()=>1;
  global.cancelAnimationFrame=()=>{};
  const starts=[],stops=[],reports=[];
  const ctx={resume:async()=>{},currentTime:12,createBufferSource:()=>({
    connect(){},disconnect(){},start(at,offset){starts.push(offset)},stop(){stops.push(true)}
  })};
  const player=new ClipPlayer(v=>reports.push(v),read,()=>ctx);
  return {player,starts,stops,reports};
}
test('waveform seek uses relative position, clamps to the last sample, and replaces earlier playback',async()=>{
  const {player,starts,stops,reports}=engine();
  for(const x of [0,80,110,200])await player.start(cue,fraction(x,50,120));
  assert.deepEqual(starts,[0,1,2,3.99]);
  assert.equal(stops.length,3);
  assert.equal(reports.at(-1).elapsed,3.99);
  player.stop(); assert.equal(reports.at(-1),null);
});
test('late decoding and switching projects cannot restart a superseded audition',async()=>{
  let release;
  const {player,starts,reports}=engine(async s=>s.key==='clip'?new Promise(done=>release=done):samples);
  const first=player.start(cue,0);
  await player.start({...cue,key:'other'},.75);
  release(samples); await first;
  assert.deepEqual(starts,[3]);
  const next=player.start(cue,.5);
  player.clear();release(samples);await next;
  assert.deepEqual(starts,[3]);assert.equal(reports.at(-1),null);
});
test('decode failures leave a dismissible error and no active audio',async()=>{
  const {player,starts,reports}=engine(async()=>{throw Error('Unavailable')});
  await player.start(cue,.2);
  assert.deepEqual(starts,[]);assert.equal(reports.at(-1).error,'Unavailable');
  player.stop();assert.equal(reports.at(-1),null);
});

test('a short preview finishes only on natural end, never on cancellation, failure or a stale callback',async()=>{
  global.requestAnimationFrame=()=>1;
  global.cancelAnimationFrame=()=>{};
  const nodes=[],finished=[];
  const create=()=>({sampleRate:24000,currentTime:0,resume:async()=>{},createBufferSource(){
    const node={connect(){},disconnect(){},start(){},stop(){}};
    nodes.push(node);return node;
  }});
  const player=new ClipPlayer(()=>{},async sound=>{
    if(sound.key==='bad')throw Error('Decode failed');
    return {length:7200,sampleRate:24000,duration:.3};
  },create);
  const report=n=>finished.push(n);
  await player.start(cue,0,report);
  const stale=nodes[0].onended;
  await player.start(cue,0,report);
  stale();player.stop();
  await player.start({...cue,key:'bad'},0,report);
  assert.deepEqual(finished,[]);
  await player.start(cue,0,report);
  nodes.at(-1).onended();
  assert.deepEqual(finished,[.3]);
});
