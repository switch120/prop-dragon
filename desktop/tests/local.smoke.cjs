// Run after package:local with the standard app closed and Playwright available.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {_electron}=require('playwright');
const asar=require('@electron/asar');
const root=join(__dirname,'../out/Prop Dragon Local-darwin-arm64/Prop Dragon Local.app/Contents');
async function smoke(){
  const files=asar.listPackage(join(root,'Resources/app.asar'));
  for(const name of ['auth.cjs','browser-login.cjs','identity.json','session-store.cjs','installation.cjs'])
    assert(!files.includes('/'+name));
  const profile=fs.mkdtempSync('/private/tmp/pd-source-');
  const app=await _electron.launch({executablePath:join(root,'MacOS/Prop Dragon Local'),args:['--user-data-dir='+profile]});
  try{
    const page=await app.firstWindow();
    await page.locator('.workspace').waitFor({timeout:45000});
    assert.equal(page.url(),'http://127.0.0.1:19150/');
    const keys=await page.evaluate(()=>Object.keys(window.dragon));
    assert(keys.includes('add')&&keys.includes('render')&&keys.includes('provider'));
    for(const name of ['cloud','member','usage','members','testRefill','generation','signOut'])assert(!keys.includes(name));
    assert.equal(await page.locator('gam-metrics').count(),0);
    assert.equal(await page.getByRole('button',{name:'Usage',exact:true}).count(),0);
    assert.equal(await page.getByLabel('Project',{exact:true}).inputValue(),'workshop');
    const button=name=>page.getByRole('button',{name,exact:true});
    const group=page.getByLabel('Project',{exact:true});
    assert.equal(await button('Linked folders').getAttribute('aria-expanded'),'false');
    await button('New project').click();
    await page.getByLabel('Project name',{exact:true}).fill('Sandbox');
    await button('Create project').click();
    await page.locator('.switch span').filter({hasText:'Sandbox'}).waitFor();
    const id=await group.inputValue();
    for(const name of ['Pier','Water']){
      const game=join(profile,name);
      fs.mkdirSync(game);
      fs.writeFileSync(join(game,'project.godot'),'config_version=5\n[application]\nconfig/name="'+name+'"\n');
      await app.evaluate(({dialog},folder)=>{
        dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});
        dialog.showMessageBox=async(_win,opts)=>({response:opts.buttons?.[1]==='Add folder'?1:0});
      },game);
      await button('Register project folder').click();
      await page.locator('.source-row').filter({hasText:name}).waitFor({timeout:60000});
    }
    assert.equal(await group.locator('option').count(),2);
    await page.locator('.source-row').filter({hasText:'Water'}).click();
    await page.locator('.source-row[aria-pressed=true]').filter({hasText:'Water'}).waitFor();
    await page.reload();
    await page.locator('.source-row[aria-pressed=true]').filter({hasText:'Water'}).waitFor();
    assert.equal(await group.inputValue(),id);
    await button('Linked folders').click();
    assert.equal(await page.locator('.source-row').filter({hasText:'Prop Dragon'}).count(),0);
    const synced=join(profile,'Drive');
    fs.mkdirSync(synced);
    fs.copyFileSync(join(root,'Resources/studio/samples/rig.glb'),join(synced,'Signal.glb'));
    async function linkFolder(folder){
      await button('Link a folder').click();
      const picker=page.waitForEvent('filechooser');
      await button('Choose synced folder').click();
      await (await picker).setFiles(folder);
    }
    await linkFolder(synced);
    await page.getByRole('heading',{name:'Signal.glb'}).waitFor();
    await button('Play animation').waitFor();
    await button('Rigging').click();
    await page.locator('.art-actions').getByText('Textures',{exact:true}).click();
    await page.locator('.art-actions button[aria-pressed=false]').waitFor();
    // Read a mixed provider snapshot into Studio without touching its originals.
    const mixed=join(profile,'Mixed');
    fs.mkdirSync(mixed);
    const plan=JSON.stringify({format:'rig-plan/1',body:'Biped',title:'Test rig',notes:'Check knee',
      joints:[{name:'Root',x:.5,y:.5,parent:-1}]});
    fs.writeFileSync(join(mixed,'rig-plan.json'),plan);
    fs.copyFileSync(join(synced,'Signal.glb'),join(mixed,'Signal.glb'));
    await linkFolder(mixed);
    const panel=page.locator('.cloud-panel[open]');
    await panel.locator('.cloud-entry').filter({hasText:'rig-plan.json'}).click();
    await panel.locator('pd-motion-drawing circle').waitFor();
    assert.equal(await button('Import to Prop Dragon').count(),0);
    await button('Import to Studio').click();
    await page.getByLabel('Joint name').waitFor();
    assert.equal(await page.getByLabel('Direction',{exact:true}).inputValue(),'Check knee');
    assert.equal(fs.readFileSync(join(mixed,'rig-plan.json'),'utf8'),plan);
    const motion={format:'perform/1',duration:1,direction:[{phase:'Before',text:'Pivot'}],
      tracks:[{bone:'Arm',axis:'x',keys:[{time:0,degrees:0},{time:1,degrees:30}]}]};
    await page.locator('.studio-tabs input[type=file]').setInputFiles({
      name:'performance.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(motion))});
    await button('Import to Studio').click();
    await button('Play motion').waitFor();
    assert.equal(await page.getByLabel('Direction',{exact:true}).inputValue(),'Pivot');
    console.log('PASS · Mixed provider folder, editable rig and motion in Local with no cloud writes');
    await page.keyboard.press('Meta+,');
    await page.locator('pd-settings .provider select').selectOption('codex',{timeout:5000});
    await page.getByText(/Quit and reopen the app/).waitFor({timeout:5000});
    assert.equal(JSON.parse(fs.readFileSync(join(profile,'native/settings.json'))).chatProvider,'codex');
    assert(!fs.existsSync(join(profile,'native/member-id')));
    console.log('PASS · Self-hosted sample, no identity files or account IPC, local provider selection');
  }finally{await app.close();}
}
smoke().catch(e=>{console.error(e.message.slice(0,280));process.exitCode=1;});
