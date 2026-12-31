'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {_electron}=require('playwright');
const base=path.resolve(__dirname,'..');
// Keep the ordinary Desktop listener out of the test, even on an occupied Mac.
const studio='http://127.0.0.1:19732/';
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const localTitle='Sky Orchard Local';
const note='Orchard A · close-up test';
async function until(read,description,ms=20000){
  const end=Date.now()+ms;
  do{
    const value=await read();
    if(value)return value;
    await delay(100);
  }while(Date.now()<end);
  console.error('Native timeout waiting for',description);
  throw Error('Timeout waiting for '+description);
}
function nativePilot({env,browser,shot,friction,title,stripeTest}){
  const root=fs.mkdtempSync('/private/tmp/pd-beta-');
  const dir=path.join(root,'desktop'),profile=path.join(root,'profile');
  const [maker,neighbor,outsider]=env.actors;
  const save=(file,value)=>fs.writeFileSync(path.join(root,file),JSON.stringify(value),{mode:0o600});
  const errors=[];
  let app,page,callback;
  function prepare(){
    fs.mkdirSync(dir);
    fs.mkdirSync(profile,{mode:0o700});
    for(const file of fs.readdirSync(base)){
      if(/\.(cjs|css|js|svg|html)$/.test(file))fs.copyFileSync(path.join(base,file),path.join(dir,file));
    }
    fs.copyFileSync(path.join(__dirname,'beta-fixture.cjs'),path.join(dir,'fixture.cjs'));
    for(const name of ['main.cjs','native.cjs','preload.cjs','fixture.cjs']){
      const target=path.join(dir,name),src=fs.readFileSync(target,'utf8');
      assert(src.includes('19150'),'Inspect the fixture listener in '+name);
      fs.writeFileSync(target,src.replaceAll('19150',new URL(studio).port));
    }
    for(const ref of ['node_modules','desktop/node_modules','dist','workers','shared'])
      fs.symlinkSync(path.resolve(ref),path.join(root,ref),'dir');
    fs.cpSync(process.env.SAMPLES,path.join(root,'samples'),{recursive:true});
    const silence=Buffer.from('524946462400000057415645666d74201000000001000100401f0000803e0000020010006461746100000000','hex');
    const wav=Buffer.concat([silence,Buffer.alloc(1600)]);
    wav.writeUInt32LE(wav.length-8,4);
    wav.writeUInt32LE(wav.length-44,40);
    fs.writeFileSync(path.join(root,'samples','silence.wav'),wav);
    const config=require('../identity.example.json');
    save('desktop/identity.json',{...config,communityUrl:config.apiUrl});
    save('desktop/package.json',{...require('../package.json'),main:'fixture.cjs'});
    save('package.json',{private:true});
  }
  async function data(actor){
    if(actor===outsider)return {member:actor,denied:'invitation_required'};
    const workspace=await env.request(actor,{op:'workspace'});
    const usage=await env.request(actor,undefined,true);
    assert.equal(workspace.status,200);
    assert.equal(usage.status,200);
    return {workspace:workspace.json,meter:usage.json,member:{...actor,plan:usage.json.plan,
      role:'member',status:'active',marketingOptIn:false,createdAt:'',lastSeenAt:''}};
  }
  async function update(actor=maker){
    await app.evaluate((_,data)=>{global.beta.data=data;},await data(actor));
  }
  async function start(){
    save('actor.json',await data(maker));
    app=await _electron.launch({executablePath:require('../node_modules/electron'),cwd:root,
      args:[dir,'--user-data-dir='+profile,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--enable-unsafe-swiftshader'],
      env:{HOME:root,PATH:'/usr/bin:/bin',TMPDIR:'/private/tmp',LANG:'en_US.UTF-8'}});
    app.on('window',win=>win.on('pageerror',err=>errors.push(err.name)));
    page=await app.firstWindow();
    page.setDefaultTimeout(15000);
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
  }
  async function stop(){
    if(!app)return;
    const current=app;
    try{errors.push(...await current.evaluate(()=>global.beta.unexpected));}
    finally{
      // Desktop can decline a quit while swapping windows. Retry only for
      // the exact disposable child we launched, after its normal grace period.
      const child=current.process();
      const retry=setTimeout(()=>child.kill('SIGTERM'),15000);
      try{await current.close();}finally{clearTimeout(retry);app=null;}
      assert.equal(child.signalCode,null,'Desktop did not quit normally');
    }
  }
  const external=()=>until(()=>app.evaluate(()=>global.beta.external.shift()),'external link',5000);
  // The fixture window stays hidden. Exercise the real Electron listeners
  // without taking focus from the operator or clicking Refresh.
  async function leaveForPlans(){
    await page.getByRole('link',{name:/Open plans in Web Studio/}).click();
    const href=await external();
    assert.equal(href,'https://propdragon.app/studio#plans');
    await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].emit('blur');});
    return href;
  }
  async function returnToDesktop(plan,{delayed=false,quotaOffline=false}={}){
    if(!delayed)await update();
    await app.evaluate(({BrowserWindow},unavailable)=>{
      global.beta.quotaOffline=unavailable;
      global.beta.usageReads=[];
      BrowserWindow.getAllWindows()[0].emit('focus');
    },quotaOffline);
    const reads=()=>app.evaluate(()=>global.beta.usageReads);
    const first=await until(async()=>(await reads())[0],'automatic usage read on focus',5000);
    assert.equal(first,delayed?'Community':plan);
    if(delayed){
      // Publish the paid snapshot only after the first request saw the old plan.
      await page.getByText('Community plan',{exact:true}).waitFor();
      await update();
    }
    await page.getByText(plan+' plan',{exact:true}).waitFor();
    if(plan!=='Community'){
      await page.getByText(plan+' is active. Your credits are up to date.',{exact:true}).waitFor();
      // Desktop knows the tier, but only Web billing knows the chosen interval.
      await page.getByText(/Check your billing period in Web Studio/).waitFor();
      await page.locator('pd-membership .active').getByText('Monthly option',{exact:true}).waitFor();
    }
    await page.locator('.usage[aria-busy="false"]').waitFor();
    assert((await reads()).includes(plan),'Desktop must read the confirmed plan');
    console.log('Native · automatic usage on return',plan,delayed?'after delayed settlement':'on first read');
  }
  async function checkCapacity(limit,{retry=false}={}){
    await button(page,'Close settings').click();
    await button(page,'Account menu').click();
    const plan=limit===10?'Creator':'Workshop';
    await button(page,'Manage account').getByText(plan,{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await button(page,'New project').click();
    const dialog=page.getByRole('dialog',{name:'New project'});
    if(retry){
      await button(dialog,'Retry cloud limit').waitFor();
      assert.equal(await button(dialog,'View plans').count(),0);
      assert(await button(dialog,'Cloud').isDisabled());
      assert(await button(dialog,'Local').isEnabled());
      await app.evaluate(()=>{global.beta.quotaOffline=false;});
      await button(dialog,'Retry cloud limit').click();
    }
    await dialog.getByText('2 cloud projects · '+limit+' included',{exact:true}).waitFor();
    assert(await button(dialog,'Cloud').isEnabled());
    console.log('Native · confirmed cloud capacity',limit,retry?'after workspace recovery':'after automatic refresh');
    await page.keyboard.press('Escape');
    await button(page.getByRole('navigation',{name:'Workspace'}),'Usage').click();
  }
  const login=()=>button(page,'Sign in to Prop Dragon');
  async function ready(){
    // The prior page can disappear mid-query when Electron replaces a member partition.
    page=await until(()=>app.windows().find(p=>!p.isClosed()&&p.url()===studio),'connected window',50000);
    page.setDefaultTimeout(15000);
    await page.locator('.workspace').waitFor();
    assert.equal(app.windows().length,1);
    assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
    assert.equal(await page.evaluate(()=>typeof window.dragon?.usage),'function');
  }
  async function signIn(actor,remember){
    await login().waitFor();
    await page.getByText(/newest code within 3 minutes/).waitFor();
    await page.getByText(/Try another way → Password/).waitFor();
    await update(actor);
    await page.getByRole('checkbox').setChecked(remember);
    await login().click();
    try{
      await page.getByText(/Finish in your browser within 5 minutes/).waitFor();
    }catch(error){
      await shot(page,'native-signin-failure');
      throw error;
    }
    await page.getByRole('status').filter({hasText:/within 3 minutes.*cancel here/}).waitFor();
    const url=await external();
    assert.equal(new URL(url).origin,'http://localhost:42173');
    await callback.goto(url,{timeout:15000});
    const denied=actor===outsider;
    await callback.getByRole('heading',{name:denied?'Sign-in didn’t finish':'You’re signed in'}).waitFor();
    assert.equal(callback.url(),'http://localhost:42173/callback');
    if(denied){
      await page.getByText(/This beta is invite-only/).waitFor();
      assert(!fs.existsSync(path.join(profile,'native')));
    }else{
      await ready();
      assert.equal(fs.existsSync(path.join(root,'remembered')),remember);
    }
  }
  async function signOut(){
    await button(page,'Account menu').click();
    await app.evaluate(()=>{global.beta.delayRemoval=true;});
    await button(page,'Sign out').click();
    await login().waitFor();
    assert.equal(await app.evaluate(()=>global.beta.delayRemoval),false,'Login appeared before account cleanup');
    assert.equal(await page.evaluate(()=>typeof window.dragon),'undefined');
    await until(()=>!fs.existsSync(path.join(root,'remembered')),'remembered account removal');
    await until(async()=>{
      try{
        const result=await fetch(studio,{redirect:'error',headers:{connection:'close'},signal:AbortSignal.timeout(1500)});
        await result.body.cancel();
      }catch(e){if(e.cause?.code==='ECONNREFUSED')return true;if(e.cause?.code!=='ECONNRESET')throw e;}
    },'local API shutdown');
    console.log('Native · sign-out closed access to the local service');
  }
  const projects=()=>page.getByLabel('Project',{exact:true}).locator('option');
  const selected=name=>page.locator('.switch span').filter({hasText:name}).waitFor();
  async function localAssets(create){
    await button(page,'Manage asset library').click();
    const panel=page.getByRole('region',{name:'Asset library'});
    await panel.getByText('Local · '+localTitle,{exact:true}).waitFor();
    if(create){
      const picker=page.waitForEvent('filechooser');
      page.once('dialog',d=>d.accept());
      await button(panel,'Import files').click();
      await (await picker).setFiles(['rig.glb','silence.wav'].map(name=>path.join(root,'samples',name)));
    }
    const entries=panel.locator('.entry');
    await entries.filter({hasText:'silence.wav'}).click();
    await button(panel,'Play sound').waitFor();
    if(create){
      const duplicate=page.waitForEvent('filechooser');
      await button(panel,'Import files').click();
      await (await duplicate).setFiles(path.join(root,'samples','silence.wav'));
      await button(panel,'Use existing').click();
      await panel.getByText('Kept the existing copy and its tags.').waitFor();
    }
    await entries.filter({hasText:'rig.glb'}).click();
    await panel.getByRole('heading',{name:'rig.glb'}).waitFor();
    assert.equal(await entries.count(),2);
    assert.equal(await entries.filter({hasText:'Local copy'}).count(),2);
    const field=panel.getByLabel('Notes for Copper');
    if(create){
      await field.fill(note);
      assert.equal(await field.inputValue(),note);
      await button(panel,'Save details').click();
      await panel.getByText('Details saved.').waitFor();
      await shot(page,'native-saved');
      if(await field.inputValue()!==note){
        friction.push('Asset note disappeared after Details saved');
        await entries.filter({hasText:'silence.wav'}).click();
        await entries.filter({hasText:'rig.glb'}).click();
      }
    }
    if(!create)await shot(page,'native-local-assets');
    assert.equal(await field.inputValue(),note);
    console.log('Native · local GLB, WAV and model note',create?'saved':'reopened');
    await button(panel,'Close asset library').click();
    if(create){
      await button(page,'Play silence.wav').click({trial:true});
    }
  }
  async function reopen(first){
    const picker=page.getByLabel('Project',{exact:true});
    await projects().filter({hasText:localTitle}).waitFor({state:'attached'});
    const names=await projects().allTextContents();
    assert(names.includes(title)&&names.includes(localTitle));
    if(first)await shot(page,'native-return');
    await button(page,'Open project').click();
    const list=page.getByRole('dialog',{name:'Open project'});
    await button(list,'Open '+title).waitFor();
    await button(list,'Open '+localTitle).waitFor();
    if(first)await shot(page,'native-project-list');
    await page.keyboard.press('Escape');
    if((await picker.locator('option:checked').textContent())!==localTitle){
      if(first)friction.push('Desktop restart requires reselecting the last local project');
      await picker.selectOption({label:localTitle});
    }
    await selected(localTitle);
  }
  async function begin(){
    prepare();
    callback=await browser.newPage({serviceWorkers:'block'});
    callback.setDefaultTimeout(10000);
    await callback.route('**/*',route=>new URL(route.request().url()).origin==='http://localhost:42173'?
      route.continue():route.abort());
    await start();
    await login().waitFor();
    if(/Google sign-in/.test(await page.getByRole('status').innerText()))friction.push('Desktop advertises only Google before email login');
    await login().click();
    await external();
    await button(page,'Cancel sign-in').click();
    await page.getByText('Sign-in cancelled.').waitFor();
    await signIn(outsider,false);
    console.log('Native · sign-in cancelled, then uninvited callback refused before database creation');
    await signIn(maker,true);
    await button(page,'Community').click();
    await app.evaluate(({BrowserWindow})=>{
      const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('http://127.0.0.1:19732'));
      global.receipts={};
      global.testDownload=(event,item)=>{
        const name=item.getFilename();
        const filename=global.saveTarget;
        if(!filename||name!==global.expect){event.preventDefault();return}
        item.setSavePath(filename);
        item.once('done',(_,state)=>{global.receipts[filename]=state});
      };
      win.webContents.session.on('will-download',global.testDownload);
    });
    // The disposable shell never shows its window. Emulate focus so the
    // preview runs normally without taking focus from the operator.
    const focus=await page.context().newCDPSession(page);
    await focus.send('Emulation.setFocusEmulationEnabled',{enabled:true});
    let seq=0;
    await require('../../preview/community-games.cjs')(page,async (control,name)=>{
      const dest=path.join(root,'transfer-'+(++seq));
      await app.evaluate((_,[dest,name])=>{global.saveTarget=dest;global.expect=name},[dest,name]);
      await control.click();
      const status=await until(()=>app.evaluate((_,dest)=>global.receipts[dest],dest),'download '+name);
      assert.equal(status,'completed');return fs.readFileSync(dest);
    });
    await focus.detach();
    await app.evaluate(({BrowserWindow})=>{
      const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('http://127.0.0.1:19732'));
      win.webContents.session.off('will-download',global.testDownload);
    });
    await button(page,'Models').click();

    await projects().filter({hasText:title}).first().waitFor({state:'attached'});
    await button(page,'New project').click();
    const limit=page.getByRole('region',{name:'Cloud project limit'});
    await limit.getByText('Creator includes 10 cloud projects.').waitFor();
    const availability=stripeTest?/Sandbox only/:/Paid upgrades are paused/;
    await limit.getByText(availability).waitFor();
    await shot(page,'native-project-limit');
    await button(limit,'View plans').click();
    await button(page,'Hide plans').waitFor();
    assert.equal(await button(page,'Choose Creator').count(),0);
    await button(page,'Hide plans').click();
    await button(page,'Close settings').click();
    await button(page,'New project').click();
    await page.getByText('You can still create a local project on this Mac.').waitFor();
    assert(await button(page,'Cloud').isDisabled());
    assert.equal(await button(page,'Local').getAttribute('aria-pressed'),'true');
    // Exercise the default directly. An extra click could hide a bad default.
    await page.getByLabel('Project name',{exact:true}).fill(localTitle);
    await button(page,'Create project').click();
    await selected(localTitle);
    await localAssets(true);
    await button(page,'Account menu').click();
    await button(page,/^App settings/).click();
    const restore=page.getByRole('switch',{name:'Reopen last project'});
    assert(await restore.isChecked());
    await shot(page,'native-preference');
    await page.keyboard.press('Escape');
    await stop();
    await start();
    await ready();
    await reopen(true);
    await localAssets(false);
    assert.equal(await app.evaluate(()=>global.beta.external.length),0);
    console.log('Native · verified callback, created local project, quit and resumed in the same test profile');
    await shot(page,'native-reopened');
    await page.locator('.lib-base').filter({hasText:/2 of 2 assets/}).waitFor();
    assert(!await page.getByText('Library empty',{exact:true}).isVisible());
    await page.getByText('Select an asset to preview',{exact:true}).waitFor();
    await button(page,'Report a bug').click();
    await page.getByLabel('What went wrong?').fill('Synthetic desktop preview froze.');
    await button(page,'Preview report').click();
    await button(page,'Send report').click();
    await page.getByText('PD-123456789ABC').waitFor();
    await shot(page,'native-receipt');
    await button(page.getByRole('dialog',{name:'Report received'}),'Done').click();
    console.log('Native · Desktop report receipt through the installed bridge contract');
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1050,710));
    await button(page.getByRole('navigation',{name:'Workspace'}),'Usage').click();
    const address=page.locator('pd-membership').getByText(maker.email,{exact:true});
    assert.equal(await address.count(),0);
    await page.locator('pd-membership').getByRole('status').filter({hasText:availability}).waitFor();
    await button(page,'Plans & upgrades').click();
    await address.waitFor();
    await page.locator('pd-membership').getByRole('status').filter({hasText:availability}).waitFor();
    const link=page.getByRole('link',{name:/Open plans in Web Studio/});
    await link.waitFor();
    assert(await link.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}));
    await shot(page,'native-usage');
    await button(page,'Annual · 2 months free').click();
    await page.getByText('$190 billed yearly',{exact:true}).waitFor();
    await link.click();
    assert.equal(await external(),'https://propdragon.app/studio#plans-annual');
    await button(page,'Monthly').click();
    await page.getByText('Billed monthly',{exact:true}).first().waitFor();
    const href=await leaveForPlans();
    assert.equal(app.windows().length,1);
    console.log('Native · Desktop link passed the plans URL to the intercepted system shell');
    return {mac:page,href};
  }
  async function finish(){
    await page.keyboard.press('Escape');
    await signOut();
    await signIn(neighbor,false);
    await button(page,'Skip tour').click();
    await projects().first().waitFor({state:'attached'});
    assert(!(await projects().allTextContents()).some(name=>name.includes(title)));
    await button(page,'Open project').click();
    const list=page.getByRole('dialog',{name:'Open project'});
    assert(!(await list.innerText()).includes(title));
    await page.keyboard.press('Escape');
    await shot(page,'native-neighbor');
    await signOut();
    await signIn(maker,false);
    await reopen(false);
    await localAssets(false);
    await stop();
    await start();
    await login().waitFor();
    assert.equal(await page.locator('.workspace').count(),0);
    await stop();
    assert.deepEqual(errors,[]);
    console.log('Native · A → B → A, distinct local catalogs and window partitions, unchecked restart stayed signed out');
  }
  async function close(){
    await stop();
    fs.rmSync(root,{recursive:true,force:true});
  }
  return {begin,finish,close,leaveForPlans,returnToDesktop,checkCapacity,
    offline:flag=>app.evaluate((_,v)=>{global.beta.offline=v;},flag)};
}
module.exports={nativePilot};
