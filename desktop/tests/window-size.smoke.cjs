// macOS. Launch a signed-out test profile in Electron or the packaged app.
// Add --move-display to exercise real relocation on a two-display Mac.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {_electron}=require('playwright');

async function smoke(){
  const profile=fs.mkdtempSync('/private/tmp/pd-window-size-');
  const monitor=path.join(profile,'studio','window-display.json');
  const packaged=process.argv.includes('--packaged');
  const executablePath=packaged?path.resolve(__dirname,'../out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/MacOS/Prop Dragon'):require('electron');
  const args=['--user-data-dir='+profile];
  if(!packaged)args.push(path.resolve(__dirname,'..'));
  let app;
  async function visibleDisplay(expected){
    // Electron initially reports a visible document even with show:false.
    // Wait for the actual native window and its matching display preference.
    for(let n=0;n<50;n++){
      const id=await app.evaluate(({BrowserWindow,screen})=>{
        const win=BrowserWindow.getAllWindows()[0];
        return win.isVisible()?screen.getDisplayMatching(win.getBounds()).id:null;
      });
      if(id!==null&&(expected===undefined||expected===id)&&fs.existsSync(monitor)&&
        JSON.parse(fs.readFileSync(monitor,'utf8')).id===id)return id;
      await delay(100);
    }
    assert.fail('Visible native window and saved display did not agree within five seconds');
  }
  async function open(){
    app=await _electron.launch({executablePath,args});
    const page=await app.firstWindow();
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
    await page.waitForURL(url=>url.protocol==='file:'&&url.pathname.endsWith('/index.html'));
    await page.getByRole('button',{name:'Sign in to Prop Dragon',exact:true}).waitFor();
    const id=await visibleDisplay();
    return app.evaluate(({BrowserWindow,Menu},id)=>{
      const win=BrowserWindow.getAllWindows()[0];
      const help=Menu.getApplicationMenu().items.some(item=>item.submenu?.items.some(
        entry=>entry.label==='How to Choose a Desktop Space…'));
      return {size:win.getSize(),id,help};
    },id);
  }
  try{
    const {size:initial,id,help}=await open();
    assert(help,'The Mac Help menu should explain how to assign a Space');
    assert.deepEqual(JSON.parse(fs.readFileSync(monitor,'utf8')),{id});
    const requested=initial.map((n,i)=>Math.max(i?710:1050,n-87));
    assert.notDeepEqual(initial,requested,'Test on a screen larger than the minimum window');
    await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(...size,true),requested);
    const file=path.join(profile,'studio','window-size.json');
    for(let n=0;n<50&&!fs.existsSync(file);n++)await delay(100);
    const {width,height}=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.deepEqual([width,height],requested);
    await app.close();
    assert.deepEqual(await open(),{size:requested,id,help:true});
    console.log('PASS Desktop display, resize, Space help and relaunch',initial,'to',requested);
    if(process.argv.includes('--move-display')){
      const target=await app.evaluate(({BrowserWindow,screen},id)=>{
        const win=BrowserWindow.getAllWindows()[0];
        const other=screen.getAllDisplays().find(d=>d.id!==id&&d.workArea.width>=1050&&d.workArea.height>=710);
        if(!other)return null;
        const area=other.workArea,[w,h]=win.getSize();
        const width=Math.min(w,area.width),height=Math.min(h,area.height);
        win.setBounds({x:area.x+Math.floor((area.width-width)/2),y:area.y+Math.floor((area.height-height)/2),width,height});
        return {id:other.id,size:[width,height]};
      },id);
      assert(target,'A second display large enough for Studio is required');
      await visibleDisplay(target.id);
      await app.close();
      assert.deepEqual(await open(),{...target,help:true});
      console.log('PASS Desktop moved and reopened on the second display');
    }
  }finally{
    await app?.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
}
smoke().catch(error=>{console.error(error);process.exitCode=1;});
