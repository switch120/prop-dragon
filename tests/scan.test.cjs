const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readdir, rm, stat, symlink, truncate, unlink, writeFile } = require('node:fs/promises');
const { join, dirname } = require('node:path');
const { tmpdir } = require('node:os');
const { scan } = require('../dist/api/scan.js');
const fs = require('node:fs/promises');

async function fixture(t, files) {
  const sandbox = await fs.realpath(await mkdtemp(join(tmpdir(), 'gam-scan-')));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const root = join(sandbox, 'project');
  const put = async (name, data) => {
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  };
  await put('project.godot', [
    'config_version=5', '[application]', 'config/name="Night Ferry"',
    'config/version="0.1.2"', 'config/features=PackedStringArray("4.7", "GL Compatibility")',
    'run/main_scene="res://start.tscn"', '[rendering]',
    'renderer/rendering_method="forward_plus"', 'renderer/rendering_method.mobile="mobile"',
  ].join('\n'));
  for (const [path, content] of Object.entries(files)) await put(path, content);
  return { root, put };
}

test('reads project metadata and distinct source paths without running or editing the game', async t => {
  const { root } = await fixture(t, {
    'start.tscn': '[ext_resource type="Script" path="res://dock/build_hull.gd"]\n; path="res://fx/horn.wav"',
    'dock/build_hull.gd': 'var s = SurfaceTool.new()\nvar horn = preload("../fx/horn.wav")',
    'dock/launch.gd': 'var a = load("res://dock/build_hull.gd")\nvar b = preload("res://dock/build_hull.gd")',
    'dock/lift.gd': "const H = preload('res://dock/build_hull.gd')",
    'properties.tres': '[ext_resource type="AudioStream" path="res://fx/music.OGG"]',
    'ignored.gd': '# SurfaceTool.new() preload("res://fx/horn.wav")\nvar s = "BoxMesh.new()"',
    'tests/review.gd': 'preload("res://dock/build_hull.gd")',
    'fx/horn.wav': 'audio', 'fx/music.OGG': 'other', 'fx/stereo.mp3': 'audio',
  });
  const before = await readdir(root, { recursive: true });
  const { name, renderer, version, assets } = await scan(root);
  assert.deepEqual({ name, renderer, version }, { name: 'Night Ferry', renderer: 'forward_plus', version: '4.7' });
  assert.equal(assets.length, 5);
  const builder = assets.find(x => x.kind === 'procedural');
  assert.equal(builder.name, 'Build Hull');
  assert.match(builder.id, /^[0-9a-f]{24}$/);
  assert.deepEqual(builder.uses, ['dock/launch.gd', 'dock/lift.gd', 'start.tscn']);
  assert.deepEqual(assets.find(x => x.kind === 'scene').uses, ['project.godot']);
  assert.equal(assets.filter(x => x.kind === 'sound').length, 3);
  assert.deepEqual(assets.find(x => x.name === 'Horn').uses, ['dock/build_hull.gd']);
  assert.deepEqual(assets.find(x => x.name === 'Music').uses, ['properties.tres']);
  const info = await stat(join(root, builder.path));
  assert.equal(builder.mtime, info.mtimeMs);
  assert.equal(builder.bytes, info.size);
  assert.deepEqual(await readdir(root, { recursive: true }), before);
});

test('groups only identical GLBs, unions uses, and refreshes same-size edits and removals', async t => {
  const { root, put } = await fixture(t, {
    'art_studies/.gdignore': '',
    'art_studies/old-rig.glb': 'boat',
    'assets/boat.glb': 'boat',
    'assets/raft.glb': 'raft',
    'hero.gd': 'load("res://assets/boat.glb")',
    'trailer.gd': 'var path = "res://art_studies/old-rig.glb"',
  });
  const initial = await scan(root);
  assert.deepEqual(await scan(root), initial);
  assert.equal(initial.assets.length, 2);
  const boat = initial.assets.find(x => x.path === 'assets/boat.glb');
  assert.equal(boat.kind, 'model');
  assert.deepEqual(boat.aliases, ['art_studies/old-rig.glb']);
  assert.deepEqual(boat.uses, ['hero.gd', 'trailer.gd']);
  await put('assets/boat.glb', 'ship');
  await put('hero.gd', 'var active = false');
  const changed = await scan(root);
  assert.equal(changed.assets.length, 3);
  const current = changed.assets.find(x => x.id === boat.id);
  assert.deepEqual(current.aliases, []);
  assert.deepEqual(current.uses, []);
  await unlink(join(root, 'assets/boat.glb'));
  assert.equal((await scan(root)).assets.some(x => x.id === boat.id), false);
});

test('ignores symlinks, nested projects, private files, caches and oversize inputs', async t => {
  const { root, put } = await fixture(t, {
    'assets/ship.glb': 'model', 'build/old.glb': 'ignore', 'previews/old.wav': 'ignore',
    'catalog_swaps/history.glb': 'ignore', '.git/test.glb': 'ignore', '.godot/test.ogg': 'ignore',
    'tools/extra.glb': 'ignore', 'secrets/path.glb': 'ignore', 'api-key.gd': 'var a = SphereMesh.new()',
    'nested/project.godot': '[application]', 'nested/archive.glb': 'ignore',
    'bad.glb': 'oversize', 'bad.gd': 'oversize', 'empty.glb': '',
    'nonasset.txt': 'ignore', 'res.gd': 'preload("res://../outside/secret.glb")',
  });
  await put('../outside/secret.glb', 'do not read');
  await symlink('../outside', join(root, 'external'), 'dir');
  await symlink('../outside/secret.glb', join(root, 'linked.glb'));
  await truncate(join(root, 'bad.glb'), 300 * 1024 * 1024);
  await truncate(join(root, 'bad.gd'), 3 * 1024 * 1024);
  const { assets } = await scan(root);
  assert.deepEqual(assets.map(x => x.path), ['assets/ship.glb']);
  assert.deepEqual(assets[0].uses, []);
  await unlink(join(root, 'project.godot'));
  await assert.rejects(scan(root));
  await symlink('../outside/secret.glb', join(root, 'project.godot'));
  await assert.rejects(scan(root));
});

test('isolates equal paths across independent mounts, including cached rescans', async t => {
  const first = await fixture(t, { 'sound.ogg': 'one', 'a.gd': 'preload("res://sound.ogg")' });
  const second = await fixture(t, { 'sound.ogg': 'two', 'a.gd': 'var box = BoxMesh.new()' });
  await second.put('project.godot', '[application]\nconfig/name="Two"\nconfig/features=PackedStringArray("4.6", "Mobile")');
  for (let i = 0; i < 2; i++) {
    const [a, b] = await Promise.all([scan(first.root), scan(second.root)]);
    assert.deepEqual(a.assets[0].uses, ['a.gd']);
    assert.equal(b.renderer, 'mobile');
    assert.equal(b.version, '4.6');
    assert.equal(b.assets.find(item => item.path === 'a.gd').kind, 'procedural');
    assert.deepEqual(b.assets.find(item => item.path === 'sound.ogg').uses, []);
  }
});

test('a same-size replacement preserving mtime changes the opaque version only', async t => {
  const { root, put } = await fixture(t, { 'sfx.wav': 'bird' });
  const fixed = new Date('2025-01-01T04:00:00Z');
  await fs.utimes(join(root,'sfx.wav'), fixed, fixed);
  const [before] = (await scan(root)).assets;
  await put('new.tmp', 'frog');
  await fs.utimes(join(root,'new.tmp'), fixed, fixed);
  await fs.rename(join(root,'new.tmp'), join(root,'sfx.wav'));
  const [after] = (await scan(root)).assets;
  assert.equal(before.mtime, after.mtime);
  assert.match(after.version, /^[a-f0-9]{24}$/);
  assert.notEqual(before.version, after.version);
  assert.deepEqual({ ...after, version:before.version }, before);
});

test('an interrupted mount cannot appear as a successful empty scan', async t => {
  const { root } = await fixture(t, { 'cabin.glb':'cabin' });
  const original=fs.readdir;
  t.mock.method(fs,'readdir',async(path,...args)=>{
    if (path!==root) return original(path,...args);
    await unlink(join(root,'project.godot'));
    throw Object.assign(Error('Unmounted'),{code:'ENOENT'});
  });
  await assert.rejects(scan(root),{code:'ENOENT'});
});

test('directory permission loss fails the scan instead of returning a partial catalog', async t => {
  const { root } = await fixture(t, { 'assets/cabin.glb': 'cabin', 'menu.ogg': 'music' });
  const original = fs.readdir;
  let denied;
  let code;
  t.mock.method(fs, 'readdir', async (path, ...args) => {
    if (path === denied) throw Object.assign(new Error('Permission denied'), {code});
    return original(path, ...args);
  });
  const first = await scan(root);
  assert.equal(first.assets.length, 2);
  denied = join(root,'assets');
  code = 'EACCES';
  await assert.rejects(scan(root), {code});
  denied = root;
  code = 'EPERM';
  await assert.rejects(scan(root), {code});
  denied = undefined;
  assert.deepEqual(await scan(root), first);
});

test('dynamic nicknames remain hints while cue sheets provide separate direct references',async t=>{
  const {root,put}=await fixture(t,{
    'game.gd':'var cue = "footfall"\n# "untouched"',
    'audio/fit-footfall.wav':'audio','audio/untouched.wav':'audio',
    'audio/music.mp3':'test','audio/dash.ogg':'test',
    'audio/cues.json':JSON.stringify({cues:[{file:'music.mp3'}]}),
    'audio/combat_cues.json':JSON.stringify({cues:[{files:['dash.ogg','../audio/untouched.wav']}]}),
  });
  const assets=(await scan(root)).assets;
  const item=name=>assets.find(a=>a.path==='audio/'+name);
  assert.deepEqual(item('fit-footfall.wav').runtime,['game.gd']);
  assert.deepEqual(item('fit-footfall.wav').uses,[]);
  assert.deepEqual(item('untouched.wav').runtime,[]);
  assert.deepEqual(item('untouched.wav').uses,[]);
  assert.deepEqual(item('dash.ogg').uses,['audio/combat_cues.json']);
  assert.deepEqual(item('music.mp3').uses,['audio/cues.json']);
  await put('audio/cues.json','{}');
  assert.deepEqual((await scan(root)).assets.find(a=>a.name==='Music').uses,[]);
});

test('GLB header discovery leaves duplicate grouping intact and counts instanced geometry',async t=>{
  const d=Buffer.from(JSON.stringify({nodes:[{mesh:0},{mesh:0}],meshes:[{primitives:[{indices:0}]}],
    accessors:[{count:99}],animations:[{name:'Walk'}],skins:[{joints:[0,1]}],images:[{}]}));
  const b=Buffer.alloc(20+d.length);b.write('glTF');b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);
  b.writeUInt32LE(d.length,12);b.write('JSON',16);d.copy(b,20);
  const {root,put}=await fixture(t,{'assets/forest_map.glb':b});
  assert.equal((await scan(root)).assets[0].facts.triangles,66);
  await put('other.glb',b);
  const [a]=(await scan(root)).assets;
  assert.deepEqual(a.facts,{triangles:66,instances:2,textures:1,bones:2,clips:['Walk']});
  assert.deepEqual(a.aliases,['other.glb']);
});

test('Godot guidance uses project inputs, updates from source and keeps script contents local',async t=>{
  const {gameAdvice}=require('../dist/api/game-details');
  const fs=require('node:fs/promises'),os=require('node:os');
  const dir=await fs.realpath(await fs.mkdtemp(join(os.tmpdir(),'pd-help-')));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  await fs.writeFile(join(dir,'project.godot'),'[application]\nconfig/name="Grove"\nconfig/description="Find a key"\n[input]\njump={\n}\n');
  await fs.writeFile(join(dir,'player.gd'),'# SECRET_SOURCE_FIXTURE\nfunc move():\n    if Input.is_key_pressed(KEY_A): pass');
  await fs.writeFile(join(dir,'grass.png'),'texture');
  const first=await scan(dir);
  assert.deepEqual(first.game.actions,['jump']);
  assert.equal(first.game.description,'Find a key');
  assert.equal(first.catalog.length,2);
  assert.ok(!JSON.stringify(first).includes('SECRET_SOURCE_FIXTURE'));
  assert.equal(gameAdvice(first.game).length,2);
  await fs.writeFile(join(dir,'player.gd'),'func help():\n    return InputMap.action_get_events("jump")');
  assert.equal(gameAdvice((await scan(dir)).game).length,0);
});

test('review hints distinguish direct links, runtime bank access, indirect callers and shader candidates',async t=>{
  const {root,put}=await fixture(t,{
    'assets/prop.glb':'mesh',
    'previews/model-review/catalog.csv':'Model,Decision,GLB\nRing,open,assets/prop.glb',
    'game/props.gd':'const KEY="prop"\nconst M=preload("res://art.gdshader")',
    'game/hand.gd':'const P=preload("res://game/props.gd")',
    'art.gdshader':'shader_type spatial;',
    'game/mix.gd':'var a=bank.streams.hurt\n# bank.streams.step\nvar msg="bank.streams.step"',
    'public/audio/hurt.wav':'pcm','public/audio/step.wav':'pcm',
    'tools/sound_review/freesound.json':'{"cues":{"file-hurt":[{}]}}',
    'public/audio/cues.json':'{"cues":[{"file":"hurt.wav","when":"Damage"}]}'
  });
  const {assets}=await scan(root);
  const model=assets.find(a=>a.kind==='model'),hurt=assets.find(a=>a.name==='Hurt');
  assert.equal(model.review.label,'Ring');
  assert.deepEqual(model.indirect,['game/hand.gd']);
  assert.deepEqual(model.shaders,['art.gdshader']);
  assert.deepEqual(hurt.runtime,['game/mix.gd']);
  assert.deepEqual(assets.find(a=>a.name==='Step').runtime,[]);
  assert.equal(hurt.review.context,'Damage');
  assert.match(hurt.review.reason,/Shortlist/);
  const stamp=hurt.referenceVersions['game/mix.gd'];
  await put('game/mix.gd','var b=bank.streams.hurt # changed');
  assert.notEqual((await scan(root)).assets.find(a=>a.name==='Hurt').referenceVersions['game/mix.gd'],stamp);
});

test('concurrent script reads cannot change the catalog revision by reordering or truncating runtime matches',()=>{
  const {runtimeMatches}=require('../dist/api/discovery.js');
  const files=Array.from({length:12},(_,n)=>'script-'+String(n).padStart(2,'0')+'.gd');
  const match=list=>runtimeMatches('assets/fit-radio.wav',new Map([['radio',new Set(list)],['fit-radio',new Set(['zed.gd'])]]));
  const ordered=match(files);
  assert.deepEqual(match([...files].reverse()),ordered);
  assert.deepEqual(ordered,['zed.gd',...files.slice(0,9)]);
});

test('runtime world advice requires a sparse 3D main scene linked to an actual builder',async t=>{
 const src='[ext_resource type="Script" path="res://world.gd" id="1"]\n\n[node name="Stage" type="Node3D"]\nscript = ExtResource("1")\n';
 const builder='func _ready():\n  var world = World3D.new()\n  add_child(room)\n';
 const {root,put}=await fixture(t,{'start.tscn':src,'other.tscn':src,'world.gd':builder});
 const matches=async()=>(await scan(root)).assets.filter(a=>a.runtimeWorld);
 assert.deepEqual((await matches()).map(a=>a.runtimeWorld),[{nodes:1,script:'world.gd'}]);
 await put('start.tscn',src+'[node name="Slot" type="Marker3D" parent="."]\n');
 assert.deepEqual(await matches(),[]);
 await put('start.tscn',src);
 await put('world.gd','# '+builder.replaceAll('\n',' ')+'\nvar msg="World3D.new() add_child(room)"');
 assert.deepEqual(await matches(),[]);
});
