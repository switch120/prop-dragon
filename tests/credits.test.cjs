const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const ts = require('typescript');
const { extractCredits } = require('../dist/api/credits');
const { scan } = require('../dist/api/scan');

// Compile the browser's evidence formatter without loading a browser or provider.
// Use the application DSP and WAV helpers. No fixture is executable.
function browserModule(file, imports = {}) {
  const js = ts.transpileModule(readFileSync(join(__dirname, '../ui', file), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', js.outputText)(exports, name => {
    assert.ok(Object.hasOwn(imports, name), 'unexpected module ' + name);
    return imports[name];
  });
  return exports;
}
const { evidence, projectSound, smallWave } = browserModule('audio-tools.ts', { './dsp': browserModule('dsp.ts'), '../api/wav':require('../dist/api/wav') });
test('miniature waveform represents peaks across channels, quiet bins and the last partial interval',()=>{
  const channels=[new Float32Array(97),new Float32Array(97)];
  const audio={length:97,numberOfChannels:2,getChannelData:i=>channels[i]};
  assert.deepEqual(smallWave(audio),new Array(48).fill(0));
  channels[0][0]=.5;
  channels[1][96]=-.25;
  const bars=smallWave(audio);
  assert.equal(bars.length,48);
  assert.deepEqual(bars,[1,...new Array(46).fill(0),.5]);
});

const digest = value => createHash('sha256').update(value).digest('hex');
const fit = 'tools/sound_review/freesound_fit.json';
const link = 'https://freesound.org/people/Station%20Lab/sounds/42/';
const fieldRecording = { name: 'Station bell', author: 'Station Lab', licence: 'CC0-1.0', url: link };

async function fixture(t, files) {
  const dir = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'gam-credits-')));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const root = join(dir, 'project');
  const put = async (path, contents) => {
    const filename = join(root, path);
    await fs.mkdir(dirname(filename), { recursive: true });
    await fs.writeFile(filename, typeof contents === 'string' ? contents : JSON.stringify(contents));
  };
  await put('project.godot', '[application]\nconfig/name="Clockwork Station"');
  for (const [path, contents] of Object.entries(files)) await put(path, contents);
  const load = async () => new Map((await scan(root)).assets.map(asset => [asset.path, asset]));
  return { root, put, load };
}

test('fitted edits map to their public clip, de-duplicate source IDs, and flag missing or deleted originals', async t => {
  const { load } = await fixture(t, {
    'public/audio/bell.wav': 'bell',
    'public/audio/missing.wav': 'missing',
    'public/audio/old.wav': 'old',
    'other/bell.wav': 'independent',
    [fit]: {
      sources: {
        42: fieldRecording,
        61: { title: 'Former bell', creator: 'Studio B', license: 'CC0', evidence: 'Original deleted' },
      },
      clips: {
        bell: { file: 'bell.wav', intent: 'Boarding\nalert', edits: [[42, 0.1], ['42', 0.3]], sha256: digest('bell') },
        missing: { file: 'missing.wav', edits: [[99]] },
        old: { file: 'old.wav', edits: [[42], [61]] },
        gone: { file: 'absent.wav', edits: [[42]] },
      },
    },
  });
  const assets = await load();
  assert.equal(assets.size, 4);
  assert.equal(assets.get('other/bell.wav').credit, undefined);
  const bell = assets.get('public/audio/bell.wav').credit;
  assert.equal(bell.manifest, fit);
  assert.equal(bell.description, 'Boarding alert');
  assert.equal(bell.warning, '');
  assert.deepEqual(bell.sources, [
    {id:'42', title:'Station bell', creator:'Station Lab', license:'CC0-1.0', evidence:'', url:link},
  ]);
  const missing = assets.get('public/audio/missing.wav').credit;
  assert.equal(missing.sources[0].id, '99');
  assert.match(missing.warning, /missing/i);
  const old = assets.get('public/audio/old.wav').credit;
  assert.deepEqual(old.sources.map(s => s.id), ['42','61']);
  assert.match(old.warning, /unavailable|deleted/i);
});

test('adjacent asset manifests map sounds and tracks locally and flag attribution conditions', async t => {
  const { load } = await fixture(t, {
    'assets/effects/door.ogg': 'door',
    'assets/effects/orphan.wav': 'orphan',
    'assets/effects/manifest.json': {
      sounds: [
        { file:'door.ogg', description:'Steel door', sources:[{id:1, title:'Hinge', creator:'Ada', license:'CC-BY-4.0'}] },
        { file:'orphan.wav', sources:[] },
      ],
    },
    'assets/score/door.ogg': 'different',
    'assets/score/manifest.json': {
      license:'CC0',
      tracks: { main: { file:'door.ogg', author:'Station Orchestra', pack:'Studio recordings' } },
    },
  });
  const assets = await load();
  const effect = assets.get('assets/effects/door.ogg').credit;
  assert.equal(effect.description, 'Steel door');
  assert.match(effect.warning, /attribution/i);
  assert.equal(effect.sources[0].creator, 'Ada');
  assert.match(assets.get('assets/effects/orphan.wav').credit.warning, /missing/i);
  const score = assets.get('assets/score/door.ogg').credit;
  assert.equal(score.manifest, 'assets/score/manifest.json');
  assert.equal(score.sources[0].license, 'CC0');
  assert.equal(score.sources[0].evidence, 'Studio recordings');
  assert.equal(score.sources[0].creator, 'Station Orchestra');
  assert.equal(score.warning, '');
});

test('fitted source records supersede older authoring manifests for the same file only', async t => {
  const previous = 'tools/sound_review/fit_manifest.json';
  const adjacent = 'public/audio/manifest.json';
  const {load,root} = await fixture(t, {
    'public/audio/bell.wav':'final',
    'public/audio/crowd.wav':'crowd',
    [adjacent]:{license:'CC0',sounds:[{file:'bell.wav'},{file:'crowd.wav'}]},
    [previous]:{sources:{42:fieldRecording},clips:[{file:'bell.wav',edits:[[42]],sha256:digest('prior')}]},
    [fit]:{sources:{42:fieldRecording},clips:[{file:'bell.wav',edits:[[42]],sha256:digest('final')}]},
  });
  const catalog = await load();
  const current = catalog.get('public/audio/bell.wav').credit;
  assert.equal(current.manifest,fit);
  assert.equal(current.expected,digest('final'));
  assert.equal(catalog.get('public/audio/crowd.wav').credit.manifest,adjacent);
  await fs.unlink(join(root,fit));
  assert.equal((await load()).get('public/audio/bell.wav').credit.manifest,previous);
});

test('matching, changed and removed evidence are distinct even for same-length file replacements', async t => {
  const path = 'assets/sound/whistle.mp3';
  const manifest = 'assets/sound/manifest.json';
  const record = bytes => ({sounds:[{ file:'whistle.mp3', sha256:digest(bytes), sources:[{id:42,...fieldRecording}] }]});
  const { root, load, put } = await fixture(t, { [path]:'take-1', [manifest]:record('take-1') });
  const current = async () => {
    const cue = (await load()).get(path);
    const audio = {digest:digest(await fs.readFile(join(root,path)))};
    return {cue, label:evidence(projectSound('project',cue),audio)};
  };
  const first = await current();
  assert.equal(first.cue.credit.expected,digest('take-1'));
  assert.match(first.label,/matches.*verify rights/i);
  await put(path,'take-2');
  const next = await current();
  assert.equal(next.cue.id,first.cue.id);
  assert.equal(next.cue.credit.expected,first.cue.credit.expected);
  assert.match(next.label,/changed.*stale/i);
  await put(manifest,record('take-2'));
  assert.match((await current()).label,/matches.*verify rights/i);
  await fs.unlink(join(root,manifest));
  const removed = await current();
  assert.equal(removed.cue.credit,undefined);
  assert.match(removed.label,/unknown/i);
});

test('manifest paths cannot attach evidence outside the intended folder, and links must identify their source', () => {
  const filenames = ['../alarm.wav', '..\\alarm.wav', '/outside.wav', 'audio/cue.mp3', 'res://assets/bell.wav', 'door.wav.json'];
  const malicious = filenames.map(file => ({file, sources:[{license:'CC0'}]}));
  assert.equal(extractCredits('assets/manifest.json',{sounds:malicious}).size,0);
  assert.equal(extractCredits(fit,{clips:malicious}).size,0);
  const urls = [link.replace('/42/','/99/'), link + '?redirect=other', 'https://elsewhere.invalid/', 'file:///tmp/audio', 'javascript:void(0)'];
  const [record] = extractCredits('assets/sounds/manifest.json', {
    tracks:[{file:'door.wav', sha256:'not-a-digest', sources:urls.map(url=>({id:42,url,license:'CC0'}))}],
  }).values();
  assert.equal(record.expected,'');
  assert.ok(record.sources.every(s => s.url === ''));
});

test('symlinks to files or parent folders and malformed or oversized manifests confer no evidence', async t => {
  const { root, load, put } = await fixture(t, {
    'assets/door.wav': 'door',
    'public/audio/door.wav': 'another door',
    '../outside/manifest.json': { license:'CC0', sounds:[{file:'door.wav'}] },
    '../outside/sound_review/freesound_fit.json': { sources:{42:fieldRecording}, clips:[{file:'door.wav',edits:[[42]]}] },
  });
  await fs.symlink('../outside',join(root,'tools'),'dir');
  const manifest = join(root,'assets/manifest.json');
  await fs.symlink('../../outside/manifest.json',manifest);
  const links = await load();
  assert.equal(links.size,2);
  assert.ok([...links.values()].every(asset => asset.credit === undefined));
  await fs.unlink(manifest);
  await put('assets/manifest.json','{"sounds":[');
  assert.equal((await load()).get('assets/door.wav').credit,undefined);
  const valid = JSON.stringify({license:'CC0', sounds:[{file:'door.wav'}]});
  await put('assets/manifest.json',valid.padEnd(2*1024*1024+1,' '));
  assert.equal((await load()).get('assets/door.wav').credit,undefined);
});

test('decode preserves the original file format before Web Audio transfers the audio buffer', async t=>{
  const old=global.OfflineAudioContext;
  t.after(()=>{global.OfflineAudioContext=old;});
  global.OfflineAudioContext=class {
    async decodeAudioData(input){
      structuredClone(input,{transfer:[input]});
      return {length:2400,numberOfChannels:1,duration:0.1,getChannelData:()=>new Float32Array(2400)};
    }
  };
  const {decode}=browserModule('audio-tools.ts',{'./dsp':browserModule('dsp.ts'),'../api/wav':require('../dist/api/wav')});
  const file=new File([browserModule('takes.ts').waveFile(new Float32Array(3200),32000)],'cue.wav');
  const result=await decode({file},new AbortController().signal);
  assert.equal(result.format.rate,32000);
});

test('only matched saved preset takes show recipe source information',()=>{
  const sound={savedId:'test',origin:'Prop Dragon preset',savedHash:'abc',
    provenance:{source:'Prop Dragon preset',preset:'Pickup',seed:1}};
  const audio={digest:'abc'};
  assert.match(evidence(sound,audio),/Pickup.*synthesized.*no sampled recordings/i);
  assert.match(evidence(sound,{digest:'def'}),/file changed/i);
  assert.match(evidence(sound),/verify rights/i);
  assert.match(evidence({...sound,origin:'Import'},audio),/verify rights/i);
  assert.match(evidence({...sound,provenance:undefined},audio),/verify rights/i);
});
