'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const {buildSync}=require('esbuild');

test('Community gives each game its own full-size cover and opening objective',async()=>{
  const bundle=buildSync({
    entryPoints:['ui/community-games.ts'],bundle:true,platform:'node',target:'node22',write:false,
    loader:{'.webp':'binary'},format:'cjs'
  });
  const lib={};
  new Function('module',bundle.outputFiles[0].text)(lib);
  const {games}=lib.exports;
  const art=new Set(),goals=new Set();
  for(const {title,cover,goal} of games){
    assert.match(goal,/\S/,title);
    assert(!goals.has(goal),title+' reuses another game’s objective');
    assert(!art.has(cover),title+' reuses another game’s cover');
    goals.add(goal);
    art.add(cover);
    assert(cover.startsWith('data:image/webp;base64,'),title);
    const {format,width,height}=await sharp(Buffer.from(cover.split(',')[1],'base64')).metadata();
    assert.deepEqual([format,width,height],['webp',960,540],title);
  }
});
