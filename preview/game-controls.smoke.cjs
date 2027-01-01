const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
async function verify(engine){
  const browser=await engine.launch(engine===chromium?{executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader']}:{});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const button=(root,name)=>root.getByRole('button',{name,exact:true});
    const hub=page.locator('pd-community'),pad=hub.locator('pd-game-controls'),score=hub.locator('.player span');
    const shot=async k=>{if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,engine.name()+'-'+k+'.png')});};
    const url='https://studio.test/';
    await page.route('**/*',route=>route.request().url().startsWith('blob:')?route.continue():route.request().url()===url?
      route.fulfill({contentType:'text/html',body:readFileSync('dist/preview/index.html')}):route.abort());
    await page.goto(url);
    await button(page,'Community').tap();
    await button(hub,'All 22').waitFor();
    await button(hub,'Simulation').tap();
    const search=hub.getByRole('searchbox',{name:'Search games by title, type or goal'});
    await search.fill('crystal');
    await hub.getByRole('button',{name:/Collect crystals.*adventure/i}).tap();
    const preview=page.locator('pd-foundation dialog[open]');
    await preview.locator('.score').filter({hasText:'0 / 5'}).waitFor();
    assert.equal(await preview.locator('select').first().inputValue(),'adventure');
    await preview.locator('#save-status').filter({hasText:/starts a new playtest/}).waitFor();
    await button(preview,'Close game preview').tap();
    await search.fill('maple post');
    await button(hub,'Maple Post').waitFor();
    assert.equal(await hub.locator('.shelf button').count(),1);
    await search.fill('never matches');
    await button(hub,'Show all games').waitFor();
    assert(!await button(hub,'Play').isVisible());
    await button(hub,'Show all games').tap();
    await hub.locator('.shelf button').nth(21).waitFor();
    // No scroll after launch. A button under the workspace footer still has a
    // bounding box and can pass an automated click that scrolls it into view.
    const checkLayout=async(root,label)=>{
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      const issues=await root.locator('.play-console canvas,.play-console .score,.player span,pd-game-controls button').evaluateAll(items=>{
        const keys=items.filter(el=>el.tagName==='BUTTON');
        const bad=items.filter(el=>{
          const r=el.getBoundingClientRect();
          const visible=(x,y)=>el.contains(document.elementFromPoint(x,y));
          return r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1||
            (el.tagName==='BUTTON'&&(r.width<44||r.height<44))||
            !visible(r.x+r.width/2,r.y+2)||!visible(r.x+r.width/2,r.bottom-2);
        });
        return keys.length===6&&items.length===8?bad.map(el=>[el.tagName,el.innerText,el.getBoundingClientRect().toJSON()]):['Missing controls'];
      });
      await shot(label);
      assert.deepEqual(issues,[],label);
    };
    for(const [width,height] of [[320,568],[568,320],[844,390],[375,667],[390,844]]){
      await page.setViewportSize({width,height});
      await button(hub,'Maple Post').tap();
      await button(hub,'Play').tap();
      await score.filter({hasText:'2 mail'}).waitFor();
      await checkLayout(hub,'play-'+width);
      await button(pad,'Interact').tap();
      await button(hub,'Customize a private copy').tap();
      await preview.locator('.score').filter({hasText:'2 mail'}).waitFor();
      await checkLayout(preview,'preview-'+width);
      if(width>height){
        assert.ok(await preview.locator('.mute').evaluate(el=>{
          const r=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x+r.width/2,r.bottom-2));
        }),'Mute fits compact preview');
      }
      if(width<=820){
        await preview.locator('button.jump-settings').tap();
        await preview.locator('fieldset:focus').waitFor();
      }
      await button(preview,'Close game preview').tap();
      await preview.waitFor({state:'hidden'});
    }
    await button(hub,'2.5D').tap();
    for(const [title,action,special] of [['Embervault','Fire','Burst'],['Tidebreak','Punch','Leap']]){
      await button(hub,title).tap();
      await button(hub,'Play').tap();
      await score.filter({hasText:'HP 8 / 8'}).waitFor();
      await button(pad,action).tap();
      await button(pad,special).tap();
      await button(pad,'Reset').tap();
      assert(await pad.locator('button').evaluateAll(keys=>keys.length===7&&keys.every(k=>{
        const b=k.getBoundingClientRect();return b.width>=44&&b.height>=44&&b.left>=0&&b.right<=innerWidth;
      })));
      await button(hub,'Stop').tap();
    }
    await button(hub,'Survival').tap();
    await hub.locator('.shelf.trio').waitFor();
    assert.equal(await hub.locator('.shelf button').count(),3);
    await shot('survival');
    await button(hub,'Cinder Mile').tap();
    await hub.getByRole('heading',{exact:true,name:'Cinder Mile'}).waitFor();
    await button(hub,'Play').tap();
    await score.filter({hasText:/Fuel 100%/}).waitFor();
    await shot('drive');
    assert(await pad.locator('button').evaluateAll(keys=>keys.length===4&&keys.every(k=>{
      const b=k.getBoundingClientRect();return b.width>=44&&b.height>=44&&b.left>=0&&b.right<=innerWidth;
    })));
    assert.equal(await button(pad,'Next stage').count(),0);
    await button(pad,'Move right').tap();
    await score.filter({hasText:/Fuel 9\d%/}).waitFor();
    await button(pad,'Reset').tap();
    await score.filter({hasText:/Fuel 100%/}).waitFor();
    await button(hub,'Stop').tap();
    await button(hub,'Puzzle').tap();
    await button(hub,'Prismwake').tap();
    await hub.getByRole('heading',{exact:true,name:'Prismwake'}).waitFor();
    await button(hub,'Play').tap();
    await score.filter({hasText:'Beam progress 0 / 6'}).waitFor();
    await button(pad,'Next mirror').waitFor();
    assert.equal(await button(pad,'Next stage').count(),0);
    assert(await score.evaluate(el=>el.getBoundingClientRect().top>=el.parentElement.querySelector('canvas').getBoundingClientRect().bottom));
    await button(pad,'Rotate').tap();
    await score.filter({hasText:'1 / 6'}).waitFor();
    await button(pad,'Undo').tap();
    await score.filter({hasText:'Beam progress 0 / 6'}).waitFor();
    // Solve the opening board on touch. Only then should Next stage appear.
    const game=hub.locator('.player canvas');
    for(const [x,y] of [[249,387],[249,201],[403,201],[557,387],[557,201]]){
      const b=await game.boundingBox();
      await page.touchscreen.tap(b.x+b.width*x/960,b.y+b.height*y/540);
    }
    await button(pad,'Next stage').waitFor();
    await button(pad,'Next stage').tap();
    await score.filter({hasText:/Stage 2 · Sunstones lit 0 \/ 2/}).waitFor();
    await hub.locator('.mission .touch-help').filter({hasText:/both sunstones/}).waitFor();
    await button(pad,'Reset').tap();
    await score.filter({hasText:/0 \/ 6/}).waitFor();
    assert.equal(await button(pad,'Next stage').count(),0);
    await button(hub,'Customize a private copy').tap();
    const fork=page.locator('pd-foundation dialog[open]');
    await fork.locator('.score').filter({hasText:'Beam progress 0 / 6'}).waitFor();
    assert(await fork.locator('.score').evaluate(el=>el.getBoundingClientRect().top>=el.closest('.stage').querySelector('canvas').getBoundingClientRect().bottom));
    await button(fork,'Rotate').tap();
    await fork.locator('.score').filter({hasText:'1 / 6'}).waitFor();
    const playback=fork.locator('.play-toggle');
    await playback.tap();
    await fork.locator('.score').filter({hasText:/Paused/}).waitFor();
    await playback.tap();
    await fork.locator('canvas:focus').waitFor();
    await fork.locator('.score').filter({hasText:/1 \/ 6/}).waitFor();
    await shot('fork');
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'phone layout, steering, fuel, reset, rotation, undo and fork passed');
  }catch(e){
    const page=browser.contexts()[0]?.pages()[0];
    if(page&&process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,engine.name()+'-touch-fail.png')});
    throw e;
  }finally{await browser.close();}
}
verify(process.env.PD_BROWSER==='webkit'?webkit:chromium).catch(e=>{console.error(e);process.exitCode=1;});
