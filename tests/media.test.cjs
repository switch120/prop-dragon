const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {assetFile,rangeFor}=require('../dist/api/media');
const {maxMedia,scan}=require('../dist/api/scan');
const {sampleReport}=require('../dist/api/catalog');

test('audio ranges include bounded, open and suffix requests',()=>{
  assert.deepEqual(rangeFor('bytes=2-7',10),{start:2,end:7});
  assert.deepEqual(rangeFor('bytes=2-',10),{start:2,end:9});
  assert.deepEqual(rangeFor('bytes=-4',10),{start:6,end:9});
  assert.deepEqual(rangeFor('bytes=0-120',10),{start:0,end:9});
  for(const r of ['bytes=-0','bytes=','bytes=-','bytes=4-2','bytes=10-','bytes=1-3,5-9'])
    assert.equal(rangeFor(r,10),null);
});

test('media is restricted to approved regular files',async (t)=>{
  const root=await fs.realpath(await fs.mkdtemp('/tmp/media-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.mkdir(root+'/game');
  await fs.writeFile(root+'/test.wav','another project');
  await fs.symlink(root+'/test.wav',root+'/game/link.wav');
  await fs.symlink(root,root+'/game/parent');
  await fs.writeFile(root+'/game/model.glb','model');
  await fs.writeFile(root+'/game/secret.json','hidden');
  await fs.writeFile(root+'/game/rig.blend','private source');
  for(const p of ['rig.blend','link.wav','parent/test.wav','../test.wav','secret.json','model.glb/..'])
    await assert.rejects(assetFile(root+'/game',p));
  const {fd,type,size}=await assetFile(root+'/game','model.glb');
  assert.equal(type,'model/gltf-binary');
  assert.equal(size,5);
  await fd.close();
});

test('a changed artifact cannot be downloaded using its previous digest',async t=>{
  const root=await fs.realpath(await fs.mkdtemp('/tmp/changed-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.writeFile(root+'/model.glb','unexpected');
  const {serveMedia}=require('../dist/api/media');
  await assert.rejects(serveMedia(root,'model.glb',{headers:{}},{},'0'.repeat(64)),err=>err.getStatus()===404);
});

test('report exposes incomplete workers as pending',async t=>{
  const root=await fs.realpath(await fs.mkdtemp('/tmp/workers-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.writeFile(root+'/audio.json','{"verified":true}');
  await fs.writeFile(root+'/godot.json','{');
  assert.deepEqual(await sampleReport(root),{audio:{verified:true},blender:null,godot:null});
});

test('a replaced file cannot exceed the media limit between catalog polls', async t => {
  const root = await fs.realpath(await fs.mkdtemp('/tmp/media-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  await fs.writeFile(root+'/project.godot', '[application]');
  await fs.writeFile(root+'/mesh.glb', 'model');
  const [asset] = (await scan(root)).assets;
  await fs.writeFile(root+'/replacement', '');
  await fs.truncate(root+'/replacement', maxMedia + 1);
  await fs.rename(root+'/replacement', root+'/mesh.glb');
  await assert.rejects(assetFile(root,asset.path), /Invalid media file/);
  await fs.truncate(root+'/mesh.glb', maxMedia);
  const {fd, size} = await assetFile(root,asset.path);
  await fd.close();
  assert.equal(size, maxMedia);
});
