// Run on macOS after packaging with the installed app closed. Default: signed out only.
// PD_LIVE_LOGIN=1 requires a real browser sign-in. Add PD_LIVE_RELOGIN=1 to
// check Stop and resume with a second sign-in using the same Google account.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const {_electron:electron} = require('playwright');

async function smoke() {
  const executablePath=join(__dirname,'../out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/MacOS/Prop Dragon');
  const tmp=fs.mkdtempSync('/private/tmp/pd-window-');
  const profile=join(tmp,'profile');
  const launch=()=>electron.launch({executablePath,args:['--user-data-dir='+profile]});
  let app=await launch();
  try {
    assert(await app.evaluate(({app})=>app.isPackaged));
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
    let page=await app.firstWindow();
    // Keep the temporary signed-out fixture from taking the user's keystrokes.
    if(process.env.PD_LIVE_LOGIN!=='1')await app.evaluate(({app})=>app.hide());
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const url='http://127.0.0.1:19150/';
    const button=name=>page.getByRole('button',{name,exact:true});
    const single=async()=>assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);
    page.setDefaultTimeout(15000);

    let login=button('Sign in to Prop Dragon');
    async function signedOut() {
      await page.waitForURL(target=>target.protocol==='file:'&&target.pathname.endsWith('/index.html'));
      await login.waitFor();
      await page.waitForLoadState('domcontentloaded');
      assert(await login.isEnabled(),JSON.stringify({message:await page.getByRole('status').textContent(),errors,
        bridge:await page.evaluate(()=>typeof window.startup)}));
      assert.doesNotMatch(await page.getByRole('status').textContent(),/setup is missing/);
      await page.getByText('support@aethercode.com',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
      assert.equal(await page.evaluate(()=>typeof window.dragon),'undefined');
      assert.deepEqual(await page.evaluate(()=>Object.keys(window.startup).sort()),['cancel','message','opening','resume','start']);
      assert.equal(await page.locator('.workspace').count(),0);
      for(let attempt=0;;attempt++){
        try{await fetch(url+'api/projects',{redirect:'error',signal:AbortSignal.timeout(2000)});}
        catch(err){if(err.cause?.code==='ECONNREFUSED')break;throw err;}
        assert(attempt<40,'Studio must not be listening while signed out');
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      await single();
    }

    // Fail closed on an unexpected browser launch. Restore the real launcher
    // before any user-mediated sign-in. Never read or log the authorization URL.
    const restore=await app.evaluateHandle(({shell})=>{
      const original=shell.openExternal;
      let attempts=0;
      const block=async()=>{attempts++;throw Error('Unexpected browser launch');};
      shell.openExternal=block;
      if(shell.openExternal!==block)throw Error('Unable to monitor browser launches.');
      return ()=>{shell.openExternal=original;return attempts;};
    });
    await signedOut();
    assert(!fs.existsSync(join(profile,'native')));
    const startup=page.url();
    let navigations=0;
    const count=frame=>{if(frame===page.mainFrame())navigations++;};
    page.on('framenavigated',count);
    await page.reload({waitUntil:'networkidle'});
    await signedOut();
    page.off('framenavigated',count);
    assert.equal(navigations,1);
    assert(page.url()===startup);
    assert(!fs.existsSync(join(profile,'native')));
    assert.equal(await restore.evaluate(reset=>reset()),0);
    await restore.dispose();
    assert.deepEqual(errors,[]);
    console.log('PASS · One signed-out window, no Studio access, native profile or browser launch on reload');
    if(process.env.PD_LIVE_LOGIN!=='1')return;

    async function signIn() {
      console.log('Finish signing in to Prop Dragon in your browser.');
      await login.click();
      // Wait for the three-minute user interaction window plus local startup.
      // A cancellation or a returned error restores the login button immediately.
      await page.locator('.surface canvas, #login:not([hidden])').first().waitFor({timeout:330000});
      if(page.url()!==url)throw Error('Sign-in did not open Studio. '+await page.getByRole('status').textContent());
      await single();
      assert.equal((await fetch(url+'api/projects',{redirect:'error'})).status,403);
      assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
      assert.equal(await page.evaluate(()=>typeof window.startup),'undefined');
    }
    await signIn();
    const saved=join(profile,'studio','sign-in.enc');
    assert.equal(fs.statSync(saved).mode&0o777,0o600);
    // Fully quit, then restart using the same private temporary userData folder.
    await app.close();
    assert(fs.existsSync(saved));
    assert(!fs.existsSync(join(profile,'native','database','postmaster.pid')));
    app=await launch();
    page=await app.firstWindow();
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.message));
    login=button('Sign in to Prop Dragon');
    await page.locator('.surface canvas, #login:not([hidden])').first().waitFor({timeout:120000});
    if(page.url()!==url)throw Error('Session did not resume. '+await page.getByRole('status').textContent());
    assert.equal(await page.evaluate(async()=>(await window.dragon.remembered()).value),true);
    console.log('PASS · Saved session reopened Studio after a full quit without an interactive login');
    const game=join(tmp,'Fixture');
    fs.mkdirSync(game);
    fs.writeFileSync(join(game,'project.godot'),'config_version=5\n[application]\nconfig/name="Fixture"\n');
    const project=createHash('sha256').update(game).digest('hex').slice(0,16);
    // Only approve registration of the synthetic game and ending the session.
    await app.evaluate(({dialog},folder)=>{
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});
      dialog.showMessageBox=async(_win,options)=>({response:['Add folder','Stop','Sign out'].includes(options.buttons?.[1])?1:0});
    },game);
    const chat=button('Copper project chat');
    await chat.waitFor();
    assert.equal(await button('Copper').count(),0);
    await chat.click();
    await page.locator('.library .project-chat[aria-current="location"]').waitFor();
    assert((await chat.boundingBox()).y < (await page.locator('.library .search').boundingBox()).y);
    assert.equal(await page.locator('.library .asset.chosen').count(),1);
    const draft=page.locator('gam-thread textarea');
    await draft.pressSequentially('Unsent test draft');
    await draft.press('Shift+Enter');
    await draft.pressSequentially('x');
    await draft.press('Backspace');
    await draft.press('Backspace');
    assert.equal(await draft.inputValue(),'Unsent test draft');
    await page.locator('.library .model-row .row-choice').first().click();
    await page.locator('.library .asset.chosen').waitFor();
    await chat.click();
    await page.waitForFunction(()=>document.activeElement?.matches('gam-thread textarea'));
    assert.equal(await draft.inputValue(),'Unsent test draft');
    await button('Register project folder').click();
    await page.locator('.source-row').filter({hasText:'Fixture'}).waitFor({timeout:120000});
    await button('Account menu').click();
    await button('Manage account').click();
    await page.getByRole('switch',{name:'Product news and offers'}).waitFor();
    await page.locator('.account-footer button:enabled').waitFor();
    await page.getByRole('textbox',{name:'Display name'}).waitFor();
    await page.getByRole('textbox',{name:'Studio name'}).waitFor();
    await page.getByRole('switch',{name:'Review notifications'}).waitFor();
    const remember=page.getByRole('switch',{name:'Stay signed in on this Mac'});
    await remember.click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Stay signed in on this Mac"]')?.getAttribute('aria-checked')==='false');
    assert(!fs.existsSync(saved));
    await remember.click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Stay signed in on this Mac"]')?.getAttribute('aria-checked')==='true');
    assert(fs.existsSync(saved));
    // Check the account in the renderer without copying email, member ID or directory rows to the runner.
    const admin=await page.evaluate(async()=>{
      const {value}=await window.dragon.member();
      if(value?.status!=='active'||document.querySelector('dialog .profile strong')?.textContent!==value.email||
          !document.querySelector('dialog .profile p')?.textContent.startsWith(value.plan+' plan')||
          document.querySelector('.email-toggle')?.getAttribute('aria-checked')!==String(value.marketingOptIn))
        throw Error('Account does not match the active membership.');
      return value.role==='global-admin';
    });
    assert.equal(await button('Members').isVisible(),admin);
    if(admin){
      await button('Members').click();
      await page.locator('pd-members .entry').first().waitFor();
      await page.getByRole('searchbox',{name:'Filter this page by email'}).waitFor();
    }
    await button('General').click();
    const compact=page.getByRole('switch',{name:'Compact toolbar'});
    await compact.check();
    await button('Performance').click();
    await button('Run benchmark').nth(1).waitFor();
    assert.equal(await button('Run benchmark').count(),2);
    await page.keyboard.press('Escape');
    assert.equal(await draft.inputValue(),'Unsent test draft');
    await single();

    await page.locator('.source-row').filter({hasText:'Fixture'}).click();
    await page.waitForFunction(id=>localStorage.getItem('project')===id,project);
    await page.reload();
    await page.locator('.workspace.compact').waitFor();
    await page.waitForFunction(()=>document.querySelector('header select')?.value==='workshop');
    await page.locator('.source-row[aria-pressed=true]').filter({hasText:'Fixture'}).waitFor();
    await page.keyboard.press('Meta+,');
    await compact.uncheck();
    await page.getByRole('switch',{name:'Reopen last project'}).uncheck();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.workspace.compact').count(),0);

    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1050,710));
    assert.equal(await page.getByRole('button',{name:/metrics/i,includeHidden:true}).count(),0);
    for(const space of ['Studio','Community','Project checks','Models']){
      await page.locator('.rail').getByRole('button',{name:space,exact:true}).click();
      await page.locator('.rail button[aria-current="page"][aria-label="'+space+'"]').waitFor();
      assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    }
    await single();
    if(process.env.PD_LIVE_RELOGIN==='1'){
      await page.keyboard.press('Meta+,');
      await button('Stop studio…').click();
      await signedOut();
      console.log('Use the same Google account to resume.');
      await signIn();
      assert.equal(await page.getByLabel('Project',{exact:true}).inputValue(),'workshop');
      assert.equal(await page.locator('.workspace.compact').count(),0);
      console.log('PASS · Stop requires a fresh sign-in and preserves preferences');
    }
    await button('Account menu').click();
    await button('Sign out').click();
    await signedOut();
    assert(!fs.existsSync(saved));
    assert.deepEqual(errors,[]);
    console.log('PASS · Real login, account'+(admin?' and directory':'')+', project registration, draft continuity, preferences, navigation and sign-out');
  } finally {
    await app.close();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
smoke().catch(error=>{console.error(error);process.exitCode=1;});
