// Run manually on macOS after packaging. Use a new, unconfigured profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const {_electron:electron} = require('playwright');

async function smoke() {
  const executablePath=join(__dirname,'../out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/MacOS/Prop Dragon');
  const tmp=fs.mkdtempSync('/private/tmp/pd-window-');
  const profile=join(tmp,'profile');
  const game=join(tmp,'Fixture');
  fs.mkdirSync(game);
  fs.writeFileSync(join(game,'project.godot'),'config_version=5\n[application]\nconfig/name="Fixture"\n');
  const project=createHash('sha256').update(game).digest('hex').slice(0,16);
  const app=await electron.launch({executablePath,args:['--user-data-dir='+profile]});
  try {
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
    const page=await app.firstWindow();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const url='http://127.0.0.1:19150/';
    const button=name=>page.getByRole('button',{name,exact:true});
    const single=async()=>assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
    page.setDefaultTimeout(15000);
    await page.waitForURL(url);
    await page.locator('.surface canvas').waitFor();
    await single();
    assert.equal((await fetch(url+'api/projects')).status,403);
    assert.equal(await page.evaluate(()=>typeof window.require),'undefined');

    // Select only the synthetic game and approve only this registration and stop.
    await app.evaluate(({dialog},folder)=>{
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});
      dialog.showMessageBox=async(_win,options)=>({response:['Add project','Stop'].includes(options.buttons?.[1])?1:0});
    },game);
    await button('Copper').click();
    const draft=page.locator('gam-thread textarea');
    await draft.fill('Unsent test draft');
    await button('Register project folder').click();
    await page.waitForFunction(id=>[...document.querySelectorAll('header option')].some(option=>option.value===id),project);
    await button('Account menu').click();
    await page.locator('#profile-menu button').first().click();
    const compact=page.getByRole('switch',{name:'Compact toolbar'});
    await compact.check();
    await button('Performance').click();
    await button('Run benchmark').nth(1).waitFor();
    assert.equal(await button('Run benchmark').count(),2);
    await page.keyboard.press('Escape');
    assert.equal(await draft.inputValue(),'Unsent test draft');
    await single();

    await page.getByLabel('Project',{exact:true}).selectOption(project);
    await page.waitForFunction(id=>localStorage.getItem('project')===id,project);
    await page.reload();
    await page.locator('.workspace.compact').waitFor();
    await page.waitForFunction(id=>document.querySelector('header select')?.value===id,project);
    await page.keyboard.press('Meta+,');
    await compact.uncheck();
    await page.getByRole('switch',{name:'Reopen last project'}).uncheck();
    await button('Stop studio…').click();
    await button('Start studio').click();
    await page.waitForURL(url);
    await page.locator('.surface canvas').waitFor();
    assert.equal(await page.getByLabel('Project',{exact:true}).inputValue(),'workshop');
    assert.equal(await page.locator('.workspace.compact').count(),0);

    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1050,710));
    for(const space of ['Assets','Sound Studio','Project checks','Metrics','Copper']){
      await button(space).click();
      await page.locator('.rail button[aria-current="page"][aria-label="'+space+'"]').waitFor();
      assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    }
    await single();
    assert.deepEqual(errors,[]);
    console.log('PASS · One window, authenticated startup, project registration, draft continuity, preferences, stop and resume');
  } finally {
    await app.close();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
smoke().catch(error=>{console.error(error);process.exitCode=1;});
