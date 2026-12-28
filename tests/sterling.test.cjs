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
    '6af4a17710e7d946bbd02bc6985ccbc73a781165997bc90bc3f387ba43e9db30');
  const model=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert.equal(model.nodes[0].name,'Sterling');
  assert.equal(model.skins[0].joints.length,16);
  assert.deepEqual(model.animations.map(a=>a.name),['Perch','Soar','Bound']);
  assert.doesNotMatch(JSON.stringify(model),/copper|"uri"/i);
  assert.deepEqual(Object.keys(files).sort(),inventory.sort());
  assert.match(text('project.godot'),/Sterling's First Flight/);
  assert.match(text('scripts/sterling.gd'),/extends SubViewport/);
});
