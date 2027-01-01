'use strict';
const assert=require('node:assert/strict');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');

// Start in Community > Games. Both the Web and Electron suites supply a ZIP reader.
module.exports=async function keyboard(page,download){
  const hub=page.locator('pd-community');
  const workspace=page.getByRole('navigation',{name:'Workspace'});
  const panel=page.locator('pd-foundation dialog[open]');
  const button=(area,name)=>area.getByRole('button',{name,exact:true});
  const get=name=>button(hub,name);
  // macOS WebKit navigates all controls with Option+Tab under its default keyboard settings.
  const option=page.context().browser()?.browserType().name()==='webkit'&&process.platform==='darwin';
  const press=key=>page.keyboard.press(option&&key.endsWith('Tab')?'Alt+'+key:key);
  const selected=async(genre,title)=>{
    await hub.getByRole('button',{name:genre,exact:true,pressed:true}).waitFor();
    assert.equal(await hub.locator('.shelf button[aria-pressed=true]').getAttribute('aria-label'),title);
    assert.equal(await hub.locator('.choice h3').textContent(),title);
    await hub.getByText('Assets from '+title,{exact:true}).waitFor();
  };
  const playFocused=async()=>{
    await hub.locator('.choice .start:focus').waitFor();
    assert(await get('Play').evaluate(el=>{
      const r=el.getBoundingClientRect(),s=el.closest('.scroll').getBoundingClientRect();
      return r.top>=s.top&&r.bottom<=s.bottom;
    }),'Play should be visible without scrolling');
  };

  // Search shortcuts do not start a game on focus or bypass the genre buttons.
  const titleSearch=hub.getByRole('searchbox',{name:'Search games by title, type or goal'});
  const shortcut=async(query,name)=>{
    await titleSearch.fill(query);
    await press('Tab');
    assert(await get(name).evaluate(el=>{
      const box=el.getBoundingClientRect();
      return el===document.activeElement&&getComputedStyle(el).outlineStyle!=='none'&&
        el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
    }),name+' should have visible keyboard focus');
    assert.equal(await hub.locator('.player canvas').count(),0);
  };
  await shortcut('crystals',/Collect crystals.*adventure/i);
  await press('Enter');
  await panel.locator('.score').filter({hasText:'0 / 5'}).waitFor();
  await press('Escape');
  await panel.waitFor({state:'hidden'});
  await titleSearch.focus();
  await shortcut('tadpole','Play Lilylight');
  await shortcut('missing title','Clear search');
  await press('Enter');
  assert.equal(await titleSearch.inputValue(),'');
  assert(await titleSearch.evaluate(el=>el===document.activeElement));
  await shortcut('Cloud','Jump to 2 results');
  await press('Enter');
  await hub.locator('.shelf button:first-child:focus').waitFor();
  await shortcut('Kindlefall','Play Kindlefall');
  await press('Tab');
  assert(await get('All 22').evaluate(el=>el===document.activeElement));
  await press('Shift+Tab');
  await press('Enter');
  await hub.locator('.player canvas[aria-label="Play Kindlefall"]:focus').waitFor();
  await press('Escape');
  await playFocused();
  await get('All 22').click();

  // Reproduce the old-card click in a single task, regardless of frame timing.
  await get('Adventure').click();
  await get('Sunspoke Rally').waitFor();
  await get('Shooter').evaluate(button=>{
    const old=button.closest('.games').querySelector('.shelf button[aria-label="Sunspoke Rally"]');
    button.click();
    old.click();
  });
  await selected('Shooter','Umbra Station');
  await get('Adventure').click();
  await selected('Adventure','Sunspoke Rally');
  await get('Shooter').focus();
  for(const key of ['Enter','Tab','Tab','Tab','Tab','Tab','Enter'])await press(key);
  await playFocused();
  await selected('Shooter','Umbra Station');
  await press('Enter');
  const canvas=hub.locator('.player canvas:focus');
  await canvas.waitFor();
  const hint=hub.locator('.play-help span');
  assert(await hint.isHidden());
  await press('Tab');
  assert(await hint.isVisible());
  await press('Shift+Tab');
  await canvas.waitFor();
  await press('Escape');
  await playFocused();
  await selected('Shooter','Umbra Station');
  for(const name of ['Customize a private copy','Download Godot ZIP']){
    await press('Tab');
    assert(await get(name).evaluate(el=>el===document.activeElement),name);
  }
  // Chromium may silently block a second detached synthetic download. Require
  // the actual control to expose a prepared file and a native retry link.
  async function direct(label,name,viaKeyboard=false){
    const control=get(label);
    await control.scrollIntoViewIfNeeded();
    await control.and(hub.locator('a[href^="blob:"][download]')).waitFor();
    assert.equal(await control.getAttribute('download'),name);
    const bytes=await download(viaKeyboard?{click:()=>press('Enter')}:control,name);
    const retry=hub.getByRole('link',{name,exact:true});
    await retry.waitFor();
    assert.equal(await retry.getAttribute('href'),await control.getAttribute('href'));
    assert.equal(await retry.getAttribute('download'),name);
    return bytes;
  }
  if(download){
    const files=unzipSync(await direct('Download Godot ZIP','Umbra Station.zip'));
    const prop=await direct('Download Satellite','pd-v2-dusk-satellite.glb');
    assert.deepEqual(prop,Buffer.from(files['assets/scenery.glb']));
    const name='pd-v2-dusk-satellite.glb';
    const retry=hub.getByRole('link',{name,exact:true});
    assert.deepEqual(await download(retry,name),prop);
    await get('Dismiss download message').click();
    await retry.waitFor({state:'detached'});
    const {recipe}=JSON.parse(new TextDecoder().decode(files['foundation.json']));
    assert.equal(recipe.mode,'shooter');
    assert.equal(recipe.scenario,'umbra');
  }
  await get('Play').click();
  await canvas.waitFor();
  await get('Stop').click();
  await playFocused();
  await get('Survival').click();
  await get('Midnight Trench').click();
  await playFocused();
  await press('Tab');
  await press('Enter');
  assert.equal(await panel.getByPlaceholder('Name your game').inputValue(),'Midnight Trench remix');
  // Activating a download must not strand keyboard users outside the open dialog.
  const zip=button(panel,'Download Godot ZIP');
  if(download){
    await zip.focus();
    await download({click:()=>press('Enter')},'Midnight_Trench_remix-Godot.zip');
    await panel.getByText(/Download started/).waitFor();
    assert(await zip.evaluate(el=>document.activeElement===el),'Keep focus on the editor ZIP button');
  }
  await press('Escape');
  await panel.waitFor({state:'hidden'});
  await selected('Survival','Midnight Trench');
  await button(workspace,'Models').click();
  await hub.waitFor({state:'detached'});
  await button(workspace,'Community').click();
  await selected('Survival','Midnight Trench');
  // The full shelf is inserted again. Firefox can decode the covers after Play receives focus.
  const back=get('Back to Model catalog');
  assert.equal(await back.count(),0);
  await get('Model catalog').click();
  const search=hub.getByRole('searchbox',{name:'Search Community'});
  await search.fill('Sentry');
  const sentry=download&&await direct('Download Sentry','pd-v2-dusk-sentry.glb');
  await get('Open Umbra Station').click();
  await selected('All 22','Umbra Station');
  await hub.locator('.shelf img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
  await playFocused();
  await press('Tab');
  await press('Tab');
  assert(await get('Download Godot ZIP').evaluate(el=>el===document.activeElement));
  if(sentry){
    const files=unzipSync(await direct('Download Godot ZIP','Umbra Station.zip',true));
    assert.deepEqual(sentry,Buffer.from(files['assets/objective.glb']));
    assert(await get('Download Godot ZIP').evaluate(el=>el===document.activeElement));
  }
  // Visit all five parts, including the stage-two breaker, then return to search.
  for(const name of ['Prospector','Repeater','Sentry','Satellite','Circuit breaker']){
    await press('Tab');
    assert(await get('Download '+name).evaluate(el=>el===document.activeElement),name);
  }
  await press('Tab');
  assert(await back.evaluate(el=>el===document.activeElement));
  await press('Enter');
  await get('Download Sentry').waitFor();
  assert.equal(await search.inputValue(),'Sentry');
  assert(await search.evaluate(el=>el===document.activeElement));
  await get('Games').click();
  await selected('All 22','Umbra Station');
  assert.equal(await back.count(),0);
  await get('All 22').click();
  await get('Prismwake').click();
  await playFocused();
  console.log('Community filters, keyboard actions, stop focus and return to source passed');
};
