// Run with Electron on an isolated virtual display, never a user's active session.
const assert=require('node:assert/strict');
const {writeFile}=require('node:fs/promises');
const electron=require('electron');
const {app,BrowserWindow,globalShortcut}=electron;
const {companion}=require('../companion.cjs');
const {permits}=require('../host.cjs');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function smoke(){
  const studio=new BrowserWindow({show:false,webPreferences:{
    preload:require.resolve('../preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,
    additionalArguments:['--pd-local','--pd-paste-text']
  }});
  let live=true,asks=0;
  const events=[];
  const copper=companion(electron,()=>live,()=>asks++,event=>events.push(event));
  const url='http://127.0.0.1:19150/';
  // Intercept before navigation. This cannot contact a local Studio or an account.
  studio.webContents.session.protocol.handle('http',()=>new Response('<title>Fixture</title>',{headers:{'Content-Type':'text/html'}}));
  electron.ipcMain.handle('desktop',async(event,cmd,arg)=>{
    assert.equal(event.sender,studio.webContents);
    assert.equal(event.senderFrame,event.sender.mainFrame);
    assert(permits(event.senderFrame.url,'boot',url,true,cmd,arg,live));
    if(cmd==='readPaste')return {value:arg.length};
    return {value:await copper.run(arg,studio)};
  });
  await studio.loadURL(url);
  const invoke=code=>studio.webContents.executeJavaScript(code);
  const size=await invoke(`(async()=>{
    const canvas=document.createElement("canvas");
    const png=Uint8Array.from(atob(canvas.toDataURL().split(",")[1]),c=>c.charCodeAt(0));
    return (await window.dragon.readPaste(png)).value;
  })()`);
  assert(size>33);
  const other=()=>BrowserWindow.getAllWindows().find(w=>w!==studio);
  const key='CommandOrControl+Alt+K';
  const art=await copper.run('still',studio);
  assert.match(art,/^data:image\/webp;base64,/);
  await copper.run('pause',studio);
  const result=await invoke("window.dragon.companion('float').then(r=>r.value)");
  const panel=other(),wc=panel.webContents;
  const exec=js=>wc.executeJavaScript(js);
  assert.equal(panel.isFocused(),false);
  assert.equal(studio.isVisible(),false);
  assert.deepEqual(await exec('[typeof require,typeof window.dragon,typeof window.startup,Object.keys(window.perch).sort()]'),
    ['undefined','undefined','undefined',['ask','dock','onReady','onStill']]);
  assert.equal(await exec('document.images[0].decode().then(()=>document.images[0].naturalWidth)'),256);
  assert.match(await exec('document.images[0].src'),/still.webp$/);
  await copper.run('resume',studio);
  await wait(200);
  assert.match(await exec('document.images[0].src'),/idle.webp$/);
  if(process.env.PERCH_SHOT)await writeFile(process.env.PERCH_SHOT,(await wc.capturePage()).toPNG());
  copper.celebrate();
  await wait(100);
  assert.match(await exec('document.images[0].src'),/curious.webp$/);
  assert.deepEqual(events,['ready']);
  assert.equal(asks,0);
  await exec('document.querySelector("#ask").click()');await wait(100);
  assert.equal(asks,1);
  assert.equal(globalShortcut.isRegistered(key),result.shortcut);
  await exec('document.querySelector("#dock").click()').catch(()=>{});
  await wait(200);
  assert.equal(other(),undefined);
  assert.equal(globalShortcut.isRegistered(key),false);
  assert.deepEqual(events,['ready','docked']);
  // A shortcut held by someone else must survive our entire lifecycle.
  assert(globalShortcut.register(key,()=>{}));
  assert.equal((await copper.run('float',studio)).shortcut,false);
  live=false;
  copper.dock();
  assert.equal(other(),undefined);
  assert.equal(globalShortcut.isRegistered(key),true);
  globalShortcut.unregister(key);
  await assert.rejects(copper.run('float',studio));
  studio.destroy();
  console.log('PASS Electron perch, motion, isolation, explicit ask, shortcut conflict and teardown');
}
const timeout=setTimeout(()=>app.exit(2),20000);
app.whenReady().then(smoke).then(()=>{clearTimeout(timeout);app.exit(0);},err=>{console.error(err);app.exit(1);});
