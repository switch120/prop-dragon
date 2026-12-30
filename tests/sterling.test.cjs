const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const fs=require('node:fs');
const result=buildSync({entryPoints:['ui/flight/starter/zip.ts'],loader:{'.gz':'binary','.gd':'text','.webp':'binary','.wav':'binary'},
  bundle:true,target:'node22',platform:'node',write:false,format:'cjs'});
const lib={};
new Function('module',result.outputFiles[0].text)(lib);

test('Sterling ZIP contains only the editable game, reusable scenery and local sounds',()=>{
  const files=unzipSync(lib.exports.sterlingArchive());
  const inventory=['project.godot','island.tscn','README.md'];
  const text=name=>Buffer.from(files[name]).toString('utf8');
  for(const name of ['island','sterling','sounds','flight','painter']){
    const file='scripts/'+name+'.gd';
    inventory.push(file);
    assert.equal(text(file),fs.readFileSync('ui/flight/starter/'+name+'.gd','utf8'));
  }
  for(const file of inventory){
    assert.doesNotMatch(text(file),/copper|https?:|OS\.execute/i);
    for(const [,ref] of text(file).matchAll(/"res:\/\/([\w./-]+\.[a-z]+)"/g))assert(files[ref],ref);
  }
  for(const [dir,names,ext] of [
    ['art',['cornice','ledge','mere','relics','ruins'],'webp'],
    ['sound',['jump','hit','puff','quill','rush','strike','wake','warn','bell','land','wind'],'wav']
  ])for(const name of names){
    const file=dir+'/'+name+'.'+ext;
    inventory.push(file);
    const src='ui/flight/'+(['land','wind'].includes(name)?'starter/':'')+name+'.'+ext;
    assert(Buffer.from(files[file]).equals(fs.readFileSync(src)),file);
  }
  inventory.push('art/sterling.glb');
  const glb=Buffer.from(files['art/sterling.glb']);
  assert(glb.equals(lib.exports.sterlingModel()));
  // Keep the reusable model allowlisted independently of its name and metadata.
  assert.equal(require('node:crypto').createHash('sha256').update(glb).digest('hex'),
    '8e73dd267307725d6ba6bb6c5e3f4b4b263aea4947876c441f379711cb6e495d');
  const model=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert.equal(model.nodes[0].name,'Sterling');
  assert.equal(model.skins[0].joints.length,16);
  assert.deepEqual(model.animations.map(a=>a.name),['Perch','Soar','Bound']);
  assert.doesNotMatch(JSON.stringify(model),/copper|"uri"/i);
  assert.deepEqual(Object.keys(files).sort(),inventory.sort());
  assert.match(text('project.godot'),/Sterling's First Flight/);
  assert.match(text('scripts/sterling.gd'),/extends SubViewport/);
});

test('Sterling clips loop, keep a neutral head and preserve the original rig and mesh',()=>{
  const glb=Buffer.from(lib.exports.sterlingModel());
  const length=glb.readUInt32LE(12);
  const model=JSON.parse(glb.toString('utf8',20,20+length));
  for(const clip of model.animations){
    assert.equal(clip.channels.length,16);
    for(const channel of clip.channels){
      const bone=model.nodes[channel.target.node].name;
      const keys=model.accessors[clip.samplers[channel.sampler].output];
      assert.equal(channel.target.path,'rotation');
      assert.equal(keys.type,'VEC4');
      const view=model.bufferViews[keys.bufferView];
      const start=28+length+(view.byteOffset||0)+(keys.byteOffset||0);
      const end=start+16*keys.count;
      assert.deepEqual(glb.subarray(start,start+16),glb.subarray(end-16,end));
      for(let i=start;i<end;i+=16){
        const q=[0,4,8,12].map(offset=>glb.readFloatLE(i+offset));
        assert(Math.abs(Math.hypot(...q)-1)<1e-6);
        if(bone==='Head')assert(2*Math.acos(Math.min(1,Math.abs(q[3])))<9*Math.PI/180,clip.name);
      }
      glb.fill(0,start,end);
    }
  }
  // Original export with only the rotation keyframes masked.
  assert.equal(require('node:crypto').createHash('sha256').update(glb).digest('hex'),
    'cd6d5996d113228f722ce2d803a8aa985f0cfc725d7379b54904a049d789d400');
});
