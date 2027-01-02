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
  // Windows Server uses software WebGL. Keep normal actionability and input
  // checks, allowing time for shader compilation, animation frames and screenshots.
  const windowsRunner=process.platform==='win32'&&process.env.GITHUB_ACTIONS==='true';
  page.setDefaultTimeout(windowsRunner?60000:9000);
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=page.getByRole('dialog',{name:/Start a playable game|Cloud Pavilion/});
  const score=panel.locator('.score');
  const game=panel.locator('canvas');
  try{
    await page.goto(pathToFileURL('dist/preview/index.html').href);
    for(const [width,height] of [[1050,710],[390,844]]){
      await page.setViewportSize({width,height});
      await button('New project').click();
      await button(/Start a game/).click();
      const name=panel.getByPlaceholder('Name your game');
      assert.equal(await name.inputValue(),'');
      await name.fill('Unfinished');
      if(width===1050){
        for(const [type,first,second] of [
          ['depth','vault','tide'],['puzzle','prism','burrow'],['strategy','corsair','batter'],['survival','kindle','trench']
        ]){
          await panel.getByRole('combobox',{name:/Game type/}).selectOption(type);
          const variant=panel.getByRole('combobox',{name:/Starter/});
          assert.equal(await variant.inputValue(),first);
          assert.equal(await variant.locator('option').count(),type==='survival'?3:2);
          await variant.selectOption(second);
          const undo=panel.getByRole('button',{name:'Undo last change'});
          await undo.click();
          await undo.waitFor({state:'hidden'});
          assert.equal(await variant.inputValue(),first);
          assert.equal(await panel.locator('input[type=range]').count(),type==='survival'||type==='depth'?2:1);
        }
        await panel.getByRole('combobox',{name:/Game type/}).selectOption('adventure');
        await panel.getByRole('combobox',{name:/Starter/}).waitFor({state:'detached'});
      }
      await button('Copper canyon').click();
      await panel.getByText(/Preview only.*Save game/).waitFor();
      assert.equal(await panel.getByText(/Saved on this device/).count(),0);
      await page.keyboard.press('Escape');
      const confirm=page.getByRole('dialog',{name:'Keep this draft?'});
      await confirm.waitFor();
      assert(await button('Keep editing').evaluate(el=>el===document.activeElement));
      assert(await confirm.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/discard-'+width+'.png'});
      await page.keyboard.press('Enter');
      await confirm.waitFor({state:'hidden'});
      assert.equal(await name.inputValue(),'Unfinished');
      assert.equal(await button('Copper canyon').getAttribute('aria-pressed'),'true');
      await button('Close game preview').click();
      await confirm.waitFor();
      await page.keyboard.press('Escape');
      await confirm.waitFor({state:'hidden'});
      assert.equal(await name.inputValue(),'Unfinished');
      await button('Close game preview').click();
      await button('Discard draft').click();
      await panel.waitFor({state:'hidden'});
      assert.equal(await page.getByRole('option',{name:'Unfinished'}).count(),0);
    }
    await page.setViewportSize({width:1360,height:900});
    await button('New project').click();
    await button(/Start a game/).click();
    await button('Design history').click();
    await panel.getByText('Save a foundation to keep its assets here.').waitFor();
    await button('Back to preview').click();
    await panel.getByPlaceholder('Name your game').fill('Cloud Pavilion');
    await score.filter({hasText:'Select Play preview'}).waitFor();
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/project.png'});
    await button('Save game').click();
    await button('Download Godot ZIP').waitFor();
    await panel.getByText(/Saved on this device/).waitFor();
    await button('Copper canyon').click();
    await panel.getByText(/Unsaved changes/).waitFor();
    await button('Close game preview').click();
    await button('Keep editing').click();
    assert.equal(await button('Copper canyon').getAttribute('aria-pressed'),'true');
    for(const mode of ['adventure','rpg','sim','platform','shooter']){
      await panel.locator('select').selectOption(mode);
      await game.click();
      await page.keyboard.down(mode==='platform'?'d':'w');
      await page.waitForTimeout(230);
      await page.keyboard.up(mode==='platform'?'d':'w');
      if(mode==='shooter'){
        await page.keyboard.press('Space');
        await score.filter({hasText:'1 / 5'}).waitFor();
        const original=await game.elementHandle();
        for(const [style,width] of [['8-bit style',320],['Undo last change',960]]){
          await button(style).click();
          await page.waitForFunction(w=>document.querySelector('pd-foundation canvas')?.width===w,width);
          assert(await original.evaluate(el=>el.isConnected),'A style change replaced the running game');
          assert.match(await score.innerText(),/1 \/ 5/);
        }
      }
      if(process.env.SHOTS)await panel.screenshot({path:process.env.SHOTS+'/'+mode+'.png'});
    }
    await panel.locator('textarea').fill('Snow, 7 targets, faster and 35 seconds');
    await button('Try locally · free').click();
    await page.getByText(/Copper preview · .*Frost peak.*speed 5 → 6.*→ 7 objectives.*→ 35 seconds/).waitFor();
    await button('Drone').click();
    await button('Save changes').click();
    await button('Saved').waitFor();
    const download=page.waitForEvent('download');
    await button('Download Godot ZIP').click();
    const data=unzipSync(readFileSync(await (await download).path()));
    const manifest=JSON.parse(new TextDecoder().decode(data['foundation.json']));
    assert.equal(manifest.recipe.mode,'shooter');
    assert.equal(manifest.slots[2].model,'Drone');
    assert.equal(manifest.recipe.seconds,35);
    await panel.locator('summary').filter({hasText:'saved assets'}).click();
    const clip=page.waitForEvent('download');
    await button('pickup.wav').click();
    assert.deepEqual(readFileSync(await (await clip).path()),Buffer.from(data['sounds/pickup.wav']));
    await button('8-bit style').click();
    await panel.getByRole('button',{name:'8-bit style',pressed:true}).waitFor();
    await button('Undo last change').click();
    await button('Undo last change').waitFor({state:'hidden'});
    assert.equal(await button('Modern').getAttribute('aria-pressed'),'true','undo must restore a recipe without pixel');
    await button('8-bit style').click();
    await button('Design history').click();
    await panel.locator('.kitlist button').first().waitFor();
    assert.equal(await panel.locator('.kitlist button').count(),2);
    await panel.locator('.kitlist button').first().click();
    await panel.getByText(/Loaded Cloud Pavilion as a preview/).waitFor();
    assert.equal(await button('Modern').getAttribute('aria-pressed'),'true','saved kit must replace the pixel flag');
    await button('Close game preview').click();
    await page.getByRole('heading',{name:'pilot.glb'}).waitFor();
    await page.reload();
    const resume=button('Continue Cloud Pavilion');
    await resume.waitFor();
    await resume.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button',{name:'Drone',exact:true,pressed:true}).waitFor();
    await button('Close game preview').click();
    await resume.waitFor();
    assert(await resume.evaluate(el=>el===document.activeElement),'Closing returns focus to Home');
    await button('Open project').click();
    await button('Open Cloud Pavilion').click();
    await button('Play & edit game').click();
    await page.getByRole('button',{name:'Drone',exact:true,pressed:true}).waitFor();
    await page.setViewportSize({width:390,height:844});
    assert(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    if(process.env.SHOTS)await panel.screenshot({path:process.env.SHOTS+'/small.png'});
    await button('Download Godot ZIP').waitFor();
    await button('Close game preview').click();
    await page.setViewportSize({width:1350,height:900});
    await button('Community').click();
    await require('./community-games.cjs')(page);
    await button('Library').click();
    await button('Frost peak').click();
    const getPart=page.waitForEvent('download');
    await page.locator('.kits .card').filter({hasText:'Drone'}).click();
    const shared=await getPart;
    assert.equal(shared.suggestedFilename(),'pd-v2-snow-drone.glb');
    assert.deepEqual(readFileSync(await shared.path()),Buffer.from(data['assets/objective.glb']));
    const community=page.locator('pd-community');
    await community.locator('.kits img').first().waitFor();
    await community.locator('.scroll').evaluate(el=>el.scrollTo(0,0));
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/community.png'});
    await button('Try Drone in foundation').click();
    await panel.getByText('Cloud Pavilion',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Drone',exact:true,pressed:true}).waitFor();
    await button('Close game preview').click();
    await button('Try Fox in foundation').click();
    assert.equal(await panel.locator('select').inputValue(),'platform');
    await page.getByRole('button',{name:'Fox',exact:true,pressed:true}).waitFor();
    await button('Close game preview').click();
    await community.getByRole('button',{name:'Sound',exact:true}).click();
    await community.locator('audio').first().evaluate(a=>a.play());
    const wav=page.waitForEvent('download');
    await button('Download Pickup').click();
    assert.deepEqual(readFileSync(await (await wav).path()),Buffer.from(data['sounds/pickup.wav']));
    assert.deepEqual(errors,[]);
    console.log('PASS · draft protection, nine modes, nine illustrated variants, shooter hit, local edit, fit, project export, reload and narrow panel');
  }catch(e){
    console.log(errors);
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/failure.png',timeout:15000})
      .catch(err=>console.warn('Failure screenshot unavailable:',err.message.slice(0,100)));
    throw e;
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
