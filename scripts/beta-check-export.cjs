'use strict';
// Compare a stopped actor’s saved recipe with its corresponding download.
// Data only. Never run code supplied in a ZIP or write its paths to disk.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const digest=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
const [tag,index='1']=process.argv.slice(2);
assert(/^[a-z][a-z0-9-]{1,18}$/.test(tag||'')&&/^[1-9]\d*$/.test(index));
const folder=path.resolve(__dirname,'../.local/personas',tag);
const rows=fs.readFileSync(path.join(folder,'events.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s));
assert(rows.at(-1).stopped,'First stop the test window.');
const file='download-'+index+'.bin';
const bytes=fs.readFileSync(path.join(folder,file));
assert.equal(digest(bytes),rows.find(r=>r.file===file)?.sha256);
let total=0;
const files=unzipSync(bytes,{filter:f=>{
  total+=f.originalSize;
  assert(total<64000000,'Unexpected archive size for a generated foundation.');
  return true;
}});
const read=name=>Buffer.from(files[name]).toString('utf8');
const manifest=JSON.parse(read('foundation.json'));
assert.equal(manifest.format,'pd-foundation/1');
const title=read('project.godot');
const match=rows.find(r=>r.finalProjects)?.finalProjects.filter(p=>title.includes(p.name));
assert.equal(match?.length,1,'Expected a single matching saved project.');
assert.deepEqual(manifest.recipe,match[0].recipe);
assert(read('Main.tscn').includes('controller.gd')&&read('controller.gd').includes('_physics_process'));
assert(read('CREDITS.txt').length&&read('README.txt').length);
assert(manifest.assets.length);
for(const asset of manifest.assets)assert.equal(digest(files[asset.path]),asset.sha256);
console.log('PASS',tag,manifest.recipe.mode,manifest.recipe.theme,Object.keys(files).length,'files,',manifest.assets.length,'asset digests, recipe and editable source.');
