const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const ts = require('typescript');

// Exercise exactly the dependency-free module shipped to the browser.
const source = readFileSync(join(__dirname, '../ui/dsp.ts'), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS}
});
const dsp = {};
new Function('exports', js.outputText)(dsp);
const {analyze, similarity, fit} = dsp;
const rate = 24000;
const tone = (hz, seconds = 1, amplitude = 0.5, sampleRate = rate) =>
  Float32Array.from({length:Math.round(sampleRate * seconds)}, (_,i) =>
    amplitude * Math.sin(2 * Math.PI * hz * i / sampleRate));

function near(found, expected, tolerance) {
  assert.ok(Math.abs(found - expected) <= tolerance, found + ' vs ' + expected);
}

function risingFrequency(pcm) {
  const inset = Math.round(rate * 0.02);
  let count = 0;
  for (let i = inset; i < pcm.length - inset; i++) {
    if (pcm[i - 1] <= 0 && pcm[i] > 0) count++;
  }
  return count * rate / (pcm.length - 2 * inset);
}

test('analysis gives seconds, dBFS, onset and sample-rate-independent brightness', () => {
  const x = tone(1000);
  const copy = x.slice();
  const a = analyze(x, rate);
  assert.equal(a.duration, 1);
  near(a.peakDb, -6.0206, 0.001);
  near(a.rmsDb, -9.0309, 0.001);
  near(a.brightness, 1000/12000, 0.001);
  assert.ok(a.brightness < analyze(tone(6000),rate).brightness);
  const hi = analyze(tone(1000,1,0.5,48000),48000);
  near(a.brightness, hi.brightness, 0.001);
  near(a.attack, 0, 0.005);
  assert.deepEqual(x, copy);
  x.fill(0, 0, rate * 0.2);
  near(analyze(x,rate).attack, 0.2, 0.005);
});

test('ranking matches timbre and onset ahead of level, and is symmetric and bounded', () => {
  const reference = analyze(tone(420),rate);
  const quiet = analyze(tone(420,1,0.075),rate);
  const nearby = analyze(tone(455,0.95),rate);
  const high = analyze(tone(5200),rate);
  const late = analyze(tone(420).fill(0,0,rate / 2),rate);
  const silence = analyze(new Float32Array(250),rate);
  assert.equal(similarity(reference,reference),1);
  assert.equal(similarity(reference,silence),0);
  assert.ok(similarity(reference,nearby) > similarity(reference,high));
  assert.ok(similarity(reference,quiet) > similarity(reference,late));
  for (const a of [quiet,nearby,high,late,silence]) {
    const score = similarity(reference,a);
    assert.ok(score >= 0 && score <= 1);
    near(score, similarity(a,reference), 1e-10);
  }
});

test('fit adjusts duration, gain and pitch independently and preserves the source', () => {
  const original = tone(440,1);
  const copy = original.slice();
  for (const [pitch, duration] of [[0,0.7], [0,1.25], [12,1.125], [-12,0.73], [5,1], [12,0.5]]) {
    const pcm = fit(original,rate,{duration, rmsDb:-18, pitch});
    assert.equal(pcm.length, Math.round(rate * duration));
    assert.equal(Math.abs(pcm[0]),0);
    assert.equal(Math.abs(pcm.at(-1)),0);
    near(analyze(pcm,rate).rmsDb, -18, 0.1);
    near(risingFrequency(pcm), 440 * 2 ** (pitch / 12), 4);
  }
  assert.deepEqual(original, copy);
});

test('peak control takes priority over impossible targets and suppresses edge clicks', () => {
  const source = new Float32Array(2400).fill(0.02);
  source[1200] = 1;
  const pcm = fit(source,rate,{duration:0.1, rmsDb:-1, pitch:0});
  assert.ok(pcm.every(v => Number.isFinite(v) && Math.abs(v) <= 0.98));
  assert.ok(pcm[1200] > 0.9 && pcm[4] < pcm[120] && pcm.at(-5) < pcm.at(-120));
  assert.equal(source[1200],1);
});

test('silence, empty, short, and malformed inputs stay finite and safe', () => {
  const options = {duration:0.08, rmsDb:-20, pitch:5};
  for (const pcm of [new Float32Array(), new Float32Array(512)]) {
    const a = analyze(pcm,rate);
    assert.equal(a.rmsDb,-120);
    assert.equal(a.peakDb,-120);
    assert.equal(similarity(a,a),1);
    assert.ok(fit(pcm,rate,options).every(v => v === 0));
  }
  for (const pcm of [Float32Array.of(1), Float32Array.of(0.5,NaN,Infinity,-Infinity,0.2)]) {
    const a = analyze(pcm,rate);
    assert.ok(Object.values(a).flat().every(Number.isFinite));
    const output = fit(pcm,rate,options);
    assert.equal(output.length, Math.round(rate * options.duration));
    assert.ok(output.every(v => Number.isFinite(v) && Math.abs(v) <= 0.98));
  }
  const x = tone(440,0.1);
  for (const invalidRate of [0, Number.MIN_VALUE, NaN, Infinity]) {
    assert.ok(Object.values(analyze(x,invalidRate)).flat().every(Number.isFinite));
  }
  assert.equal(fit(x,0,options).length, 0);
  assert.equal(fit(x,rate,{...options,duration:Infinity}).length, 0);
  assert.equal(fit(x,rate,{...options,duration:-1}).length, 0);
});
