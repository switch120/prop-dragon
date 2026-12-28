'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {zipSync,unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const {checkExport}=require('../scripts/beta-check-export.cjs');

// Compile the trusted local generator. The checker only reads ZIP entries.
const bundle=buildSync({stdin:{contents:"export {archive} from './ui/foundation-godot';export {gameKits} from './ui/game-kits'",resolveDir:process.cwd()},
  target:'node22',loader:{'.gd':'text','.gz':'binary','.wav':'binary'},bundle:true,platform:'node',write:false,format:'cjs'});
const lib={};
const Reader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(bytes=>{this.result=bytes;this.onloadend();});}};
new Function('module','FileReader',bundle.outputFiles[0].text)(lib,Reader);
const {archive,gameKits}=lib.exports;

test('beta checker accepts classic v1/v2, illustrated v2 and all three v3 starter exports',async()=>{
  for(const {title:name,recipe:r} of gameKits.filter(g=>g.recipe.v===3||g.recipe.mode==='platform'||g.recipe.scenario==='prism')){
    for(const recipe of r.mode==='platform'&&!r.scenario?[r,{...r,v:1}]:[r]){
      const zip=await archive(recipe,name);
      const result=checkExport(zip,[{name,recipe}]);
      assert.equal(result.mode,recipe.mode);
      assert(result.assets>0);
      if(recipe.mode==='platform'){
        const files=unzipSync(zip);
        files['controller.gd']=Buffer.from('func _process(delta):\n    pass');
        assert.throws(()=>checkExport(zipSync(files),[{name,recipe}]),/_physics_process/);
      }
    }
  }
});

test('night exports require both scripts, exact saved settings and unchanged assets',async()=>{
  const {title:name,recipe}=gameKits.find(g=>g.recipe.scenario==='batter');
  const projects=[{name,recipe}];
  const zip=await archive(recipe,name);
  const files=unzipSync(zip);
  assert.throws(()=>checkExport(zip,[{name,recipe:{...recipe,seed:recipe.seed+1}}]));
  const patched=change=>checkExport(zipSync({...files,...change}),projects);
  assert.throws(()=>patched({'controller.gd':files['base.gd']}),/extends/);
  assert.throws(()=>patched({'base.gd':new Uint8Array()}),/base\.gd/);
  assert.throws(()=>patched({'base.gd':Buffer.from('extends Node2D\n')}),/_process/);
  assert.throws(()=>patched({'assets/bonus.svg':Buffer.from('changed')}),/assets\/bonus\.svg/);
});
