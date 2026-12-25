// Use real IndexedDB and independent library instances on one isolated origin.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const script=require('esbuild').buildSync({
  stdin:{contents:"import '@angular/compiler'; export {StudioLibrary} from './ui/studio-library';",resolveDir:process.cwd()},
  tsconfig:'ui/tsconfig.json',bundle:true,write:false,format:'iife',globalName:'Fixture'
}).outputFiles[0].text;
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  try{
    const page=await browser.newPage();
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    await page.goto('https://studio.test/');
    await page.addScriptTag({content:script});
    const result=await page.evaluate(async()=>{
      const open=async()=>{
        const library=new Fixture.StudioLibrary();
        await library.open('member','creations');
        return library;
      };
      const lib=await open(),id='lamp',turn={question:'Change color?',reply:'Copper'};
      const ref={key:'key',revision:{version:1,parts:[]}};
      await lib.hydrate(id,ref);
      const stale=await open(),sync=await lib.prepare(id,ref);
      await Promise.all([lib.append(id,turn),sync.commit({...ref.revision,version:2})]);
      const dirty=lib.dirty(id);
      const file=new File(['BLENDER'+' '.repeat(40)],'lamp.blend');
      await Promise.all([lib.append(id,turn),lib.attach(id,[file])]);
      const attached=lib.session(id).extras.blend?.name;
      await Promise.all([lib.append(id,turn),lib.clearEdit(id)]);
      let message='';
      try{await stale.append(id,turn);}catch(e){message=e.message;}
      const disk=(await open()).session(id);
      return {dirty,attached,message,memory:lib.session(id).extras.turns.length,
        saved:disk.extras.turns.length,removed:!disk.extras.blend,version:disk.base};
    });
    assert.match(result.message,/another window/);
    assert.deepEqual({...result,message:''},{dirty:true,attached:'lamp.blend',message:'',memory:3,saved:3,removed:true,version:2});
    console.log('Concurrent saves, attachments, cloud acknowledgement and stale window checks passed.');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
