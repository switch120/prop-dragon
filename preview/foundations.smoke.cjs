// The actual bundled offline Studio. No account, credits, or remote game code.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const {readFileSync}=require('node:fs');
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1360,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,170));});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  page.setDefaultTimeout(9000);
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=page.locator('pd-foundation dialog');
  const score=panel.locator('.score');
  const game=panel.locator('canvas');
  try{
    await page.goto(pathToFileURL('dist/preview/index.html').href);
    await button('New project').click();
    await button(/Start a Godot foundation/).click();
    await panel.getByPlaceholder('Name your game').fill('Cloud Pavilion');
    await score.filter({hasText:'Click to play'}).waitFor();
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/project.png'});
    await button('Create foundation').click();
    await button('Download Godot ZIP').waitFor();
    for(const mode of ['adventure','rpg','sim','platform','shooter']){
      await panel.locator('select').selectOption(mode);
      await game.click();
      await page.keyboard.down(mode==='platform'?'d':'w');
      await page.waitForTimeout(230);
      await page.keyboard.up(mode==='platform'?'d':'w');
      if(mode==='shooter'){
        await page.keyboard.press('Space');
        await score.filter({hasText:'1 / 5'}).waitFor();
      }
      if(process.env.SHOTS)await panel.screenshot({path:process.env.SHOTS+'/'+mode+'.png'});
    }
    await panel.locator('textarea').fill('Snow, 7 targets, faster and 35 seconds');
    await button('Local commands').click();
    await page.getByText(/Copper preview · Frost peak · 6 speed · 7 objectives · 35 seconds/).waitFor();
    await button('Fit Drone').click();
    await button('Save changes').click();
    await button('Saved').waitFor();
    const download=page.waitForEvent('download');
    await button('Download Godot ZIP').click();
    const data=unzipSync(readFileSync(await (await download).path()));
    const manifest=JSON.parse(new TextDecoder().decode(data['foundation.json']));
    assert.equal(manifest.recipe.mode,'shooter');
    assert.equal(manifest.slots[2].model,'Drone');
    assert.equal(manifest.recipe.seconds,35);
    await panel.locator('summary').click();
    const clip=page.waitForEvent('download');
    await button('pickup.wav').click();
    assert.deepEqual(readFileSync(await (await clip).path()),Buffer.from(data['sounds/pickup.wav']));
    await button('Saved kits').click();
    await panel.locator('.kitlist button').first().waitFor();
    assert.equal(await panel.locator('.kitlist button').count(),2);
    await panel.locator('.kitlist button').first().click();
    await button('Close foundation').click();
    await page.getByRole('heading',{name:'pilot.glb'}).waitFor();
    await page.reload();
    await page.getByLabel('Project',{exact:true}).selectOption({label:'Cloud Pavilion'});
    await button('Play & edit foundation').click();
    await button('Restore Target').waitFor();
    await page.setViewportSize({width:390,height:844});
    assert(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    if(process.env.SHOTS)await panel.screenshot({path:process.env.SHOTS+'/small.png'});
    await button('Download Godot ZIP').waitFor();
    await button('Close foundation').click();
    await page.setViewportSize({width:1350,height:900});
    await button('Community').click();
    await button('Library').click();
    await button('Frost peak').click();
    const getPart=page.waitForEvent('download');
    await page.locator('.kits .card').filter({hasText:'Drone'}).click();
    const shared=await getPart;
    assert.equal(shared.suggestedFilename(),'pd-v1-snow-drone.glb');
    assert.deepEqual(readFileSync(await shared.path()),Buffer.from(data['assets/objective.glb']));
    const community=page.locator('pd-community');
    await community.locator('.kits img').first().waitFor();
    await community.locator('.scroll').evaluate(el=>el.scrollTo(0,0));
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/community.png'});
    await button('Try Drone in foundation').click();
    await panel.getByText('Cloud Pavilion',{exact:true}).waitFor();
    await button('Restore Target').waitFor();
    await button('Close foundation').click();
    await button('Try Fox in foundation').click();
    assert.equal(await panel.locator('select').inputValue(),'platform');
    await button('Restore Runner').waitFor();
    await button('Close foundation').click();
    await community.getByRole('button',{name:'Sound',exact:true}).click();
    await community.locator('audio').first().evaluate(a=>a.play());
    const wav=page.waitForEvent('download');
    await button('Download Pickup').click();
    assert.deepEqual(readFileSync(await (await wav).path()),Buffer.from(data['sounds/pickup.wav']));
    assert.deepEqual(errors,[]);
    console.log('PASS · five modes, shooter hit, local edit, fit, project export, reload and narrow panel');
  }catch(e){
    console.log(errors);
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/failure.png'});
    throw e;
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
