'use strict';
const {join}=require('node:path');

// Compile exactly the same trusted v1 generator as the web ZIP. The renderer
// supplies a recipe, never executable source, a destination, or archive entries.
module.exports=function buildFoundation(outfile){
  require('esbuild').buildSync({
    entryPoints:[join(__dirname,'foundation-game.ts')],outfile,
    target:'node22',platform:'node',format:'cjs',bundle:true,loader:{'.gd':'text','.gz':'binary','.wav':'binary'},
    banner:{js:'class FileReader { readAsArrayBuffer(blob){blob.arrayBuffer().then(data=>{this.result=data;this.onloadend()})} }'}
  });
};
