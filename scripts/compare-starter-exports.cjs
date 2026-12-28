'use strict';
// Compare the complete game ZIPs saved by preview/community-games.cjs.
// Check uncompressed bytes so different ZIP timestamps are irrelevant.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const {buildSync}=require('esbuild');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const {checkExport}=require('./beta-check-export.cjs');

function inventory(bytes,game){
  const summary=checkExport(bytes,[{name:game.title,recipe:game.recipe}]);
  const files=unzipSync(bytes);
  const hashes=Object.fromEntries(Object.entries(files).map(([p,data])=>[p,createHash('sha256').update(data).digest('hex')]));
  return {summary,hashes};
}

function compare(folders){
  assert(folders.length>=2,'Provide at least two independent SHOTS directories.');
  // Titles and expected recipes come from this checkout, never the ZIP.
  const out=buildSync({entryPoints:[join(__dirname,'../ui/game-kits.ts')],bundle:true,platform:'node',write:false,format:'cjs'});
  const library={};
  new Function('module',out.outputFiles[0].text)(library);
  let count=0,assets=0;
  const {gameKits}=library.exports;
  for(const game of gameKits){
    const load=dir=>inventory(readFileSync(join(dir,game.title+'.zip')),game);
    const base=load(folders[0]);
    for(const dir of folders.slice(1)){
      const {hashes}=load(dir);
      assert.deepEqual(Object.keys(hashes).sort(),Object.keys(base.hashes).sort(),game.title+' file list in '+dir);
      for(const [name,h] of Object.entries(hashes))assert.equal(h,base.hashes[name],game.title+' / '+name+' in '+dir);
    }
    count+=base.summary.files;
    assets+=base.summary.assets;
  }
  return {games:gameKits.length,folders:folders.length,filesPerFolder:count,assetsPerFolder:assets};
}

module.exports={inventory,compare};
if(require.main===module)console.log(compare(process.argv.slice(2)));
