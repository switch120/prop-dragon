const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const ts = require('typescript');

const compiled = ts.transpileModule(readFileSync(join(__dirname, '../ui/takes.ts'), 'utf8'), {
  compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS},
});
const tools = {};
new Function('exports', compiled.outputText)(tools);
const {takeRate, untouched, editTake, envelope, findSteps, synthesize, presets, waveFile} = tools;
const peak = pcm => pcm.reduce((highest,x)=>Math.max(highest,Math.abs(x)),0);

test('trim is sample accurate and non-destructive, with fades and a capped normalization gain', () => {
  const raw = Float32Array.from({length:takeRate},(_,i)=>0.16*Math.cos(i*0.035));
  const copy = raw.slice();
  const take = editTake(raw,{...untouched(raw),start:6000,end:18000,normalize:true});
  assert.equal(take.length,12000);
  assert.equal(Math.abs(take[0]),0);
  assert.equal(Math.abs(take.at(-1)),0);
  assert.ok(Math.abs(peak(take) - 10**(-3/20)) < 1e-6);
  assert.equal(editTake(raw,{...untouched(raw),start:20,end:10}).length,0);
  assert.deepEqual(raw,copy);
  const tiny = new Float32Array(1000).fill(0.001);
  assert.ok(peak(editTake(tiny,{...untouched(tiny),normalize:true})) < 0.016);
});

test('high-pass cleanup removes a constant offset and silence stays silent', () => {
  const dc = new Float32Array(takeRate).fill(0.2);
  const clean = editTake(dc,{...untouched(dc),clean:true});
  assert.ok(peak(clean.slice(2000)) < 1e-6);
  const silence = new Float32Array(1024);
  assert.deepEqual(editTake(silence,{...untouched(silence),clean:true,normalize:true}),silence);
  assert.deepEqual(envelope(silence),new Array(48).fill(0));
  silence[1023]=-0.8;
  assert.equal(envelope(silence)[47],1);
});

test('each pitch variation changes speed and length by the same ratio', () => {
  const raw = Float32Array.from({length:takeRate},(_,i)=>0.5*Math.sin(2*Math.PI*440*i/takeRate));
  for(const pitch of [-2,2]){
    const edited = editTake(raw,{...untouched(raw),pitch});
    const ratio = 2**(pitch/12);
    assert.equal(edited.length,Math.round(raw.length/ratio));
    const cycles = edited.reduce((n,x,i)=>n+(i>0&&x>0&&edited[i-1]<=0?1:0),0);
    assert.ok(Math.abs(cycles*takeRate/edited.length-440*ratio)<2);
  }
});

test('slices separate impacts, merge heel and toe, and preserve non-overlapping edges', () => {
  const raw = new Float32Array(takeRate).fill(0.001);
  for(const start of [0,0.08,0.37,0.47,0.96])raw.fill(0.48,start*takeRate,(start+0.04)*takeRate);
  const slices = findSteps(raw);
  assert.equal(slices.length,3);
  assert.equal(slices[0].start,0);
  assert.ok(slices[0].end>0.12*takeRate);
  assert.equal(slices[2].end,raw.length);
  assert.ok(slices.every(({start,end},i)=>end>start&&(!i||slices[i-1].end<=start)));
  assert.deepEqual(findSteps(new Float32Array(takeRate).fill(0.02)),[]);
  assert.deepEqual(findSteps(new Float32Array()),[]);
  assert.deepEqual(findSteps(new Float32Array(takeRate)),[]);
});

test('all synthesis recipes are audible, reproducible and distinct', () => {
  const clips = presets.map(preset=>{
    const audio=synthesize(preset,37,0,0.45);
    assert.equal(audio.length,21600);
    assert.ok(peak(audio)>0.05&&peak(audio)<1);
    assert.deepEqual(audio,synthesize(preset,37,0,0.45));
    return JSON.stringify(envelope(audio));
  });
  assert.equal(new Set(clips).size,presets.length);
  assert.notDeepEqual(synthesize('Wood step',3,0,0.45),synthesize('Wood step',4,0,0.45));
});

test('WAV export has a correct PCM header, little-endian samples and finite bounds', () => {
  const raw=Float32Array.of(-1.5,-0.5,0,0.5,1.1,NaN,Infinity);
  const bytes=Buffer.from(waveFile(raw));
  assert.equal(bytes.length,44+2*raw.length);
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.readUInt32LE(4),bytes.length-8);
  assert.equal(bytes.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(bytes.readUInt16LE(20),1);
  assert.equal(bytes.readUInt16LE(22),1);
  assert.equal(bytes.readUInt32LE(24),48000);
  assert.equal(bytes.readUInt32LE(28),96000);
  assert.equal(bytes.readUInt16LE(32),2);
  assert.equal(bytes.readUInt16LE(34),16);
  assert.equal(bytes.toString('ascii',36,40),'data');
  assert.equal(bytes.readUInt32LE(40),raw.length*2);
  assert.deepEqual(Array.from(raw,(_,i)=>bytes.readInt16LE(44+i*2)),[-32768,-16384,0,16384,32767,0,0]);
});

test('displayed take lengths match exported frames after trim, pitch and reset',()=>{
  const pcm=new Float32Array(takeRate/2);
  for(const pitch of [-2,0,2]){
    for(const end of [pcm.length,19299]){
      const edit={...untouched(pcm),start:191,pitch,end};
      const frames=editTake(pcm,edit).length;
      assert.equal(tools.takeFrames(pcm.length,edit),frames);
      assert.equal(tools.takeFrames(pcm.length,edit,44100),Math.round(frames*44100/takeRate));
    }
  }
  assert.equal(tools.takeFrames(pcm.length,untouched(pcm)),24000);
});
