const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const bundle=buildSync({entryPoints:['ui/build-advice.ts'],bundle:true,platform:'node',format:'cjs',write:false});
const lib={};
new Function('module',bundle.outputFiles[0].text)(lib);
const {buildAdvice}=lib.exports;
const suggestsMeshy=advice=>/meshy/i.test(Object.values(advice).join(' '));

test('offer a direct specialist route for close detail without requiring a Copper build',()=>{
  for(const prompt of ['A close-up for a cinematic','Intricate engravings','4K textures','high‑fidelity hero prop']){
    const guidance=buildAdvice(prompt,false,false,false);
    assert.ok(suggestsMeshy(guidance));
    assert.match(guidance.alternative,/skip the Copper build/);
    assert.match(guidance.alternative,/credits and download limits/);
  }
});
test('ordinary edits, simple assets and explicit opt-outs stay with Copper',()=>{
  for(const prompt of ['A wooden bridge','low-poly hero prop','distant cinematic prop','local only, photoreal','4K textures without Meshy','Hero asset, do not use Meshy']){
    for(const [mesh,stalled] of [[false,false],[true,false],[true,true]])
      assert.equal(suggestsMeshy(buildAdvice(prompt,mesh,stalled,false)),false);
  }
});
test('reopen saved results first and avoid automatically spending after a poor revision',()=>{
  const saved=buildAdvice('cinematic',false,false,true);
  assert.equal(suggestsMeshy(saved),false);
  assert.match(saved.next,/free/);
  const keep=buildAdvice('hero character',true,true,false);
  assert.match(keep.title,/Keep/);
  assert.match(keep.alternative,/Meshy/);
  assert.match(buildAdvice('wooden crate',true,false,false).next,/edit the existing mesh/);
});
