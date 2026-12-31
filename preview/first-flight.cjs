const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');

// Exercise the same play-only route in Web and Desktop, then return keyboard
// focus to the launcher and leave the user's selected Foundation untouched.
module.exports=async function flight(page,download){
  const hub=page.locator('pd-community');
  const start=hub.getByRole('button',{name:'Play Sterling’s First Flight',exact:true});
  const panel=hub.getByRole('dialog',{name:'Sterling’s First Flight',exact:true});
  const press=name=>panel.getByRole('button',{name,exact:true}).click();
  const capture=async name=>{
    if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'first-flight-'+name+'.png')});
  };
  await start.waitFor();
  assert(await start.evaluate(el=>el.classList.contains('banner')));
  const selected=hub.locator('.shelf [aria-pressed=true]');
  const initial=await selected.getAttribute('aria-label');
  await capture('games');
  const zip=hub.locator('pd-first-flight a[download$=".zip"][href^="blob:"]');
  await zip.waitFor();
  const name='Sterling First Flight.zip';
  assert.equal(await zip.getAttribute('download'),name);
  const bytes=await download(zip,name);
  const files=unzipSync(bytes);
  assert(files['project.godot'] && files['scripts/sterling.gd']);
  assert(!Object.keys(files).some(s=>/copper|portrait|flight\.webp/i.test(s)));
  assert.deepEqual(Object.keys(files).filter(s=>s.endsWith('.glb')),['art/sterling.glb']);
  const model=hub.locator('pd-first-flight a[download="Sterling.glb"]');
  assert(Buffer.from(files['art/sterling.glb']).equals(await download(model,'Sterling.glb')));
  if(process.env.SHOTS)fs.writeFileSync(path.join(process.env.SHOTS,name),bytes);
  await hub.getByRole('button',{name:'Dismiss download message'}).click();
  await start.focus();
  await page.keyboard.press('Enter');
  await panel.locator('canvas:focus').waitFor();
  assert.equal(await panel.locator('[download],a').count(),0);
  await capture('start');
  await page.keyboard.down('KeyF');
  try{await panel.getByText(/Flames 1\/3/).waitFor();}
  finally{await page.keyboard.up('KeyF');}
  await page.keyboard.press('p');
  await panel.getByText('Flight paused',{exact:true}).waitFor();
  await press('Mute');
  await press('Restart');
  await panel.getByText(/Flames 0\/3/).waitFor();
  await panel.locator('canvas:focus').waitFor();
  const fire=panel.getByRole('button',{name:'Breathe fire'});
  if(await fire.isVisible())await fire.click();
  else await panel.locator('canvas').click();
  await panel.getByText(/Flames 1\/3/).waitFor();
  await capture('lit');
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  await hub.locator('pd-first-flight button.banner:focus').waitFor();
  assert.equal(await selected.getAttribute('aria-label'),initial);
  const guest=hub.getByRole('button',{name:'Play as Copper',exact:true});
  await guest.click();
  const alternate=hub.getByRole('dialog',{name:'Sterling’s First Flight · Copper'});
  await alternate.locator('canvas:focus').waitFor();
  await page.keyboard.press('KeyF');
  await alternate.getByText(/Flames 1\/3/).waitFor();
  await capture('copper-guest');
  await page.keyboard.press('Escape');
  await alternate.waitFor({state:'hidden'});
  assert(await guest.evaluate(el=>document.activeElement===el));
  assert.equal(await selected.getAttribute('aria-label'),initial);

  // Move on in the same task as closing, before the queued close event runs.
  await guest.click();
  await alternate.locator('canvas:focus').waitFor();
  assert(await alternate.evaluate(dialog=>new Promise(resolve=>{
    const search=dialog.closest('pd-community').querySelector('.title-search input');
    dialog.addEventListener('close',()=>resolve(document.activeElement===search),{once:true});
    dialog.querySelector('[aria-label="Close First Flight"]').click();
    search.focus();
  })),'A late First Flight close must leave focus on Search');
  console.log('PASS First Flight play, breath, pause, mute, restart, second fire, exit and focus including immediate search');
};
