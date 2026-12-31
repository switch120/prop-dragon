// Public, signed out. No saved profile, submission, account, OAuth or checkout.
// See docs/beta-entry.md. The rest of the rehearsal can run without this network lane.
const assert = require('node:assert/strict');
const {mkdirSync, writeFileSync, readFileSync} = require('node:fs');
const {join} = require('node:path');
const {plans} = require('../shared/memberships.json');
const engine = process.env.PD_BROWSER || 'chromium';
assert(['chromium','firefox','webkit'].includes(engine));
const output = process.env.SHOTS || '.local/entry-audit';
const url = 'https://propdragon.app';
const company = 'https://www.aethercode.com';
// Optional preview built from the companion site checkout. Substitute only
// local Prop Dragon GETs, keeping the real read-only access form check.
const site=process.env.PD_BETA_SITE;
const studioHtml=site&&readFileSync(process.env.PD_BETA_HTML||'dist/pilot/index.html','utf8');
const loginHost=site?new URL(JSON.parse(studioHtml.match(/id="pd-workshop">(.+?)<\/script>/)[1]).pilot.domain).hostname:'login.propdragon.app';
const reports = [];
const file = name => join(output, 'entry-' + engine + '-' + name);
mkdirSync(output, {recursive:true});

async function visit(browser, width, height) {
  const report = {width,height,checks:[],blocked:[],errors:[],screens:[],guide:{},warnings:[]};
  reports.push(report);
  const context = await browser.newContext({viewport:{width,height},locale:'en-US',
    reducedMotion:'reduce', serviceWorkers:'block',acceptDownloads:false});
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const key = k => page.keyboard.press(k);
  const view = async (name, target) => {
    if(target) await target.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'start'}));
    await page.evaluate(()=>document.fonts.ready);
    const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    report.screens.push({name, overflow});
    await page.screenshot({path:file(width+'-'+name+'.png'),animations:'disabled'});
    assert(overflow<=1,'Horizontal page overflow on '+name+': '+overflow);
  };
  const nav = async address => {
    const response = await page.goto(address,{waitUntil:'domcontentloaded',timeout:45000});
    assert.equal(response.status(),200);
  };
  const focus = () => page.evaluate(()=>{
    const node=document.activeElement;
    if(node===document.body) return 'document';
    return node.getAttribute('aria-label') || node.id || node.innerText.trim().slice(0,40);
  });
  const scenario = async (name, fn) => {
    try {
      await fn();
      report.checks.push({name,passed:true});
    } catch(e) {
      report.checks.push({name,passed:false,reason:e.message.slice(0,450)});
      await page.screenshot({path:file(width+'-failed-'+name+'.png'),timeout:4000}).catch(()=>{});
      process.exitCode=1;
    }
  };
  page.on('pageerror',error=>report.errors.push(error.message.slice(0,160)));
  await context.route('**/*',route=>{
    const req=route.request(), target=new URL(req.url());
    if(site&&req.method()==='GET'&&target.origin===url){
      if(target.pathname==='/studio')return route.fulfill({contentType:'text/html',body:studioHtml});
      if(/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(target.pathname)||target.pathname==='/')
        return route.fulfill({path:join(site,target.pathname==='/'?'index.html':target.pathname)});
      report.blocked.push('Unrecognized preview asset');
      return route.abort();
    }
    if(req.method()==='GET' && [url,company].includes(target.origin)) return route.continue();
    report.blocked.push(req.method()+' '+target.origin);
    return route.abort();
  });
  const hero=page.locator('.hero');
  const pricing=page.locator('#pricing');
  const requestLink=page.locator('#request-access .btn');
  try {
    // Measure this WebKit profile before visiting either site. A fallback
    // counts as native only if the same plain controls also need Option+Tab.
    // Keep the original Tab trace and require the complete order on both pages.
    if(engine==='webkit'){
      const probe=async(markup,advance,count)=>{
        await page.setContent(markup);
        await page.locator('#start').focus();
        const order=[];
        for(let i=0;i<count;i++){await key(advance);order.push(await focus());}
        return order;
      };
      const form='<input type="email" id="start"><input type="checkbox" id="weekly"><button id="submit">Send</button>';
      const help='<details open><summary id="start">More</summary><a href="#help" id="help">Help</a></details>';
      report.plainControls={
        form:await probe(form,'Tab',2),help:await probe(help,'Tab',1),
        optionForm:await probe(form,'Alt+Tab',2),optionHelp:await probe(help,'Alt+Tab',1)
      };
    }
    await scenario('tour',async()=>{
      await nav(url+'/');
      await page.waitForFunction(()=>{
        const image=document.querySelector('.hero .art img');
        return image?.complete && image.naturalWidth>0;
      });
      await view('home');
      assert.match(await hero.innerText(),/invite-only/i);
      report.heroActions=await hero.locator('.actions a,.actions button').evaluateAll(nodes=>nodes.map(node=>({
        name:node.textContent.trim(),aboveFold:node.getBoundingClientRect().bottom<=innerHeight
      })));
      // The jump demo leads to a focused player, not the Studio tour.
      // Older site candidates still put the tour directly in the hero.
      const jump=hero.getByRole('button',{name:'Watch the jump',exact:true});
      const hasJump=await jump.isVisible();
      if(hasJump){
        await jump.press('Enter');
        await page.locator('#community .player:focus').waitFor();
        await page.waitForFunction(()=>{
          const image=document.querySelector('#community .player img');
          return image?.complete && image.naturalWidth>0;
        });
        await view('jump');
      }
      report.tourSource=hasJump?'features':'hero';
      const tour=(hasJump?page.locator('#features'):hero).getByRole('button',{name:'Studio tour',exact:true});
      await tour.press('Enter');
      const dialog=page.getByRole('dialog');
      await dialog.waitFor();
      report.tour=[];
      const slides=['Open a model','Explore the starter library','Plan a rig','Fit a motion','Find a sound'];
      const first=await dialog.locator('h2').innerText();
      if(site||first==='Play your first game')slides.unshift('Play your first game');
      else report.warnings.push('Public tour still starts with a model');
      for (const title of slides){
        await dialog.getByRole('heading',{name:title,exact:true}).waitFor();
        await page.waitForFunction(heading=>{
          const image=document.querySelector('dialog .detail-art');
          return image?.alt===heading && image.complete && image.currentSrc===image.src && image.naturalWidth>0;
        },title);
        report.tour.push(await dialog.locator('h2').innerText());
        if(report.tour.length===1) await view('tour');
        await key('ArrowRight');
      }
      await dialog.getByRole('heading',{name:report.tour[0]}).waitFor();
      assert.equal(new Set(report.tour).size,slides.length);
      await key('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.equal(await focus(),'Studio tour');
      await hero.getByRole('button',{name:'Desktop availability'}).press('Enter');
      await dialog.waitFor();
      assert.match(await dialog.innerText(),/isn.t available yet/);
      assert.equal(await dialog.locator('a[download]').count(),0);
      await key('Escape');
    });
    await scenario('guide',async()=>{
      if(!await hero.isVisible()||await page.getByRole('dialog').isVisible()) await nav(url+'/');
      await page.locator('footer a[href="#guide"]').press('Enter');
      const search=page.getByRole('searchbox');
      await search.waitFor();
      await view('guide',page.locator('#guide'));
      const community=plans.find(p=>p.name==='Community');
      const membership=await page.locator('#guide-access').innerText();
      assert(membership.includes('Community includes '+community.projects+' cloud projects'),
        'Guide must match the Community project allowance');
      if(community.projects===2)assert.match(membership,/second game is free/i);
      const topics=await page.locator('article').count();
      assert(topics>0);
      for (const term of ['credits','save','new game','play','export','Godot project','start a game','make a game','download','open project','upgrade','sound','video','invitation','password','unmatchedxyz']) {
        await search.fill(term);
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        report.guide[term]=await page.locator('article').count();
      }
      assert(report.guide.credits && report.guide.sound && report.guide.video);
      for(const term of ['new game','make a game','start a game','open project','upgrade','invitation','password']){
        if(!report.guide[term])report.warnings.push('Guide returns no topics for “'+term+'”');
        if(site)assert(report.guide[term],term);
      }
      await page.getByText('No matching tools').waitFor();
      await page.getByRole('button',{name:'Clear search'}).press('Enter');
      await page.locator('article').nth(topics-1).waitFor();
      assert.equal(await page.locator('article').count(),topics);
      await page.getByText('Back to the studio overview').press('Enter');
      await hero.waitFor();
    });
    await scenario('pricing',async()=>{
      if(!await hero.isVisible()) await nav(url+'/');
      await page.evaluate(()=>scrollTo(0,0));
      const toggle=page.getByRole('button',{name:'Toggle navigation'});
      if(await toggle.isVisible()){
        await toggle.press('Enter');
        await page.locator('#links a:focus').waitFor();
      }
      await page.getByRole('link',{name:'Pricing',exact:true}).press('Enter');
      await page.waitForURL('**/#pricing');
      assert.match(await pricing.innerText(),/No live payments/);
      for(const cycle of ['monthly','annual']){
        const change=pricing.getByRole('button',{name:cycle==='monthly'?/^Monthly$/:/^Annual/});
        await change.press('Enter');
        await page.locator('#pricing button[aria-pressed="true"]').filter({hasText:new RegExp(cycle,'i')}).waitFor();
        assert.equal(await pricing.locator('article').count(),plans.length);
        for (const p of plans) {
          const card=pricing.locator('article').filter({has:page.getByRole('heading',{name:new RegExp('^'+p.name)})});
          const text=(await card.innerText()).replace(/\s+/g,' ');
          if(p.name==='Community' && p.projects===2)assert.match(text,/second game is free/i);
          const period=p.monthly?cycle:'monthly';
          const rate=period==='annual'?(p.annual/12).toFixed(2):String(p.monthly);
          for(const part of ['$'+rate+' / month',p.agent.toLocaleString('en-US')+' Agent credits',p.render.toLocaleString('en-US')+' Render credits',p.storage,
            p.projects===null?'Unlimited projects':p.projects+' project'+(p.projects===1?'':'s'),
            !p.monthly?'No card required':cycle==='monthly'?'Billed monthly':'$'+p.annual+' billed yearly'])
            assert(text.includes(part),p.name+' missing '+part+' in '+text);
          assert.equal(await card.getByRole('link').getAttribute('href'),url+'/studio?plan='+p.name+'-'+period);
        }
        await view('plans-'+cycle,pricing);
      }
      await pricing.locator('summary').press('Enter');
      await pricing.getByRole('table').waitFor();
      assert.equal(await pricing.locator('tbody tr').count(),4);
      const creator=pricing.getByRole('link',{name:/^(Choose|Preview) Creator/});
      await view('creator',creator.locator('..'));
      const disclosure=creator.locator('..').locator('.plan-preview');
      if(site){
        assert.equal(await pricing.locator('.plan-preview').count(),3);
        assert.match(await disclosure.innerText(),/Payments paused/);
      }
      report.previewWarningVisible=await (await disclosure.count()?disclosure:pricing.locator('.plan-intro')).evaluate(el=>{
        const r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight;
      });
      if(site)assert(report.previewWarningVisible);
      if(!report.previewWarningVisible) report.warnings.push('Preview disclosure offscreen when Creator CTA visible');
    });
    await scenario('request',async()=>{
      if(!await hero.isVisible()) await nav(url+'/');
      await hero.getByRole('link',{name:'Request access'}).press('Enter');
      await page.locator('#request-access:focus').waitFor();
      assert.match(await page.locator('#request-access').innerText(),/Weekly is optional/);
      await view('request');
      assert.equal(await requestLink.getAttribute('href'),company+'/contact/?request=prop-dragon');
      await requestLink.press('Enter');
      await page.locator('#contact-email:enabled').waitFor();
      await view('form');
      assert.equal(new URL(page.url()).searchParams.get('request'),'prop-dragon');
      assert.equal(await page.locator('#contact-weekly').isChecked(),false);
      // A beta request takes an email only. General support still has its own form.
      assert.equal(await page.locator('#contact-adult').count(),0);
      assert.equal(await page.locator('#contact-email').evaluate(el=>el.required&&el.type==='email'),true);
      assert.equal(await page.locator('#contact-weekly').evaluate(el=>el.required),false);
      assert.equal(await page.locator('form :required').count(),1);
      async function tabs(advance) {
        await page.locator('#contact-email').focus();
        const sequence=[];
        for(let i=0;i<2;i++){
          await key(advance);
          sequence.push(await focus());
        }
        return sequence;
      }
      report.formTabs=await tabs('Tab');
      let order=report.formTabs;
      if(engine==='webkit' && order[0]!=='contact-weekly'){
        const plain=report.plainControls;
        if(plain.form[0]!=='document'||order[0]!=='document')report.warnings.push('Unexpected checkbox focus order with Tab');
        assert.deepEqual(plain.optionForm,['weekly','submit']);
        order=report.formOptionTabs=await tabs('Alt+Tab');
      }
      await view('form-keyboard');
      assert.equal(order[0],'contact-weekly');
      assert.match(order[1],/Request access/);
    });
    await scenario('sign-in',async()=>{
      // Public GET to the anonymous landing page. Never activate any identity control.
      await nav(url+'/studio?plan=Creator-annual');
      await page.locator('#email-login:enabled').waitFor();
      await view('sign-in');
      const actions=page.locator('#login-actions');
      assert.match(await actions.innerText(),/invite-only/i);
      assert.match(await actions.innerText(),/Username.*within 3 minutes/);
      report.intentShown=/Creator/.test(await page.locator('body').innerText());
      assert(report.intentShown,'Signed-out page lost the chosen Creator plan');
      report.requestPath=await actions.locator('a:visible').allTextContents();
      if(!report.requestPath.some(text=>/request access/i.test(text)))report.warnings.push('No direct request link at sign-in');
      if(site)assert.equal(await actions.getByRole('link',{name:'Request access'}).getAttribute('href'),'/#request-access');
      await page.locator('#vault-help summary').press('Enter');
      await page.locator('#vault-help bdi').waitFor();
      assert.equal(await page.locator('#vault-help bdi').innerText(),loginHost);
      await view('password-help',page.locator('#vault-help'));
      await key('Tab');
      report.helpTab=await focus();
      if(engine==='webkit' && report.helpTab!=='Get sign-in help'){
        const plain=report.plainControls;
        if(plain.help[0]!=='document'||report.helpTab!=='document')report.warnings.push('Unexpected link focus order with Tab');
        assert.deepEqual(plain.optionHelp,['help']);
        await page.locator('#vault-help summary').focus();
        await key('Alt+Tab');
        report.helpOptionTab=await focus();
      }
      assert.equal(await focus(),'Get sign-in help');
      await actions.locator('a[href="/"]').press('Enter');
      await hero.waitFor();
      await page.getByRole('link',{name:'Open Web Studio',exact:true}).press('Enter');
      await page.locator('#email-login:enabled').waitFor();
      assert.equal(page.url(),url+'/studio');
      await view('default-login');
      assert(!/Creator/.test(await page.locator('#login-status').innerText()),'Stale plan on plain sign-in');
    });
    if(report.errors.length || report.blocked.length) process.exitCode=1;
  } finally {
    await context.close();
    writeFileSync(file('report.json'),JSON.stringify({engine,version:browser.version(),source:site?'local candidate + public contact':'public',reports},null,2)+'\n');
    console.log(engine,width,JSON.stringify(report));
  }
}

(async()=>{
  const browser=await require('playwright')[engine].launch({executablePath:engine==='chromium'?process.env.PW_CHROMIUM||undefined:undefined});
  try {
    for(const [width,height] of [[390,844],[1440,900]]) await visit(browser,width,height);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
