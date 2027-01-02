'use strict';
// See docs/beta-computer-use.md. Use role/name checks after the unaided pass.
// All browser traffic, including Stripe destinations, ends inside this test.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const engine=process.env.PD_BROWSER||'chromium';
assert(['chromium','firefox','webkit'].includes(engine));
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const {sandbox}=require('./beta-sandbox.cjs');
const startersOnly=process.env.PD_STARTERS_ONLY==='1';
const communityMode=startersOnly?'starters':'catalog';
const {sourceLink}=require('../desktop/host.cjs');
const html=fs.readFileSync(process.env.PD_BETA_HTML||'dist/pilot/index.html','utf8');
const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
const web=path.resolve(process.env.WEB||'dist/web/browser');
const stripeTest=process.argv.includes('--stripe-test');
const annualTest=process.argv.includes('--annual-return');
assert(!annualTest||stripeTest);
const useNative=process.argv.includes('--native');
assert(engine==='chromium'||(!stripeTest&&!useNative),'Run external sandbox and native checks only once on Chromium.');
assert(process.argv.slice(2).every(a=>['--stripe-test','--annual-return','--strict-ux','--native'].includes(a)),'Unknown test option');
const studio=pilot.origin+'/studio';
const desktop='http://127.0.0.1:19150';
const title='Sky Orchard';
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const usage=p=>button(p.getByRole('navigation',{name:'Workspace'}),'Usage');
const plans=p=>button(p,'Plans & upgrades');
const shot=async(p,name)=>{
  if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')});
};
const hash=data=>createHash('sha256').update(data).digest('hex');
async function inView(locator){
  return locator.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
}
async function run(){
  assert(pilot.emailLogin&&pilot.starter,'Rebuild the pilot with email and Starter enabled.');
  assert.equal(studio,'https://propdragon.app/studio');
  const index=fs.readFileSync(path.join(web,'index.html'),'utf8');
  const entry=index.match(/src="(main-[\w-]+\.js)"/)[1];
  console.log('Studio SHA-256',hash(html),'Desktop',entry,hash(fs.readFileSync(path.join(web,entry))));
  const env=await sandbox(pilot.origin,stripeTest,annualTest?'annual':'monthly');
  const [maker,neighbor,outsider]=env.actors;
  let browser,native,owner=maker,stage='launch',offline=false,choices=0,seenCheckout=0,seenPortal=0;
  const errors=[],friction=[];
  const step=s=>{stage=s;console.log('•',s);};
  const check=p=>{
    p.setDefaultTimeout(12000);
    p.on('pageerror',e=>errors.push(e.name));
  };
  const account=async()=>{
    const result=await env.request(maker,{op:'account'});
    assert.equal(result.status,200);
    return result.json;
  };
  const submitted={Web:[],Desktop:[]};
  const ack={workspace:true,receipt:'PD-0123ABCDEF45'};
  async function report(p,client){
    const before=submitted[client].length;
    await button(p,'Report a bug').click();
    const draft=p.getByLabel('What went wrong?');
    const context=p.locator('pd-bug-report .meta');
    const opener=await context.innerText();
    const focused=target=>target.evaluate(el=>el===document.activeElement);
    await draft.fill('Bad address private@example.test');
    assert.equal(await context.innerText(),opener);
    await button(p,'Preview report').click();
    await p.getByText(/Remove links/).waitFor();
    await draft.fill('The scene stopped when rotating the cube.');
    await p.getByLabel('Include current view and Studio version').uncheck();
    await p.getByLabel('This stopped me from continuing').check();
    await button(p,'Preview report').click();
    assert(await focused(button(p,'Edit report')));
    await p.keyboard.press('Escape');
    assert(await focused(draft));
    await p.keyboard.press('Escape');
    assert(await focused(button(p,'Keep editing')));
    await p.keyboard.press('Enter');
    assert(await focused(draft));
    for(let repeat=0;repeat<2;repeat++){
      await p.keyboard.press('Escape');
      assert(await focused(button(p,'Keep editing')));
      await p.keyboard.press('Escape');
      assert(await focused(draft));
    }
    assert.equal(await draft.inputValue(),'The scene stopped when rotating the cube.');
    await button(p,'Preview report').click();
    await button(p,'Edit report').click();
    assert(await focused(draft));
    assert(!await p.getByLabel('Include current view and Studio version').isChecked());
    await draft.fill('The model stopped when rotating the cube.');
    await button(p,'Preview report').click();
    await p.locator('pd-bug-report .report').filter({hasText:'The model stopped'}).waitFor();
    assert.equal(submitted[client].length,before);
    await shot(p,client+'-preview');
    await button(p,'Send report').click();
    if(client==='Web'){
      await p.getByText(/Delivery unconfirmed/).waitFor();
      const retry=button(p,'Retry');
      assert(await retry.isDisabled());
      await button(p,'Edit report').click();
      await button(p,'Preview report').click();
      assert(await retry.isDisabled(),'Reopening the same preview must respect the wait');
      assert.equal(submitted.Web.length,before+1);
      await retry.click({timeout:22000});
    }
    await p.getByText(ack.receipt).waitFor();
    if(client==='Web')assert.deepEqual(submitted.Web[0],submitted.Web[1]);
    const {id,...data}=submitted[client][before];
    assert.match(id,/^[0-9a-f-]{36}$/);
    assert.deepEqual(data,{op:'reportBug',area:null,message:'The model stopped when rotating the cube.',blocked:true});
    await button(p.getByRole('dialog',{name:'Report received'}),'Done').click();
    await button(p,'Report a bug').click();
    assert.equal(await draft.inputValue(),'');
    assert(await p.getByText(ack.receipt,{exact:true}).isVisible());
    await draft.fill('Discard this disposable draft.');
    await button(p,'Cancel').click();
    await button(p,'Keep editing').click();
    await button(p,'Close report').click();
    await button(p,'Discard draft').click();
    await button(p,'Report a bug').click();
    assert.equal(await draft.inputValue(),'');
    await button(p,'Close report').click();
    await button(p,'Project changes').click();
    await button(p,'Close changes').click();
    await button(p,'Project settings').click();
    await button(p,'Changes').click();
    await p.getByText(/Local game writes can be checked/).waitFor();
    await shot(p,client+'-changes');
    await button(p,'Close changes').click();
  }
  async function desktopPage(){
    const mac=await browser.newPage({viewport:{width:1050,height:710},serviceWorkers:'block'});
    check(mac);
    // Same packaged renderer, substitute preload/IPC and file service only.
    const firstUsage=Promise.withResolvers();
    let simulateMode;
    await mac.exposeFunction('meter',async()=>{
      await firstUsage.promise;
      return offline?{error:'Could not sync usage.'}:{value:await env.meter()};
    });
    await mac.exposeFunction('briefs',async r=>{
      if(r.op==='reportBug'){submitted.Desktop.push(r);return {value:ack};}
      assert(['workspace','projectSync','history','gallery','community'].includes(r.op));
      assert(!r.action||['list','browse','history'].includes(r.action));
      const reply=await env.request(maker,r);
      if(r.op==='workspace'&&reply.status===200){
        assert.equal(reply.json.billingMode,stripeTest?'test':'off');
        if(simulateMode==='legacy')delete reply.json.billingMode;
        if(simulateMode==='sandbox')reply.json.billingMode='test';
      }
      return reply.status===200?{value:reply.json}:{error:'Fixture read failed.'};
    });
    await mac.addInitScript(actor=>{
      window.dragon={progress:()=>()=>{},settings:()=>()=>{},remembered:async()=>({value:true}),
        status:async()=>({value:{version:'test',native:true,reports:{}}}),
        member:async()=>({value:{...actor,plan:'Community',role:'member',status:'active',marketingOptIn:false}}),
        usage:window.meter,workspace:window.briefs};
    },maker);
    await mac.context().routeWebSocket('**/*',ws=>ws.close());
    await mac.context().route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),p=url.pathname;
      if(url.protocol==='blob:'&&url.origin===desktop&&req.method()==='GET')return route.continue();
      if(url.origin===desktop&&req.method()==='GET'){
        if(p.startsWith('/api/'))return route.fulfill({json:p.endsWith('/report')?{}:[]});
        const file=path.resolve(web,'.'+(p==='/'?'/index.html':p));
        if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
      }
      errors.push('Unexpected Desktop request');
      return route.abort();
    });
    await mac.goto(desktop);
    await mac.locator('select[aria-label=Project] option').filter({hasText:title}).first().waitFor({state:'attached'});
    await button(mac,'New project').click();
    const limit=mac.getByRole('region',{name:'Cloud project limit'});
    await button(limit,'View plans').waitFor();
    assert(await inView(button(limit,'View plans')));
    const availability=stripeTest?/Sandbox only/:/Paid upgrades are paused/;
    await limit.getByText(availability).waitFor();
    await shot(mac,'desktop-project-limit');
    await button(limit,'View plans').click();
    await mac.getByRole('region',{name:'Credit usage'}).waitFor();
    // Cold Desktop may have no usage snapshot until after the dialog opens.
    firstUsage.resolve();
    await button(mac,'Hide plans').waitFor();
    const notice=mac.locator('pd-membership').getByRole('status');
    assert(await inView(notice.filter({hasText:availability})),'Show availability in the cloud-limit handoff');
    assert(await inView(mac.getByRole('link',{name:/Open plans in Web Studio/})));
    assert.equal(await button(mac,'Choose Creator').count(),0);
    await button(mac,'Hide plans').click();
    await button(mac,'Close settings').click();
    // Desktop starts in the sample Workshop. The shortcut belongs to the selected project.
    await mac.locator('select[aria-label=Project]').selectOption({label:title});
    await button(mac,'Manage asset library').waitFor();
    await report(mac,'Desktop');
    await usage(mac).click();
    await plans(mac).waitFor();
    assert(await inView(notice.filter({hasText:availability})),'Show availability before opening Web Studio');
    await shot(mac,'desktop-usage');
    const link=mac.getByRole('link',{name:/Open plans in Web Studio/});
    assert(await inView(link),'Desktop should offer the Web link before expanding plans');
    await plans(mac).click();
    await link.waitFor();
    const href=await link.getAttribute('href');
    assert.equal(href,studio+'#plans');
    assert(sourceLink(href));
    assert.equal(await button(mac,'Choose Creator').count(),0);
    for(const [width,height] of [[1050,710],[1440,940]]){
      await mac.setViewportSize({width,height});
      const visible=await inView(link);
      if(!visible)friction.push('Desktop '+width+' handoff below fold');
      console.log('Desktop',width,'×',height,'handoff in view before scrolling:',visible);
      await shot(mac,'desktop-'+width);
    }
    await link.scrollIntoViewIfNeeded();
    await shot(mac,'desktop-link');
    await button(mac,'Annual · 2 months free').click();
    await mac.getByText('$190 billed yearly',{exact:true}).waitFor();
    const annual=await link.getAttribute('href');
    assert.equal(annual,studio+'#plans-annual');
    assert(sourceLink(annual));
    await button(mac,'Monthly').click();
    await mac.getByText('Billed monthly',{exact:true}).first().waitFor();
    if(!stripeTest){
      // Test a missing field and a Sandbox deployment without contacting a provider.
      for(const [mode,expected] of [['legacy',/availability is unknown/],['sandbox',/Sandbox only/]]){
        simulateMode=mode;
        await mac.reload();
        await mac.locator('select[aria-label=Project] option').filter({hasText:title}).first().waitFor({state:'attached'});
        await button(mac,'New project').click();
        await limit.getByText(expected).waitFor();
        await button(limit,'View plans').click();
        await notice.filter({hasText:expected}).waitFor();
        assert.equal(await button(mac,'Choose Creator').count(),0);
        assert.equal(await link.getAttribute('href'),href);
      }
      simulateMode=undefined;
      await mac.reload();
      await usage(mac).click();
      await notice.filter({hasText:availability}).waitFor();
      console.log('Desktop · paused, legacy and Sandbox hints verified without checkout');
    }
    // Follow the exact href in an isolated web profile. Never open the system browser.
    return {mac,href,annual};
  }
  try{
    browser=await require('playwright')[engine].launch(engine==='chromium'?{executablePath:process.env.PW_CHROMIUM,
      args:['--enable-unsafe-swiftshader','--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND']}:{});
    console.log('Browser',engine,browser.version(),process.platform,process.arch);
    const page=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:'block'});
    check(page);
    await page.context().routeWebSocket('**/*',ws=>ws.close());
    const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'authorization,content-type',
      'access-control-allow-methods':'POST,OPTIONS'};
    await page.context().route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.protocol==='blob:'&&url.origin===pilot.origin&&req.method()==='GET')return route.continue();
      const send=(json,status=200)=>route.fulfill({headers,json,status});
      // An HTTP redirect can follow the original request without another route
      // callback. Start a fresh intercepted navigation for each synthetic login.
      const redirect=location=>route.fulfill({contentType:'text/html',
        body:'<meta http-equiv="refresh" content="0;url='+location.replaceAll('&','&amp;')+'">'});
      if(req.method()==='OPTIONS')return send({});
      if(url.origin===pilot.origin&&url.pathname==='/studio')return route.fulfill({contentType:'text/html',body:html});
      if(url.origin===pilot.domain){
        if(url.pathname==='/logout')return redirect(studio);
        if(url.pathname==='/oauth2/authorize'&&url.searchParams.get('prompt')==='login')
          return redirect(studio+'?code=fixture&state='+encodeURIComponent(url.searchParams.get('state')));
        if(url.pathname==='/oauth2/token')return send({id_token:owner.id,expires_in:3600});
      }
      if(req.url()===pilot.starter+'/starter'){
        const actor=env.actors.find(a=>req.headers().authorization==='Bearer '+a.id);
        if(!actor)return send({},401);
        const r=req.postDataJSON();
        if(r.op==='reportBug')return submitted.Web.push(r)===1?send({},503):send(ack);
        if(r.op==='billing'&&r.action==='choose')choices++;
        const result=await env.request(actor,r);
        if(stripeTest&&r.op==='billing'&&r.action==='status'){
          const status=result.json;
          console.log('Web · billing status',result.status,status?.checkout?.state??(status?.pending?'pending':status?.subscribed?'subscribed':'none'));
        }
        return send(result.json,result.status);
      }
      if(stripeTest&&url.origin==='https://checkout.stripe.com'&&url.pathname===new URL(env.checkout().url).pathname){
        seenCheckout++;
        return route.fulfill({contentType:'text/html',body:'<p>Test Checkout handoff</p>'});
      }
      if(stripeTest&&url.origin==='https://billing.stripe.com'&&url.pathname===new URL(env.portal().url).pathname){
        seenPortal++;
        return route.fulfill({contentType:'text/html',body:'<p>Test portal handoff</p>'});
      }
      errors.push('Unexpected Web request');
      return route.abort();
    });
    async function login(actor,url=studio){
      owner=actor;
      // A Desktop handoff opens a new document. Changing just the hash on
      // the currently signed-in Studio would leave the old app running.
      if(url.includes('#'))await page.goto('about:blank');
      await page.goto(url);
      await button(page,'Continue with email').click();
    }
    async function logout(){
      await button(page,'Account menu').click();
      await button(page,'Sign out').click();
      await button(page,'Continue with email').waitFor();
    }
    step('Unreserved email, then invited first claim via simulated verified-email callback');
    await login(outsider,studio+'?plan=Creator-monthly');
    await page.getByText(/This beta is invite-only/).waitFor();
    assert(await page.locator('#login-status').evaluate(el=>el===document.activeElement));
    await page.getByRole('link',{name:'Request access'}).waitFor();
    await page.getByRole('link',{name:'support@aethercode.com'}).waitFor();
    await button(page,'Try another email').waitFor();
    await shot(page,'denied');
    assert.equal(await env.member(outsider),undefined);
    assert.equal(choices,0);
    await login(maker);
    await button(page,'Take the tour').waitFor();
    if(!await button(page,'Take the tour').evaluate(el=>el===document.activeElement))friction.push('Tour lacks initial focus');
    await shot(page,'welcome');
    const first=await env.member(maker);
    assert.equal(first.role.S,'member');
    assert.equal(first.marketingOptIn.BOOL,false);
    assert.equal(first.plan.S,'Community');
    const before=await account();
    assert.equal(before.communityMode,communityMode);
    assert.deepEqual([before.usage.agent.remaining,before.usage.render.remaining],[60,50]);
    step('Create, export editable project, sign out and verify separation and persistence');
    await button(page,/Start a game/).click();
    await page.getByText(/Your plan includes two cloud projects/).waitFor();
    await page.getByPlaceholder('Name your game').fill(title);
    await page.getByText(/Preview only.*Save game/).waitFor();
    await button(page,'Copper canyon').click();
    await page.keyboard.press('Escape');
    await button(page,'Keep editing').click();
    assert.equal(await page.getByPlaceholder('Name your game').inputValue(),title);
    assert.equal(await button(page,'Copper canyon').getAttribute('aria-pressed'),'true');
    step('Keep keyboard focus on the save confirmation and continue within the editor');
    await button(page,'Save game').press('Enter');
    const editor=page.getByRole('dialog',{name:title,exact:true});
    const savedStatus=editor.getByRole('status').filter({hasText:'Saved to your cloud projects.'}).and(page.locator(':focus'));
    await savedStatus.waitFor();
    assert(await inView(savedStatus));
    await shot(page,'saved-focus');
    await page.keyboard.press('Tab');
    await editor.locator('button:enabled:focus').waitFor();
    const download=page.waitForEvent('download');
    await button(page,'Download Godot ZIP').click();
    const archive=await download;
    const confirmation=page.locator('.export-result');
    await confirmation.filter({hasText:/Download started.*project.godot/}).waitFor();
    assert((await confirmation.innerText()).includes(archive.suggestedFilename()));
    await shot(page,'export-started');
    const data=fs.readFileSync(await archive.path());
    const files=unzipSync(data);
    assert(Buffer.from(files['project.godot']).toString().includes(title));
    const recipe=JSON.parse(Buffer.from(files['foundation.json'])).recipe;
    if(process.env.SHOTS)fs.writeFileSync(path.join(process.env.SHOTS,'sky-orchard.zip'),data);
    await button(page,'Close game preview').click();
    const projects=async actor=>{
      const workspace=await env.request(actor,{op:'workspace'});
      assert.equal(workspace.status,200);
      assert.equal(workspace.json.communityMode,communityMode);
      return workspace.json.projects;
    };
    const original=await projects(maker);
    assert.equal(original.length,1);
    assert.deepEqual(original[0].foundation,recipe);
    const browse=await env.request(maker,{op:'community',action:'browse',page:0});
    assert.equal(browse.status,startersOnly?403:200);
    if(startersOnly)assert.match(browse.json.error,/built-in starter collection only/);
    console.log('Community mode',communityMode,'confirmed for account and workspace. Catalog browse returned',browse.status);
    await logout();
    await login(neighbor);
    await button(page,'Skip tour').click();
    await button(page,'New project').click();
    await button(page.getByRole('dialog',{name:'New project',exact:true}),/Start a game/).click();
    await button(page,'Copper canyon').click();
    await button(page,'Close game preview').click();
    await button(page,'Discard draft').click();
    await page.getByPlaceholder('Name your game').waitFor({state:'hidden'});
    assert.deepEqual(await projects(neighbor),[]);
    assert.equal(await page.getByText(title,{exact:true}).count(),0);
    await logout();
    await login(maker);
    step('Continue the returning member’s own game with Enter and retain focus after loading');
    const resume=button(page,'Continue '+title).and(page.locator(':focus'));
    await resume.waitFor();
    assert(await inView(resume));
    await shot(page,'continue-focus');
    await page.keyboard.press('Enter');
    await button(editor,'Saved').waitFor();
    const reopenedFocus=editor.locator(':is(h2,button:enabled):focus');
    await reopenedFocus.waitFor();
    assert(await inView(reopenedFocus));
    assert.equal(await button(editor,'Copper canyon').getAttribute('aria-pressed'),'true');
    await shot(page,'reopened-focus');
    await page.keyboard.press('Escape');
    await editor.waitFor({state:'hidden'});
    step('Return straight to the saved game through Open project on a narrow screen');
    await page.setViewportSize({width:390,height:844});
    await page.locator('.open-project gam-icon:last-child').click();
    const savedGames=page.getByRole('dialog',{name:'Open project'});
    await savedGames.getByText('Community (free) · 1 of 2 cloud projects used').waitFor();
    const playSaved=button(savedGames,'Play & edit '+title);
    await playSaved.waitFor();
    assert(await inView(playSaved));
    await shot(page,'saved-games');
    await playSaved.click();
    await button(page,'Download Godot ZIP').waitFor();
    await button(page,'Save as copy').click();
    const copy=page.locator('dialog.copy-dialog[open]');
    const name=copy.getByRole('textbox');
    await name.waitFor();
    assert.equal(await name.inputValue(),title+' copy');
    await copy.getByText(/0 of 2 left after saving/).waitFor();
    await name.fill(title.toUpperCase());
    assert(await button(page,'Save copy').isDisabled());
    await copy.getByText(/No project slot needed/).waitFor();
    const previewDownload=page.waitForEvent('download');
    await copy.getByRole('button',{name:'Download Godot ZIP'}).click();
    const previewZip=unzipSync(fs.readFileSync(await (await previewDownload).path()));
    assert.deepEqual(JSON.parse(Buffer.from(previewZip['foundation.json'])).recipe,recipe);
    await confirmation.filter({hasText:/Saved design/}).waitFor();
    assert.deepEqual(await projects(maker),original);
    await button(page,'Save as copy').click();
    await name.press('Escape');
    await copy.waitFor({state:'hidden'});
    assert(await button(page,'Save as copy').evaluate(e=>e===document.activeElement));
    assert.deepEqual(await projects(maker),original);
    await button(page,'Close game preview').click();
    step('Use the second included project without replacing the first game');
    await page.setViewportSize({width:1050,height:710});
    assert.match(await button(page,'New project').innerText(),/1 free cloud project left/i);
    await button(page,'New project').click();
    const included=page.getByText(/Your second cloud project is included/);
    await included.waitFor();
    assert(await included.evaluate(e=>{
      const panel=e.closest('dialog'),box=panel.getBoundingClientRect(),r=e.getBoundingClientRect();
      return r.top>=box.top&&r.bottom<=box.bottom&&panel.scrollTop===0;
    }));
    assert(await page.locator('#new-title').evaluate(e=>e===document.activeElement));
    await button(page.getByRole('dialog',{name:'New project',exact:true}),/Start a game/).click();
    await page.getByText(/This is your second included cloud project/).waitFor();
    await page.getByPlaceholder('Name your game').fill('Paint studies');
    await button(page,'Violet dusk').click();
    await button(page,'Save game').click();
    await button(page,'Saved').waitFor();
    await button(page,'Close game preview').click();
    const saved=await projects(maker);
    assert.equal(saved.length,2);
    assert(saved.some(p=>p.name==='Paint studies'&&p.foundation));
    assert.deepEqual(saved.find(p=>p.key===original[0].key),original[0]);
    assert.deepEqual((await account()).usage,before.usage);
    step('At the Community limit, open the existing project and find the plan comparison');
    assert.doesNotMatch(await button(page,'New project').innerText(),/free cloud project left/i);
    await page.setViewportSize({width:1050,height:710});
    await button(page,'New project').click();
    await page.getByText('You’ve reached your two-project cloud limit.').waitFor();
    await page.getByText(/Trying another game won’t replace your saved projects/).waitFor();
    assert.equal(await button(page,'Create project').count(),0);
    assert.equal(await page.getByLabel('Project name',{exact:true}).isVisible(),false);
    await page.getByRole('region',{name:'Cloud project limit'}).getByText(stripeTest?/Sandbox only/:/Paid upgrades are paused/).waitFor();
    await shot(page,'web-project-limit');
    await page.getByLabel('Open an existing project').selectOption({label:title});
    await button(page,'Play & edit game').click();
    await button(page,'Download Godot ZIP').waitFor();
    assert(await button(page,'Save as copy').isDisabled());
    await shot(page,'reopen');
    await button(page,'Close game preview').click();
    assert.deepEqual((await account()).usage,before.usage);
    assert.deepEqual((await env.meter()).agent,before.usage.agent);
    await report(page,'Web');
    const skip=button(page,'Skip to membership and credits');
    await skip.focus();
    await page.keyboard.press('Enter');
    await page.locator('.usage').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.usage').waitFor({state:'hidden'});
    await usage(page).click();
    const capacity=page.locator('section.usage .cloud-capacity');
    await capacity.getByText('Community (free) · 2 of 2 cloud projects used').waitFor();
    assert.match(await capacity.innerText(),/open saved projects.*Godot ZIP/);
    assert(!await page.locator('#usage-popover').isVisible());
    await plans(page).click();
    await page.getByText(stripeTest?/Test mode · Review/:/Preview prices only/).waitFor();
    await shot(page,'web-usage');
    const status=page.getByRole('status').filter({hasText:/Preview prices only|Test mode · Review/});
    await page.setViewportSize({width:1050,height:710});
    if(!await inView(status))friction.push('Web 1050 availability below fold');
    await shot(page,'web-1050');
    await status.scrollIntoViewIfNeeded();
    await shot(page,'web-availability');
    await button(page,'Hide plans').click();
    await button(page,'Close settings').click();
    await page.setViewportSize({width:390,height:844});
    await button(page,'New project').click();
    const limit=page.getByRole('region',{name:'Cloud project limit'});
    await limit.getByText('Creator includes 10 cloud projects.').waitFor();
    assert.equal(await limit.getByLabel('Open an existing project').inputValue(),'');
    assert(await inView(button(limit,'View plans')));
    assert.match(await limit.innerText(),/\.\s+On Desktop you can start/);
    await shot(page,'web-project-limit-390');
    await button(limit,'View plans').click();
    await status.waitFor();
    assert(await inView(status),'Narrow Web should show availability from the full-project dialog');
    await shot(page,'web-390');
    assert.equal(choices,0);
    assert.deepEqual(await projects(maker),saved);
    step('Leave pricing by reopening the saved game and close directly to its workspace');
    await page.setViewportSize({width:1280,height:800});
    await page.locator('.open-project').click();
    await playSaved.click();
    await button(page,'Close game preview').click();
    await page.locator('.usage').waitFor({state:'hidden'});
    await button(page,'Play & edit game').waitFor();
    assert.equal(await page.getByText('No supported assets yet').count(),0);
    await shot(page,'return-workspace');
    step('Connected Desktop renderer → Web plans with the same account');
    const renderer=await desktopPage();
    if(useNative){
      step('Electron development shell with temporary native database and fixture identity');
      native=require('../desktop/tests/beta-native.cjs').nativePilot({env,browser,shot,friction,title,stripeTest});
    }
    const {mac,href}=native?await native.begin():renderer;
    assert.equal(href,renderer.href);
    if(!stripeTest){
      await login(maker,renderer.annual);
      await status.waitFor();
      await page.getByText('$190 billed yearly',{exact:true}).waitFor();
      await page.locator('pd-membership').getByText(maker.email,{exact:true}).waitFor();
      assert.equal(choices,0);
    }
    await login(maker,annualTest?renderer.annual:href);
    if(!stripeTest){
      await page.getByText(/Preview prices only/).waitFor();
      assert.equal(await button(page,'Choose Creator').count(),0);
      assert.equal(choices,0);
      await native?.returnToDesktop('Community');
    }else{
      step('Test Checkout, cancel and retry without creating a second checkout');
      if(annualTest)await page.getByText('$190 billed yearly',{exact:true}).waitFor();
      await button(page,'Choose Creator').click();
      await page.getByText('Test Checkout handoff').waitFor();
      const session=env.checkout();
      await login(maker,session.cancel_url);
      await page.getByText(/No active subscription yet/).waitFor();
      assert.equal((await account()).plan,'Community');
      assert.equal(await button(page,annualTest?'Annual · 2 months free':'Monthly').getAttribute('aria-pressed'),'true');
      await page.locator('pd-membership .selected').getByText('Creator',{exact:true}).waitFor();
      await page.getByText(annualTest?'$190 billed yearly':'$19 / mo',{exact:true}).first().waitFor();
      assert.equal(await button(page,'Choose Creator').count(),0);
      await shot(page,'resume-selection');
      await button(page,'Resume checkout').click();
      await page.getByText('Test Checkout handoff').waitFor();
      assert.equal(seenCheckout,2);
      assert.equal(choices,2);
      assert.equal(env.sessionCount(),1);
      step('Settle by Stripe test API, reconcile on return, verify both surfaces');
      if(annualTest){
        await login(maker,session.success_url);
        await page.getByText(/No active subscription yet/).waitFor();
        assert.equal((await account()).plan,'Community');
      }
      const subscription=await env.payByTestApi();
      if(!annualTest)await login(maker,session.success_url);
      else{
        await page.getByText('Creator plan',{exact:true}).waitFor({timeout:45000});
        await page.locator('.usage[aria-busy="false"]').waitFor();
        assert.equal((await account()).plan,'Creator','Web must reconcile delayed Stripe settlement automatically');
        console.log('Web · automatic confirmation of delayed Creator subscription');
        assert.equal(await button(page,'Resume checkout').count(),0);
        assert.equal(env.sessionCount(),1);
      }
      await button(page,'Upgrade to Workshop').waitFor();
      await page.getByText('Creator plan',{exact:true}).waitFor();
      const paid=await account();
      assert.equal(paid.plan,'Creator');
      assert.equal(paid.memberId,maker.id);
      assert.deepEqual(await projects(maker),saved);
      assert.equal((await env.member(neighbor)).plan.S,'Community');
      const desktopUsage=await env.meter();
      for(const key of ['plan','agent','render','bonus','monthlyReset'])assert.deepEqual(desktopUsage[key],paid.usage[key]);
      await shot(page,'paid');
      if(native)await native.returnToDesktop('Creator',{delayed:true});
      else await button(mac,'Refresh usage').click();
      await mac.getByText('Creator plan',{exact:true}).waitFor();
      for(const pool of ['agent','render']){
        const balance=paid.usage[pool].remaining.toLocaleString('en-US')+' left';
        for(const surface of [page,mac])await surface.getByText(balance,{exact:true}).first().waitFor();
      }
      console.log('Confirmed issued Agent / Render',paid.usage.agent.issued,paid.usage.render.issued);
      await native?.checkCapacity(10);
      await native?.leaveForPlans();
      await button(page,'Upgrade to Workshop').click();
      await page.getByText('Test portal handoff').waitFor();
      assert.equal(seenPortal,1);
      assert.equal(env.portal().flow.subscription_update_confirm.subscription,subscription);
      await login(maker,studio+'?plan=return');
      await button(page,'Manage billing').waitFor();
      assert.deepEqual((await account()).usage,paid.usage);
      step('Confirm Workshop by test API and compare the invoice, balances and project');
      await env.upgradeByTestApi();
      await login(maker,studio+'?plan=return');
      await page.getByText('Workshop plan',{exact:true}).waitFor();
      await button(page,'Upgrade to Studio').waitFor();
      const upgraded=await account();
      assert.equal(upgraded.plan,'Workshop');
      assert.deepEqual(await projects(maker),saved);
      assert.equal((await env.member(neighbor)).plan.S,'Community');
      const meter=await env.meter();
      if(native)await native.returnToDesktop('Workshop',{quotaOffline:true});
      else await button(mac,'Refresh usage').click();
      await mac.getByText('Workshop plan',{exact:true}).waitFor();
      for(const pool of ['agent','render']){
        assert.deepEqual(meter[pool],upgraded.usage[pool]);
        assert(meter[pool].issued>paid.usage[pool].issued);
        const balance=meter[pool].remaining.toLocaleString('en-US')+' left';
        for(const surface of [page,mac])await surface.getByText(balance,{exact:true}).first().waitFor();
      }
      console.log('Workshop issued Agent / Render',meter.agent.issued,meter.render.issued);
      await shot(mac,'desktop-workshop');
      await native?.checkCapacity(30,{retry:true});
      await shot(page,'workshop');
      step('Verify Manage billing handoff, schedule test cancellation, resume and rule out duplicate grants');
      await button(page,'Manage billing').click();
      await page.getByText('Test portal handoff').waitFor();
      assert.equal(seenPortal,2);
      for(const ending of [true,false]){
        const renewal=await env.setEnding(ending);
        await login(maker,studio+'?plan=return');
        await page.getByText(ending?/Test subscription.*Ends/:/Test subscription.*Renews/).waitFor();
        const status=await env.request(maker,{op:'billing',action:'status'});
        assert.equal(status.json.renewal,renewal);
        assert.equal(status.json.ending,ending);
        assert.equal(status.json.plan,'Workshop');
        assert.equal(await button(page,'Upgrade to Studio').count(),ending?0:1);
        assert.deepEqual((await account()).usage,upgraded.usage);
        await shot(page,ending?'ending':'resumed');
      }
    }
    step('Offline refresh preserves the last balance, reconnect clears the warning');
    offline=true;
    await native?.offline(true);
    await button(mac,'Refresh usage').click();
    const warning=mac.getByRole('alert').filter({hasText:/last synced balance/});
    await warning.waitFor();
    await shot(mac,'stale');
    offline=false;
    await native?.offline(false);
    await button(mac,'Refresh usage').click();
    await warning.waitFor({state:'hidden'});
    if(native){
      step('Sign out, check a different local catalog, return, and restart without remembering');
      await native.finish();
    }
    assert.deepEqual(errors,[]);
    for(const finding of friction)console.warn('UX review:',finding);
    if(process.argv.includes('--strict-ux'))assert.deepEqual(friction,[]);
    console.log('PASS',stripeTest?'Stripe test API and intercepted redirects':'billing disabled, no external API calls');
  }catch(e){
    if(!stripeTest&&browser?.isConnected()){
      const page=browser.contexts()[0]?.pages()[0];
      if(page?.url().startsWith(studio)&&!page.url().includes('?code='))await shot(page,'last-web').catch(()=>{});
    }
    // Never log redirect URLs, raw page dumps, test IDs or credentials.
    console.error('FAIL at',stage,e.name,e.code||'',e.stack?.split('\n').find(line=>/(community-games|beta-journey.smoke|beta-native|beta-sandbox)\.cjs:\d+/.test(line))?.trim());
    process.exitCode=1;
  }finally{
    try{await native?.close();}finally{try{await browser?.close();}finally{await env.cleanup();}}
  }
}
run().catch(e=>{console.error('Check local database, test profile and cleanup.',e.name,e.code||'');process.exitCode=1;});
