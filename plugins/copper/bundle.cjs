'use strict';
// Bundle only the viewer. Neither a game nor a Desktop profile is used at build time.
const {join}=require('node:path');
const {buildSync}=require('esbuild');
buildSync({entryPoints:[join(__dirname,'viewer.ts')],bundle:true,format:'iife',minify:true,
  target:'es2022',legalComments:'inline',outfile:join(__dirname,'../../dist/api/copper-viewer.txt')});
