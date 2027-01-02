'use strict';
// Run the actual Web Studio in a temporary profile. All service requests end here.
// In particular, persistent WebKit profiles can mask failures writing Blobs to IndexedDB.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');

async function run(){
  const engine=process.env.PD_BROWSER||'chromium';
  assert(['chromium','firefox','webkit'].includes(engine));
  const html=readFileSync(process.env.PD_BETA_HTML||'dist/pilot/index.html','utf8');
  const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  assert(pilot.emailLogin&&pilot.starter,'Build the pilot with email and Starter enabled.');
  const studio=pilot.origin+'/studio',title='Fox Crossing';
  const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'authorization,content-type',
    'access-control-allow-methods':'POST,OPTIONS'};
  const member={memberId:randomUUID(),plan:'Community',folders:false,hasModel:false,
    usage:{agent:{remaining:60},bonus:{remaining:0},render:{remaining:50},monthlyReset:'2027-01-01'}};
  const cursor=Date.now()+'#'+randomUUID(),requests=[],errors=[];
  let offline=false,failMore=true,expired=false,project,extra=[];
  const browser=await require('playwright')[engine].launch(engine==='chromium'?{
    executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader']}:{});
  try{
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1050,height:710}});
    await context.routeWebSocket('**/*',ws=>ws.close());
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      const send=(json,status=200)=>route.fulfill({headers,json,status});
      if(url.protocol==='blob:'&&url.origin===pilot.origin)return route.continue();
      if(offline)return route.abort();
      if(req.method()==='OPTIONS')return send({});
      if(url.origin===pilot.origin&&url.pathname==='/studio')return route.fulfill({contentType:'text/html',body:html});
      if(url.origin===pilot.domain&&url.pathname==='/oauth2/authorize'){
        const state=encodeURIComponent(url.searchParams.get('state'));
        return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+studio+'?code=test&amp;state='+state+'">'});
      }
      if(url.href===pilot.domain+'/oauth2/token')return send({id_token:'test',expires_in:3600});
      if(url.href===pilot.starter+'/starter'&&req.headers().authorization==='Bearer test'){
        const r=req.postDataJSON();
        if(['account','join'].includes(r.op))return send(member);
        if(r.op==='workspace')return send({workspace:true,limit:1+extra.length,billingMode:'off',projects:project?[...extra,project]:[]});
        if(r.op==='saveProject'&&!project){
          project={...r.data,key:r.key,rev:randomUUID()};
          // Lose the acknowledgement after the first save. A workspace read
          // must recover it without issuing a second save or creating a kit twice.
          return route.abort('timedout');
        }
        if(r.op==='kits'&&project){
          if(expired)return send({error:'expired fixture'},401);
          requests.push(r.cursor||'first');
          const kit={id:project.rev,project:project.key,name:title,recipe:project.foundation,updated:Date.now()};
          if(!r.cursor)return send({workspace:true,kits:[kit],cursor});
          if(r.cursor===cursor){
            if(failMore){failMore=false;return send({error:'fixture unavailable'},503);}
            return send({workspace:true,kits:[{...kit,id:'older',name:'Earlier crossing',recipe:{...kit.recipe,v:1}}]});
          }
        }
        errors.push('Unexpected operation '+r.op);
      }else errors.push('Unexpected request '+url.pathname);
      return route.abort();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    const button=name=>page.getByRole('button',{name,exact:true});
    const panel=page.locator('pd-foundation dialog[open]');
    const shot=async name=>{
      if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,engine+'-'+name+'.png')});
    };
    const download=async name=>{
      const [file]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name,exact:true}).click()]);
      return readFileSync(await file.path());
    };

    await page.goto(studio);
    await button('Continue with email').click();
    // Use the workspace quota even when the test account differs from the default plan.
    await page.locator('dialog.install[open]').getByText(/Community \(free\) · 0 of 1 cloud project used/).waitFor();
    await page.getByText(/Play and customize all 22 starter games for free/).waitFor();
    await button(/Start a game/).click();
    const choice=(name,pressed)=>panel.getByRole('button',{name,exact:true,pressed});
    const tips=button('Copper tips · Free');
    await panel.getByText(/Name your game to save.*projects\. Your plan includes one cloud project/).waitFor();
    await panel.locator('#save-status').filter({hasText:'starts a new playtest'}).waitFor();
    await panel.getByRole('heading',{name:'Choose your character'}).waitFor();
    await panel.getByText(/Try Scout and Rover/).waitFor();
    assert.equal(await tips.getAttribute('aria-expanded'),'false');
    assert(await button('Save game').isDisabled());
    // The text controls also work if the engine cannot render WebGL.
    if(engine==='chromium')await panel.locator('.option img').first().waitFor();
    assert.equal(await panel.locator('.option').count(),6);
    assert.match(await panel.locator('#tune-cost').innerText(),/58 Agent/);
    await shot('choices');
    const firstPair=await button('Rover').boundingBox();
    assert(firstPair.y+firstPair.height<=(await panel.locator('.footbar').boundingBox()).y,
      'Player choices should fit above the footer on a laptop');
    await tips.click();
    await panel.locator('#asset-tips').getByText(/Compare Pine and Tower/).waitFor();
    await shot('tips');
    await tips.click();
    await panel.locator('#asset-tips').waitFor({state:'hidden'});
    await panel.getByPlaceholder('Name your game').fill(title);
    // Releasing canvas focus used to move the button between mouse-down and mouse-up.
    const canvas=panel.locator('canvas');
    const rover=button('Rover');
    await rover.evaluate(el=>el.scrollIntoView({block:'center'}));
    await shot('compare');
    // Let the queued scroll event pause play before deliberately resuming it.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await panel.locator('.play-toggle').evaluate(el=>el.click());
    await panel.locator('canvas:focus').waitFor();
    const before=await rover.boundingBox();
    assert(await rover.evaluate(el=>{
      const box=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
    }),'Rover must be unobstructed');
    await page.mouse.click(before.x+before.width/2,before.y+before.height/2);
    await choice('Rover',true).waitFor();
    for(const width of [320,390]){
      await page.setViewportSize({width,height:800});
      await rover.evaluate(el=>el.scrollIntoView({block:'center'}));
      assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await shot('rover-'+width);
    }
    await page.setViewportSize({width:1050,height:710});
    await choice('Scout',false).focus();
    await page.keyboard.press('Enter');
    await choice('Scout',true).waitFor();
    for(const [width,height] of [[1280,800],[390,844],[320,568],[1050,710]]){
      await page.setViewportSize({width,height});
      await panel.locator('textarea').fill('Use Rover');
      await button('Try locally · free').click();
      await choice('Rover',true).waitFor();
      // Check before Playwright can auto-scroll the Undo button into view.
      const reply=panel.locator('.reply');
      await reply.getByRole('status').filter({hasText:/Copper preview.*Rover/}).waitFor();
      assert(await reply.evaluate(el=>[...el.children].every(child=>{
        const b=child.getBoundingClientRect();
        return [b.top+2,b.bottom-2].every(y=>child.contains(document.elementFromPoint(b.x+b.width/2,y)));
      })), 'Copper reply and Undo must be fully visible at '+width);
      await shot('reply-'+width);
      await button('Undo last change').click();
      await choice('Scout',true).waitFor();
      assert.equal(await reply.count(),0);
      assert(await panel.locator('textarea').evaluate(el=>el===document.activeElement),
        'Undo on a Copper reply returns to its request');
    }
    await panel.locator('textarea').fill('');
    assert.equal(member.usage.agent.remaining,60);
    assert.deepEqual(errors,[]);
    assert.equal(project,undefined);
    await panel.locator('select').selectOption('platform');
    await button('Fox').click();
    await panel.locator('.option img').first().waitFor();
    await choice('Fox',true).waitFor();
    const shuffle=button('Shuffle'),layout=panel.getByText(/^Layout [0-9]+$/);
    const originalLayout=await layout.innerText();
    await shuffle.press('Enter');
    await panel.getByText(originalLayout,{exact:true}).waitFor({state:'hidden'});
    await button('Undo last change').press('Enter');
    await panel.locator('.undo').waitFor({state:'hidden'});
    assert.equal(await layout.innerText(),originalLayout);
    assert.equal(await choice('Fox',true).count(),1);
    assert(await shuffle.evaluate(el=>el===document.activeElement),'Undo restores the editing control');
    await button('8-bit style').focus();
    await page.keyboard.press('Tab');
    await panel.locator('.jump-save:focus').waitFor();
    await page.keyboard.press('Enter');
    assert(await button('Save game').evaluate(el=>el===document.activeElement));
    assert.equal(project,undefined,'Jump to Save must not save the game');
    await panel.evaluate(el=>el.scrollTop=0);
    const position=()=>panel.evaluate(el=>({
      scroll:el.scrollTop,top:el.querySelector('canvas').getBoundingClientRect().top
    }));
    const beforeSave=await position();
    await page.keyboard.press('Enter');
    await button('Saved').waitFor();
    await panel.locator('#save-status:focus').waitFor();
    assert.deepEqual(await position(),beforeSave,'Focusing the sticky save result must not move the preview');
    assert(await panel.locator('#save-status').evaluate(el=>{
      const b=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    }),'Save confirmation should be visible');
    const alert=panel.getByRole('alert');
    assert.deepEqual(await alert.allTextContents(),[],'Saving a game should also save the local asset inventory');
    await panel.locator('.saved-edit').filter({hasText:/From starter/}).waitFor();
    await panel.getByText(/Editable files for the separate Godot editor/).waitFor();
    assert(await button('Save as copy').isDisabled(),'The one-slot test account is full');
    const files=unzipSync(await download('Download Godot ZIP'));
    const receipt=panel.locator('.export-result');
    await receipt.filter({hasText:/Saved design/}).waitFor();
    await receipt.locator('summary').click();
    assert.match(await receipt.innerText(),/project.godot[\s\S]*Project Settings[\s\S]*F5/);
    await receipt.locator('summary').click();
    const manifest=JSON.parse(Buffer.from(files['foundation.json']));
    assert.equal(manifest.recipe.v,2);
    assert.equal(manifest.slots[0].model,'Fox');
    assert.deepEqual(manifest.recipe,project.foundation);
    async function checkAssets(){
      await panel.locator('summary').filter({hasText:'saved assets'}).click();
      for(const path of ['assets/pilot.svg','sounds/pickup.wav']){
        const original=Buffer.from(files[path]);
        assert(original.length>0);
        assert((await download(path.split('/')[1])).equals(original),path+' differs from Godot ZIP');
      }
    }
    await checkAssets();
    await shot('assets');

    // Intercepted routes may still be fulfilled while the browser is offline.
    offline=true;
    await context.setOffline(true);
    await button('Design history').click();
    const retry=button('Retry loading kits'),first=button(/^Fox Crossing/);
    await retry.waitFor();
    assert.match(await alert.innerText(),/offline/i);
    assert.equal(await panel.getByText('Save a foundation to keep its assets here.').count(),0);
    await shot('offline');
    await button('Back to preview').click();
    await panel.locator('canvas').waitFor();
    assert.deepEqual(await alert.allTextContents(),[]);
    await button('Design history').click();
    await retry.waitFor();
    offline=false;
    await context.setOffline(false);
    await first.waitFor();
    await panel.getByRole('heading',{name:'This game'}).waitFor();
    assert.match(await first.innerText(),/Matches saved design/);
    assert.equal(await retry.count(),0);
    assert.deepEqual(await alert.allTextContents(),[]);

    // A failed second page keeps the first page and retries the same cursor.
    await button('More kits').click();
    await retry.waitFor();
    assert(await first.isVisible());
    assert.doesNotMatch(await alert.innerText(),/fixture unavailable|offline/i);
    await retry.click();
    await button(/^Earlier crossing/).waitFor();
    assert.match(await button(/^Earlier crossing/).innerText(),/Preview earlier design/);
    assert.deepEqual(await alert.allTextContents(),[]);
    assert.equal(await panel.locator('.kitlist button').count(),2);
    assert.deepEqual(requests,['first',cursor,cursor]);
    await shot('reconnected');

    // Two generations can share an account, palette and role without sharing bytes.
    await button(/^Earlier crossing/).click();
    await panel.getByText(/Loaded Earlier crossing as a preview/).waitFor();
    const original=unzipSync(await download('Download Godot ZIP'));
    const earlier=JSON.parse(Buffer.from(original['foundation.json']));
    assert.deepEqual(earlier.recipe,{...manifest.recipe,v:1});
    assert.equal(earlier.slots[0].id,'pd-v1-'+manifest.recipe.theme+'-fox');
    assert.notDeepEqual(original['assets/pilot.svg'],files['assets/pilot.svg']);
    await panel.locator('summary').filter({hasText:'saved assets'}).click();
    assert((await download('pilot.svg')).equals(Buffer.from(original['assets/pilot.svg'])));
    await button('Design history').click();
    await first.click();
    await button('Saved').waitFor();
    await checkAssets();
    expired=true;
    await button('Design history').click();
    await alert.waitFor();
    assert.match(await alert.innerText(),/sign in again/i);
    assert.equal(await retry.count(),0);
    expired=false;
    // The saved game is deliberately second. The shortcut follows the member's
    // choice, not the order of a new workspace response.
    extra=[{...project,key:'pd-'+randomUUID(),name:'Other game',rev:randomUUID()}];
    async function revisit(){
      await page.goto(studio);
      await button('Continue with email').click();
      await page.getByRole('option',{name:title,exact:true}).waitFor({state:'attached'});
    }
    await revisit();
    const shortcut=button('Continue '+title);
    await shortcut.waitFor();
    await page.locator('.last-game .continue-game:focus').waitFor();
    await page.locator('.open-project gam-icon:last-child').click();
    const summary=page.locator('.project-list[open] .cloud-capacity');
    await summary.waitFor();
    assert.match(await summary.innerText(),/Community \(free\) · 2 of 2 cloud projects used/);
    assert.match(await summary.innerText(),/open saved projects.*Godot ZIP/);
    await button('Close project list').click();
    assert.match(await shortcut.innerText(),/Saved design · New playtest/);
    await page.locator('.last-game').getByRole('heading',{name:title}).waitFor();
    assert.match(await page.locator('.last-parts').innerText(),/Fox/);
    assert(await page.locator('main').isHidden());
    await page.locator('.last-landscape img.pilot').waitFor();
    for(const [width,height] of [[1280,800],[390,844],[320,568]]){
      await page.setViewportSize({width,height});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const box=await shortcut.boundingBox();
      await shot('continue-'+width);
      assert(box.x>=0&&box.x+box.width<=width+1&&box.y>=0&&box.y+box.height<=height,JSON.stringify({width,box}));
    }
    await button('Open model tools').click();
    await page.locator('main').waitFor();
    await page.locator('.last-game').waitFor({state:'hidden'});
    await shortcut.press('Enter');
    await page.getByRole('button',{name:'Fox',exact:true,pressed:true}).waitFor();
    await panel.locator('#foundation-title:focus').waitFor();
    assert.equal(await panel.locator('h2').innerText(),title);
    await button('Close game preview').click();
    await shortcut.waitFor({state:'hidden'});
    // Even when the account has access to the same two games, a new member
    // in the same browser must not inherit the previous member's choice.
    member.memberId=randomUUID();
    await revisit();
    assert.equal(await page.locator('.continue-game').count(),0);
    extra=[];
    member.usage.agent.remaining=0;
    await revisit();
    await shortcut.waitFor();
    await page.setViewportSize({width:1280,height:800});
    assert.equal(await page.locator('.last-game').count(),0,'A new member only gets the single-game shortcut');
    await button('New project').click();
    const limit=page.getByRole('region',{name:'Cloud project limit'});
    await limit.getByText(/Trying a second game won’t overwrite your project or start a paid plan/).waitFor();
    await limit.getByRole('button',{name:'Play & edit '+title}).waitFor();
    assert.equal(await button(/Start a game/).count(),0);
    await shot('second-game');
    await button('Explore Studio').click();
    await shortcut.click();
    await button('Saved').waitFor();
    await choice('Fox',true).waitFor();
    await panel.locator('textarea').fill('Use Runner');
    assert(await button('Copper AI · 2 Agent credits').isDisabled());
    assert(await button('Try locally · free').isEnabled());
    assert.match(await panel.locator('#local-tune').innerText(),/zero credits/);
    assert.match(await panel.locator('#tune-cost').innerText(),/OpenAI/);
    assert.match(await panel.locator('#tune-cost').innerText(),/Need 2 Agent more/);
    await button('Try locally · free').click();
    await choice('Runner',true).waitFor();
    assert.equal(project.foundation.fits,1,'Free edits must remain previews until saved');
    await button('Close game preview').click();
    await button('Discard changes').click();

    // Follow the free alternative promised by New project. A second draft
    // should export without replacing the existing project or requesting a save.
    const existing=structuredClone(project);
    await button('New project').click();
    await button(/Browse .* starter games/).click();
    await button('Puzzle').click();
    await button('Bramble Burrow').click();
    await button('Play').click();
    await page.locator('pd-community canvas:focus').waitFor();
    await page.keyboard.press('Escape');
    await button('Customize a private copy').click();
    await panel.getByText(/This preview won’t replace it/).waitFor();
    assert(await button('Save game').isDisabled());
    await panel.getByRole('heading',{name:'Compare styles'}).waitFor();
    // Reproduce the Council's loss of health while inspecting settings.
    const type=panel.getByRole('combobox',{name:/Game type/});
    await type.selectOption('depth');
    const score=panel.locator('.score');
    await score.filter({hasText:/Select Play preview.*Vault/}).waitFor();
    await panel.getByText(/imps close in/).waitFor();
    await panel.evaluate(el=>el.scrollTop=0);
    await shot('embervault');
    assert(await panel.locator('.artwork-note').evaluate(el=>
      el.getBoundingClientRect().bottom<=el.closest('dialog').querySelector('.footbar').getBoundingClientRect().top),
      'The swap guidance must be readable above the save bar');
    // Traversing the editor must not give the game a turn or start its clock.
    const idle=await score.innerText();
    await button('Close game preview').focus();
    await page.keyboard.press('Tab');
    await panel.locator('.play-toggle:focus').waitFor();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await panel.locator('.play-toggle:focus').waitFor();
    assert.equal(await score.innerText(),idle);
    assert.equal(await button('Play preview').count(),1);
    await page.keyboard.press('Space');
    await panel.locator('canvas:focus').waitFor();
    await button('Pause').waitFor();
    await page.keyboard.press('Tab');
    await score.filter({hasText:/Paused.*Vault/}).waitFor();
    await panel.locator('.play-toggle:focus').waitFor();
    await canvas.click();
    await page.keyboard.down('d');
    await page.waitForTimeout(950);
    await page.keyboard.up('d');
    await score.filter({hasText:/HP [1-7] /}).waitFor();
    await panel.evaluate(el=>el.scrollTop=el.scrollHeight);
    await score.filter({hasText:/Paused.*Vault/}).waitFor();
    await panel.getByRole('button',{name:'Resume',exact:true}).waitFor();
    const paused=await score.innerText(),pausedCanvas=await canvas.elementHandle();
    await page.waitForTimeout(1700);
    assert.equal(await score.innerText(),paused);
    for(const style of ['8-bit style','Modern']){
      await button(style).click();
      await choice(style,true).waitFor();
      assert(await pausedCanvas.evaluate(el=>el.isConnected&&el!==document.activeElement));
      assert.equal(await score.innerText(),paused);
      assert(await canvas.evaluate(el=>{
        const b=el.getBoundingClientRect();
        return [b.top+3,b.bottom-3].every(y=>document.elementFromPoint(b.x+b.width/2,y)===el);
      }),'Comparison should reveal the paused fight');
    }
    const local=async(request,expected)=>{
      await panel.locator('textarea').fill(request);
      await button('Try locally · free').click();
      await panel.locator('.reply').filter({hasText:expected}).waitFor();
      assert.equal(await panel.locator('textarea').inputValue(),request);
    };
    await local('3 spires and slower speed',/Did you mean your hero.*Hero speed 6 → 5.*5 → 3 spires/);
    assert.equal(await score.innerText(),paused);
    await shot('clarify-speed');
    await button('Keep my game').click();
    assert(await pausedCanvas.evaluate(el=>el.isConnected));
    await local('Slow down the imps',/Enemy speed is fixed/);
    await panel.locator('.reply.review .example').click();
    await panel.locator('.reply').waitFor({state:'detached'});
    assert.equal(await panel.locator('textarea').inputValue(),'Hero speed 5');
    assert.equal(await score.innerText(),paused);
    await local('Use a violet dusk palette',/Already selected · Violet dusk/);
    await local('Replace the hero with a knight',/Choose Swap artwork/);
    assert.equal(await score.innerText(),paused);
    assert(await pausedCanvas.evaluate(el=>el.isConnected));
    const checkView=async()=>{
      for(const target of [canvas,panel.locator('.reply')]){
        assert(await target.evaluate(el=>{
          const b=el.getBoundingClientRect();
          return [b.top+4,b.bottom-4].every(y=>el.contains(document.elementFromPoint(b.x+b.width/2,y)));
        }), 'Whole preview and reply must be visible together');
      }
    };
    const mixed='Slower enemies and 3 spires';
    await local(mixed,/Hero speed stays at 6.*Apply only 5 → 3 spires/);
    await checkView();
    await shot('offer');
    await button('Keep my game').click();
    assert.equal(await score.innerText(),paused);
    assert(await pausedCanvas.evaluate(el=>el.isConnected));
    await local(mixed,/Play will restart/);
    await button('Apply supported changes').press('Enter');
    await score.filter({hasText:/0 \/ 3.*HP 8/}).waitFor();
    await panel.locator('.reply').filter({hasText:/5 → 3 spires.*Preview restarted/}).waitFor();
    assert.equal(await panel.getByRole('slider',{name:/Hero speed/i}).inputValue(),'6');
    await checkView();
    await shot('accepted');
    assert.equal(await tips.getAttribute('aria-expanded'),'false');
    await tips.click();
    await panel.locator('.reflection').filter({hasText:/5 → 3 spires.*dodge the imps/}).waitFor();
    await checkView();
    await shot('reflection');
    await button('Undo last change').click();
    await panel.locator('.reflection').waitFor({state:'detached'});
    assert.equal(await tips.getAttribute('aria-expanded'),'false');
    await local('Make my hero faster, speed 8, and only 3 spires',/Copper preview · Hero speed 6 → 8 · 5 → 3 spires/);
    await score.filter({hasText:/0 \/ 3.*HP 8/}).waitFor();
    await button('Undo last change').click();
    await score.filter({hasText:/0 \/ 5.*HP 8/}).waitFor();
    await local('Violet dusk and 3 objectives',/3 spires.*Already selected · Violet dusk/);
    await score.filter({hasText:/0 \/ 3.*HP 8/}).waitFor();
    await button('Undo last change').click();
    await score.filter({hasText:/0 \/ 5.*HP 8/}).waitFor();
    for(const width of [320,390]){
      await page.setViewportSize({width,height:720});
      await panel.evaluate(el=>el.scrollTop=0);
      await button('8-bit style').click();
      await choice('8-bit style',true).waitFor();
      await shot('embervault-'+width);
      assert(await canvas.evaluate(el=>{
        const b=el.getBoundingClientRect();
        return [b.top+3,b.bottom-3].every(y=>document.elementFromPoint(b.x+b.width/2,y)===el);
      }),'Switching styles should show the preview even on mobile');
      await button('Modern').click();
      assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    await page.setViewportSize({width:1280,height:800});
    const help=panel.locator('#play-help .keyboard-help');
    await type.selectOption('strategy');
    const variant=panel.getByRole('combobox',{name:/Starter/});
    await variant.selectOption('corsair');
    await score.filter({hasText:/glowing port.*immediately/}).waitFor();
    await panel.evaluate(el=>el.scrollTop=0);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await button('Enable keyboard (no turn)').press('Enter');
    await panel.locator('canvas:focus').waitFor();
    assert.match(await score.innerText(),/^0 \/ 6/);
    const clickBoard=async(x,y)=>{const b=await canvas.boundingBox();await page.mouse.click(b.x+b.width*x/960,b.y+b.height*y/540);};
    // Sample visible canvas labels for two frames without changing the game.
    const labels=()=>canvas.evaluate(async el=>{
      const ctx=el.getContext('2d'),draw=ctx.fillText,seen=new Set();
      ctx.fillText=function(text,...rest){seen.add(text);draw.call(this,text,...rest);};
      try{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}
      finally{ctx.fillText=draw;}
      return [...seen];
    });
    const live=await labels();
    assert(live.includes('Next')&&live.includes('+'));
    for(const [x,y,points] of [[222,392,2],[395,424,4],[395,286,5]]){
      await clickBoard(x,y);
      await score.filter({hasText:points+' / 6'}).waitFor();
    }
    await clickBoard(395,148);
    await score.filter({hasText:/Sky routes secured/}).waitFor();
    const won=await labels();
    assert(won.includes('Sky routes secured')&&!won.some(t=>['Next','+','+2'].includes(t)));
    await shot('ports-won');
    await page.keyboard.press('r');
    await score.filter({hasText:/^0 \/ 6/}).waitFor();
    assert((await labels()).includes('Next'));
    await local('First to 8 points',/Winning score 6 → 8 points/);
    await button('Undo last change').click();
    await variant.selectOption('batter');
    await score.filter({hasText:/Waves cleared 0 \/ 5/}).waitFor();
    await local('Make it longer, 8 waves please',/Copper preview · 5 → 8 waves/);
    await score.filter({hasText:/Waves cleared 0 \/ 8/}).waitFor();
    await button('Undo last change').click();
    await score.filter({hasText:/Waves cleared 0 \/ 5/}).waitFor();
    await panel.evaluate(el=>el.scrollTop=0);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.doesNotMatch(await help.innerText(),/jam|siege/i);
    await shot('cannon');
    await clickBoard(225,411);
    const toggle=panel.locator('.play-toggle');
    await toggle.filter({hasText:'Pause'}).waitFor();
    await page.waitForTimeout(250);
    assert.match(await score.innerText(),/0 \/ 5/,'Clicking the cannon must not fire');
    await toggle.click();
    await score.filter({hasText:/Paused.*0 \/ 5/}).waitFor();
    await shot('paused');
    await clickBoard(470,411);
    await toggle.filter({hasText:'Pause'}).waitFor();
    await page.waitForTimeout(250);
    assert.match(await score.innerText(),/^Waves cleared 0 \/ 5/,'Resume click must not spend a turn');
    // Two hits per wave. A shot on focus or resume would finish the
    // first wave as soon as we now hit the middle lane.
    await clickBoard(470,309);
    await page.waitForTimeout(300);
    assert.match(await score.innerText(),/^Waves cleared 0 \/ 5/);
    await clickBoard(470,309);
    await score.filter({hasText:/1 \/ 5/}).waitFor();
    await button('8-bit style').click();
    await score.filter({hasText:/Paused.*1 \/ 5/}).waitFor();
    await toggle.click();
    await panel.locator('canvas:focus').waitFor();
    await score.filter({hasText:/^Waves cleared 1 \/ 5/}).waitFor();
    await type.selectOption('survival');
    await variant.selectOption('kindle');
    await help.filter({hasText:/firewood/}).waitFor();
    assert.doesNotMatch(await help.innerText(),/shelter|night/i);
    await score.filter({hasText:/Select Play preview, then use arrows or WASD/}).waitFor();
    await panel.evaluate(el=>el.scrollTop=0);
    await shot('keyboard-start');
    await button('Play preview').press('Enter');
    await panel.locator('canvas:focus').waitFor();
    // Focus arrives before Angular paints the matching play state.
    await toggle.filter({hasText:'Pause'}).waitFor();
    assert.doesNotMatch(await score.innerText(),/Select Play preview/);
    const scrollBefore=await panel.evaluate(el=>el.scrollTop);
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(240);
    await page.keyboard.up('ArrowDown');
    assert.equal(await panel.evaluate(el=>el.scrollTop),scrollBefore,'Moving must not scroll the editor');
    await local('make the fox faster',/Fox speed 6 → 7/);
    await button('Undo last change').click();
    await panel.locator('.reply').waitFor({state:'detached'});
    await type.selectOption('puzzle');
    // Returning to Puzzle keeps the Bramble Burrow remix opened above.
    await help.filter({hasText:/each acorn/}).waitFor();
    await variant.selectOption('prism');
    await help.filter({hasText:/Gold marks/}).waitFor();
    await score.filter({hasText:/Click a mirror/}).waitFor();
    await panel.evaluate(el=>el.scrollTop=0);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await shot('first-click');
    await clickBoard(249,387);
    await score.filter({hasText:/1 \/ 6/}).waitFor();
    for(const [x,y] of [[249,201],[403,201],[557,387]])await clickBoard(x,y);
    await score.filter({hasText:/Beam progress 5 \/ 6/}).waitFor();
    await shot('double-ring');
    await clickBoard(557,201);
    await help.filter({hasText:/start the next stage/}).waitFor();
    await page.keyboard.press('e');
    await help.filter({hasText:/both sunstones/}).waitFor();
    await shot('second-stage');
    await page.keyboard.press('r');
    await help.filter({hasText:/Gold marks/}).waitFor();
    await variant.selectOption('burrow');
    await help.filter({hasText:/each acorn/}).waitFor();
    assert.doesNotMatch(await help.innerText(),/handled pot|leaf pad/);
    await panel.getByText(/from an acorn to a pot/).waitFor();
    await panel.getByText(/Swap artwork to use your own pictures/).waitFor();
    assert.equal(await panel.locator('.option').count(),0);
    await button('Dismiss Copper suggestion').click();
    await button('8-bit style').click();
    assert.equal(await panel.locator('.invitation').count(),0);
    await button('Modern').click();
    await panel.getByRole('button',{name:'Frost peak',exact:true}).click();
    await shot('second-preview');
    const copy=unzipSync(await download('Download Godot ZIP'));
    assert.equal(JSON.parse(Buffer.from(copy['foundation.json'])).recipe.theme,'snow');
    assert.deepEqual(project,existing);
    assert.equal(member.usage.agent.remaining,0);
    assert.deepEqual(errors,[]);
    console.log('PASS',engine,browser.version(),'choices, Copper reply and Undo, recovery, game-first return and separate free ZIP');
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
