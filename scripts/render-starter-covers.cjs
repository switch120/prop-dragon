// Offline art tool. From repo root with Playwright available, run
// node scripts/render-starter-covers.cjs .local/covers [scenario ...]
// Review the renders before copying them into ui/games. No member inputs.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const sharp=require('sharp'),{buildSync}=require('esbuild'),{chromium}=require('playwright');
const [output,...selected]=process.argv.slice(2);
assert(output,'Provide a fresh output directory');
const dir=path.resolve(output);
fs.mkdirSync(dir,{recursive:true});
const bundle=buildSync({
  entryPoints:['scripts/starter-portraits.ts'],bundle:true,write:false,format:'iife',
  globalName:'Covers',loader:{'.gz':'binary','.wav':'binary','.gd':'text'},target:'es2022'
}).outputFiles[0].text;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:810},serviceWorkers:'block'});
    const errors=[];
    await page.route(/^https?:/,route=>{errors.push('Unexpected network request');return route.abort()});
    page.on('pageerror',error=>errors.push(error.message));
    await page.addScriptTag({content:bundle});
    const list=await page.evaluate(()=>Covers.list);
    assert.equal(list.length,22);
    assert(selected.every(k=>list.some(item=>item.key===k)),'Unknown scenario');
    for(const {key,name} of list){
      if(selected.length&&!selected.includes(key))continue;
      const url=await page.evaluate(key=>Covers.render(key),key);
      assert.deepEqual(errors,[]);
      const bytes=await sharp(Buffer.from(url.split(',')[1],'base64')).resize(960,540).webp({quality:87,effort:5,smartSubsample:true}).toBuffer();
      fs.writeFileSync(path.join(dir,name+'.webp'),bytes,{flag:'wx'});
      console.log(key,bytes.length);
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
