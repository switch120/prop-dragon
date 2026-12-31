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
  assert.equal(await hub.locator('.shelf button').count(),22);
  await require('./first-flight.cjs')(page,download);
  await require('./community-keyboard.cjs')(page,download);
  // Real download pairs above run at full speed. The 150-file inventory below
  // can fire a click every 33 ms and trigger Chromium's burst protection.
  const save=download;
  let next=0;
  download=async(control,name)=>{
    const delay=next-Date.now();
    if(delay>0)await page.waitForTimeout(delay);
    next=Date.now()+150;
    return save(control,name);
  };
  for(const genre of ['2.5D','Adventure','RPG','Platformer','Shooter','Simulation','Puzzle','Strategy','Survival']){
    await get(genre).click();
    await hub.locator('.shelf.pair,.shelf.trio').waitFor();
    await hub.getByRole('button',{name:genre,pressed:true,exact:true}).waitFor();
    assert.equal(await hub.locator('.shelf button').count(),['Adventure','RPG','Shooter','Survival'].includes(genre)?3:2);
  }
  await get('All 22').click();
  const additions={
    airmail:['Alpine windsock','Updraft rush'],
    rally:['Canyon ramp','Suspension landing'],
    umbra:['Circuit breaker','Power hum'],
    swarm:['Pollen pod','Wing buzz'],
    reactor:['Pressure vent','Pressure hiss'],
    post:['Drawbridge','Bridge bell'],
    spirit:['Cat shelter','Purr'],
    lotus:['Lily raft','River ripple'],
    outpost:['Relay switch','Switch click'],
    harbor:['Supply ferry','Ferry horn'],
    star:['Cracked shelf','Ice snap'],
    clock:['Cam gate','Pawl click'],
    prism:['Twin prism','Refraction ping'],
    burrow:['Leaf gate','Gate latch'],
    corsair:['Sky dock','Sail flap'],
    trench:['Bubble vent','Air refill'],
    cinder:['Repair gantry','Pump clunk'],
  };
  for(const [title,mode,theme,fits,models,scenario,seed=2,count=5,speed=5,seconds=45] of [
    ['Embervault','depth','dusk',0,['Sunwarden','Cinder imp','Ember spire'],'vault',47,5,6],
    ['Tidebreak','depth','desert',0,['Captain Reef','Reef bruiser','Admiral Ink'],'tide',63,3,6],
    ['Prismwake','puzzle','desert',0,['Sunspire','Mirror','Sunstone'],'prism',17,6],
    ['Bramble Burrow','puzzle','forest',0,['Badger','Flowerpot','Acorn'],'burrow',29,4],
    ['Batter Brigade','strategy','dusk',0,['Jam cannon','Cake castle','Cookie'],'batter',16,5],
    ['Cloud Corsairs','strategy','desert',0,['Corsair','Skyport','Pirate'],'corsair',24,6],
    ['Kindlefall','survival','snow',0,['Snowfox','Bonfire','Firewood'],'kindle',81,4,6],
    ['Midnight Trench','survival','dusk',0,['Submarine','Diving bell','Pearl'],'trench',11,5,6],
    ['Cinder Mile','survival','desert',0,['Hauler','Floodlight','Fuel can'],'cinder',73,6,6],
    ['Sunspoke Rally','adventure','desert',0,['Sunrunner','Temple','Scarab'],'rally'],
    ['Lilylight','rpg','dusk',0,['Frog','Lotus','Tadpole'],'lotus',97,3,7],
    ['Umbra Station','shooter','dusk',0,['Prospector','Repeater','Sentry'],'umbra',55,5,8,80],
    ['Lantern Trail','adventure','dusk',7,['Rover','Tower','Relic'],'trail',2,5,5],
    ['Star Chase','platform','snow',1,['Fox','Stone','Star'],'star'],
    ['Copper Outpost','sim','desert',6,['Scout','Tower','Dock'],'outpost'],
    ['Clockwork Canopy','platform','forest',0,['Finch','Spring','Gear'],'clock',51,7,6],
    ['Midnight Strays','rpg','dusk',0,['Wisp','Shrine','Kitten'],'spirit',97,3,7],
    ['Petal Patrol','shooter','forest',0,['Ranger','Blossom','Beetle'],'swarm',82,6,7,90],
    ['Cloudwake Run','adventure','snow',0,['Biplane','Windmill','Hoop'],'airmail',28,6,8],
    ['Maple Post','rpg','desert',0,['Courier','Posthouse','Neighbor'],'post',38,5,7],
    ['Reactor Rush','shooter','dusk',0,['Bot','Reactor','Core'],'reactor',55,5,8,80],
    ['Beacon Bay','sim','snow',0,['Tugboat','Lighthouse','Buoy'],'harbor',67,5,6]
  ]){
    await get(title).click();
    await hub.getByText('Assets from '+title).waitFor();
    assert(await get(title).locator('img').evaluate(async img=>{await img.decode();return img.naturalWidth===960;}));
    const zip=await download(get('Download Godot ZIP'),title+'.zip');
    const files=unzipSync(zip);
    const manifest=JSON.parse(new TextDecoder().decode(files['foundation.json']));
    assert.deepEqual(manifest.recipe,{v:3,mode,theme,speed,count,seconds,seed,fits,...(scenario?{scenario}:{})});
    assert.deepEqual(manifest.slots.map(s=>s.model),models);
    const fourth={cinder:'Barricade',prism:'Owl',burrow:'Toadstools',batter:'Berry bat',corsair:'Compass',kindle:'Evergreens',trench:'Jellyfish'}[scenario];
    if(fourth){
      const png=await download(get('Download '+fourth),'pd-v2-'+scenario+'-scenery.png');
      assert.deepEqual(png,Buffer.from(files['assets/scenery.png']));
      const detail={prism:'Radiant sunstone',burrow:'Ceramic pot cart',corsair:'Floating wharf',
        cinder:'Fuel dispenser',trench:'Tidal arch',batter:'Candy sights',kindle:'Thaw patch'}[scenario];
      const art=await download(get('Download '+detail),'pd-v3-'+scenario+'-detail.svg');
      assert.deepEqual(art,Buffer.from(files['assets/detail.svg']));
      const pictures=hub.locator('.games .prop img');
      await pictures.nth(5).waitFor();
      assert.equal(await pictures.count(),6);
      await pictures.evaluateAll(elements=>Promise.all(elements.map(img=>img.decode())));
    }
    const prop={rally:'Mesa',lotus:'Irises',umbra:'Satellite'}[scenario];
    if(prop){
      const data=await download(get('Download '+prop),'pd-v2-'+theme+'-'+prop.toLowerCase()+'.glb');
      assert.deepEqual(data,Buffer.from(files['assets/scenery.glb']));
    }
    if(manifest.recipe.v===3){
      const extra=scenario==='vault'?[['Sun bolt','strike.png'],['Knife lunge','attack.png'],['Sun sigil','sigil.png']]:
        scenario==='tide'?[['Anchor punch','strike.png'],['Shark punch','attack.png'],['Hook sweep','hook.png']]:
        scenario==='trail'?[['Lantern relay','relay.glb'],['Ferry','ferry.glb']]:
        additions[scenario]?[[additions[scenario][0],fourth||mode==='platform'?'bonus.svg':'bonus.glb']]:
        [[scenario==='batter'?'Jam jar':'Lean-to','bonus.svg']];
      for(const [name,file] of extra){
        const part=manifest.assets.find(a=>a.path==='assets/'+file);
        assert.equal(part.source.origin,'prop-dragon');
        assert.deepEqual(await download(get('Download '+name),part.source.id+file.slice(-4)),Buffer.from(files[part.path]));
      }
    }
    for(const slot of manifest.slots){
      const bytes=await download(get('Download '+slot.model),slot.id+slot.path.slice(-4));
      assert.deepEqual(bytes,Buffer.from(files[slot.path]));
    }
    await hub.locator('.games summary').click();
    const bonus=additions[scenario]?[scenario,additions[scenario][1]]:{trail:['relay','Relay latch'],batter:['jam','Jam bubbles'],kindle:['shelter','Shelter gust']}[scenario];
    assert.equal(await hub.locator('.games summary').textContent(),'Sound effects · '+(bonus?4:3)+' WAV files');
    if(bonus){
      const [key,label]=bonus;
      const sound=manifest.assets.find(a=>a.path==='sounds/'+key+'.wav');
      assert.equal(sound.source.origin,'prop-dragon');
      assert.equal(sound.source.id,'pd-v3-'+scenario+'-'+(additions[scenario]?'bonus':key)+'-sound');
      const control=get('Download '+label);
      assert.deepEqual(await download(control,sound.source.id+'.wav'),Buffer.from(files[sound.path]));
      assert.equal(await hub.getByLabel('Preview '+label).getAttribute('src'),await control.getAttribute('href'));
    }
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
    await hub.locator('.player span').filter({hasText:'0 / '+count}).waitFor();
    assert.equal(await hub.locator('.player .target').count(),mode==='shooter'?1:0);
    await game.click();
    const hud=hub.locator('.player span');
    assert(await hud.evaluate(el=>el.getBoundingClientRect().top>=el.parentElement.querySelector('canvas').getBoundingClientRect().bottom),
      title+' HUD must not cover play or score targets');
    if(prop)assert(await game.evaluate(el=>document.activeElement===el&&document.hasFocus()&&!document.hidden),title+' must be active for controls');
    if(scenario==='rally')await hud.filter({hasText:'↑ 17 m'}).waitFor();
    if(scenario==='lotus'){
      await page.keyboard.press('e');
      await hud.filter({hasText:'Move closer'}).waitFor();
      await page.keyboard.down('w');
      try{
        await page.keyboard.press('Space');
        await hud.filter({hasText:'Charging'}).waitFor();
      }finally{await page.keyboard.up('w');}
    }
    if(scenario==='umbra'){
      await hud.filter({hasText:'Approach · 9 m'}).waitFor();
      await page.keyboard.press('Space');
      await hud.filter({hasText:'Miss −3s'}).waitFor();
      await page.keyboard.down('w');
      try{await hud.filter({hasText:'SHOOT · Space'}).waitFor();}
      finally{await page.keyboard.up('w');}
      await page.keyboard.press('Space');
      await hud.filter({hasText:'1 / 5'}).waitFor();
    }
    if(scenario==='post')await hud.filter({hasText:'2 mail · Nearest'}).waitFor();
    if(scenario==='harbor')await hud.filter({hasText:'WASD · E to build'}).waitFor();
    if(scenario==='reactor'){
      await hud.filter({hasText:'9 m · Move within 8 m'}).waitFor();
      const reticle=hub.locator('.player .target');
      assert.equal(await reticle.evaluate(el=>getComputedStyle(el).webkitTextStrokeWidth),'4px');
      assert.equal(await hub.locator('.player .target.locked').count(),0);
      await page.keyboard.down('w');
      try{await hud.filter({hasText:'SHOOT · Space'}).waitFor();}
      finally{await page.keyboard.up('w');}
      await hub.locator('.player .target.locked').waitFor();
      await page.keyboard.press('Space');
      await hud.filter({hasText:'1 / 5'}).waitFor();
      await page.keyboard.press('r');
      await hud.filter({hasText:'9 m · Move within 8 m'}).waitFor();
    }
    if(prop){
      await page.keyboard.press('r');
      await hud.filter({hasText:scenario==='umbra'?'0 / 5':scenario==='lotus'?'Leap ready':'↑ 17 m'}).waitFor();
    }else await page.keyboard.press(mode==='platform'?'Space':'w');
    if(process.env.SHOTS){
      // Let software WebGL finish its last frame before the compositor reads
      // it back. Exercise the real pause path after the active input checks.
      if(!fourth&&mode!=='platform'){
        await get('Customize a private copy').focus();
        await hud.filter({hasText:'Click to play'}).waitFor();
      }
      await page.screenshot({path:join(process.env.SHOTS,title+'-play.png')});
    }
    await get('Customize a private copy').click();
    await game.waitFor({state:'detached'});
    assert.equal(await panel.getByPlaceholder('Name your game').inputValue(),title+' remix');
    assert.equal(await panel.getByLabel('Game type').inputValue(),mode);
    await panel.locator('.score').filter({hasText:'0 / '+count}).waitFor();
    if(fourth){
      assert.equal(await panel.getByRole('combobox',{name:/Starter/}).inputValue(),scenario);
      assert.equal(await panel.getByRole('slider').count(),mode==='survival'?2:1);
    }
    await panel.locator('canvas').click();
    await page.keyboard.down(mode==='platform'?'d':'w');
    await page.waitForTimeout(180);
    await page.keyboard.up(mode==='platform'?'d':'w');
    assert(await panel.locator('canvas').evaluate(el=>document.activeElement===el));
    if(title==='Star Chase'){
      await panel.getByLabel('Tell Copper what to change').fill('Forest, faster and 6 objectives');
      await button(panel,'Try locally · free').click();
      await panel.getByText(/Copper preview · .*Pine valley.*speed 5 → 6.*→ 6 objectives/).waitFor();
      await require('./copper-avatar.cjs')(panel.locator('.ask .copper-by'));
      await require('./copper-avatar.cjs')(panel.locator('.change.copper-by'));
      if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'fork.png')});
      await button(panel,'Undo last change').click();
      await panel.getByLabel('Tell Copper what to change').fill('');
    }
    await button(panel,'Close game preview').click();
    await panel.waitFor({state:'hidden'});
    assert.equal(await get(title).getAttribute('aria-pressed'),'true');
    console.log('Community',title,'preview, ZIP and',await hub.locator('.games .parts [download]').count(),'matching parts');
  }
};
