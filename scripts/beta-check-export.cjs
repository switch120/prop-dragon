'use strict';
// Compare a stopped actor’s saved recipe with its corresponding download.
// Data only. Never run code supplied in a ZIP or write its paths to disk.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const digest=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');

function checkExport(bytes,projects){
  let total=0;
  const files=unzipSync(bytes,{filter:f=>{
    total+=f.originalSize;
    assert(total<64000000,'Unexpected archive size for a generated foundation.');
    return true;
  }});
  const read=name=>{
    assert(files[name]?.length,'Missing or empty '+name);
    return Buffer.from(files[name]).toString('utf8');
  };
  const manifest=JSON.parse(read('foundation.json'));
  assert.equal(manifest.format,'pd-foundation/1');
  const title=read('project.godot');
  const match=projects?.filter(p=>title.includes(p.name));
  assert.equal(match?.length,1,'Expected a single matching saved project.');
  assert.deepEqual(manifest.recipe,match[0].recipe);
  const {mode,v,theme}=manifest.recipe;
  assert.equal(manifest.generator,'pd-foundation/'+v);
  assert(read('Main.tscn').includes('res://controller.gd'));
  const controller=read('controller.gd');
  // Illustrated games update the board in _process. Their v3 night act
  // inherits the first board and its controls from a second file.
  if(['puzzle','strategy','survival'].includes(mode)){
    assert.match(controller,/^func _process\(/m);
    if(v===3){
      assert.match(controller,/^extends "res:\/\/base\.gd"$/m);
      assert.match(controller,/^func begin_night\(/m);
      assert.match(read('base.gd'),/^func _process\(/m);
    }
  }else{
    assert.match(controller,/^func _physics_process\(/m);
    if(mode==='depth'){
      assert.match(controller,/^func tick\(/m);
      assert.equal(JSON.parse(controller.match(/^const PLAN = (.+)$/m)[1]).vault,manifest.recipe.scenario==='vault');
    }else if(v===3&&manifest.recipe.scenario!=='trail'){
      assert.match(controller,/^extends "res:\/\/base\.gd"$/m);
      assert.match(read('base.gd'),/^func _physics_process\(/m);
    }
  }
  read('CREDITS.txt');read('README.txt');
  assert(manifest.assets.length);
  for(const asset of manifest.assets)assert.equal(digest(files[asset.path]),asset.sha256,asset.path);
  return {mode,theme,files:Object.keys(files).length,assets:manifest.assets.length};
}
module.exports={checkExport};

if(require.main===module){
  const [tag,index='1']=process.argv.slice(2);
  assert(/^[a-z][a-z0-9-]{1,18}$/.test(tag||'')&&/^[1-9]\d*$/.test(index));
  const folder=path.resolve(__dirname,'../.local/personas',tag);
  const rows=fs.readFileSync(path.join(folder,'events.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s));
  assert(rows.at(-1).stopped,'First stop the test window.');
  const file='download-'+index+'.bin';
  const bytes=fs.readFileSync(path.join(folder,file));
  assert.equal(digest(bytes),rows.find(r=>r.file===file)?.sha256);
  const {mode,theme,files,assets}=checkExport(bytes,rows.find(r=>r.finalProjects)?.finalProjects);
  console.log('PASS',tag,mode,theme,files,'files,',assets,'asset digests, recipe and editable source.');
}
