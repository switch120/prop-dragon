// Match the local catalog and the bytes produced by the actual browser's
// math and GLB exporter. Keep legacy projects pinned in their original runtime.
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const playwright=require('playwright');
const {inventory}=require('../scripts/community-catalog.cjs');

async function run(){
  const engine=process.env.PD_BROWSER||'chromium';
  assert(['chromium','firefox','webkit'].includes(engine));
  const {manifest}=await inventory();
  const expected=manifest.assets.filter(a=>a.id.startsWith('pd-v2-'));
  assert.equal(expected.length,64);
  const {outputFiles}=buildSync({
    stdin:{contents:`
      import {starterFile} from './ui/foundation-art';
      import {starterAssets,palettes} from './ui/foundation';
      import {fingerprint} from './ui/reuse';
      window.collect=async()=>{
        const entries=[];
        for(const theme of Object.keys(palettes)){
          for(const {id,recipe,path} of starterAssets(theme,2)){
            const bytes=await starterFile(recipe,path);
            entries.push([id,await fingerprint(bytes)]);
          }
        }
        return Object.fromEntries(entries);
      };`,resolveDir:process.cwd(),loader:'ts'},
    loader:{'.gd':'text','.gz':'binary','.wav':'binary'},target:'es2022',bundle:true,platform:'browser',format:'iife',write:false
  });
  const browser=await playwright[engine].launch({
    headless:true,executablePath:engine==='chromium'?process.env.PW_CHROMIUM:undefined
  });
  try{
    const page=await browser.newPage();
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Catalog check</title>'}));
    await page.goto('https://stock.test/');
    await page.addScriptTag({content:outputFiles[0].text});
    const hashes=await page.evaluate(()=>window.collect());
    assert.equal(Object.keys(hashes).length,expected.length);
    for(const {id,sha256} of expected)assert.equal(hashes[id],sha256,id+' differs from the catalog');
    console.log('PASS',engine,browser.version(),expected.length,'v2 starter files match the Node catalog');
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
