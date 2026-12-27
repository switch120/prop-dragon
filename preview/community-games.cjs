'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');

// Call after opening Community. Works with either a browser or a temporary Electron session.
module.exports=async function games(page,download=async(button,name)=>{
  const [file]=await Promise.all([page.waitForEvent('download'),button.click()]);
  assert.equal(file.suggestedFilename(),name);
  return fs.readFileSync(await file.path());
}){
  const hub=page.locator('pd-community');
  const panel=page.locator('pd-foundation dialog[open]');
  const button=(area,name)=>area.getByRole('button',{name,exact:true});
  const get=name=>button(hub,name);
  await hub.getByRole('heading',{name:'Game foundations'}).waitFor();
  assert.equal(await get('Games').getAttribute('aria-pressed'),'true');
  for(const [title,mode,theme,fits,models] of [
    ['Lantern Trail','adventure','dusk',7,['Rover','Tower','Relic']],
    ['Star Chase','platform','snow',1,['Fox','Stone','Star']],
    ['Copper Outpost','sim','desert',6,['Scout','Tower','Dock']]
  ]){
    await get(title).click();
    await hub.getByText('Assets from '+title).waitFor();
    assert(await get(title).locator('img').evaluate(async img=>{await img.decode();return img.naturalWidth===960;}));
    const zip=await download(get('Download Godot ZIP'),title+'.zip');
    const files=unzipSync(zip);
    const manifest=JSON.parse(new TextDecoder().decode(files['foundation.json']));
    assert.deepEqual(manifest.recipe,{v:2,mode,theme,speed:5,count:5,seconds:45,seed:2,fits});
    assert.deepEqual(manifest.slots.map(s=>s.model),models);
    for(const slot of manifest.slots){
      const bytes=await download(get('Download '+slot.model),slot.id+slot.path.slice(-4));
      assert.deepEqual(bytes,Buffer.from(files[slot.path]));
    }
    await hub.locator('.games summary').click();
    for(const cue of ['Pickup','Jump','Pulse']){
      const key=cue.toLowerCase();
      const bytes=await download(get('Download '+cue),'pd-v1-sound-'+key+'.wav');
      assert.deepEqual(bytes,Buffer.from(files['sounds/'+key+'.wav']));
    }
    await hub.locator('.games summary').click();
    if(process.env.SHOTS){
      fs.writeFileSync(join(process.env.SHOTS,title+'.zip'),zip);
      await page.screenshot({path:join(process.env.SHOTS,title+'.png')});
    }
    await get('Play').click();
    const game=hub.getByLabel('Play '+title,{exact:true});
    await hub.locator('.player span').filter({hasText:/0 \/ 5/}).waitFor();
    await game.click();
    await page.keyboard.press(mode==='platform'?'Space':'w');
    if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,title+'-play.png')});
    await get('Fork this game').click();
    await game.waitFor({state:'detached'});
    assert.equal(await panel.getByPlaceholder('Name your game').inputValue(),title+' remix');
    assert.equal(await panel.locator('select').inputValue(),mode);
    await panel.locator('.score').filter({hasText:/0 \/ 5/}).waitFor();
    await panel.locator('canvas').click();
    await page.keyboard.down(mode==='platform'?'d':'w');
    await page.waitForTimeout(180);
    await page.keyboard.up(mode==='platform'?'d':'w');
    assert(await panel.locator('canvas').evaluate(el=>document.activeElement===el));
    if(title==='Star Chase'){
      await panel.getByLabel('Tell Copper what to change').fill('Forest, faster and 6 objectives');
      await button(panel,'Try locally · free').click();
      await panel.getByText(/Copper preview · Pine valley · 6 speed · 6 objectives/).waitFor();
      if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'fork.png')});
      await button(panel,'Undo last change').click();
      await panel.getByLabel('Tell Copper what to change').fill('');
    }
    await button(panel,'Close game preview').click();
    await panel.waitFor({state:'hidden'});
    assert.equal(await get(title).getAttribute('aria-pressed'),'true');
    console.log('Community',title,'preview, ZIP and 6 matching parts');
  }
};
