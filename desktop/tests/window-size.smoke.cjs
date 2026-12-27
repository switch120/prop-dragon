// macOS. Launch a signed-out test profile in Electron or the packaged app.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {_electron}=require('playwright');

async function smoke(){
  const profile=fs.mkdtempSync('/private/tmp/pd-window-size-');
  const packaged=process.argv.includes('--packaged');
  const executablePath=packaged?path.resolve(__dirname,'../out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/MacOS/Prop Dragon'):require('electron');
  const args=['--user-data-dir='+profile];
  if(!packaged)args.push(path.resolve(__dirname,'..'));
  let app;
  async function open(){
    app=await _electron.launch({executablePath,args});
    const page=await app.firstWindow();
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
    await page.waitForURL(url=>url.protocol==='file:'&&url.pathname.endsWith('/index.html'));
    await page.getByRole('button',{name:'Sign in to Prop Dragon',exact:true}).waitFor();
    await page.waitForFunction(()=>document.visibilityState==='visible');
    return app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getSize());
  }
  try{
    const initial=await open();
    const requested=initial.map((n,i)=>Math.max(i?710:1050,n-87));
    assert.notDeepEqual(initial,requested,'Test on a screen larger than the minimum window');
    await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(...size,true),requested);
    const file=path.join(profile,'studio','window-size.json');
    for(let n=0;n<50&&!fs.existsSync(file);n++)await delay(100);
    const {width,height}=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.deepEqual([width,height],requested);
    await app.close();
    assert.deepEqual(await open(),requested);
    console.log('PASS Desktop resize and relaunch',initial,'to',requested);
  }finally{
    await app?.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
}
smoke().catch(error=>{console.error(error);process.exitCode=1;});
