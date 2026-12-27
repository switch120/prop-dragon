'use strict';
// No real accounts or payment service. See docs/beta-plans.md for boundaries.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {fixture}=require('./beta-plans-fixture.cjs');
const {plans}=require('../shared/memberships.json');
const engine=process.env.PD_BROWSER||'chromium';
assert(['chromium','firefox','webkit'].includes(engine));
const html=fs.readFileSync(process.env.PD_BETA_HTML||'dist/pilot/index.html','utf8');
const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
const studio=pilot.origin+'/studio';
const artifact=createHash('sha256').update(html).digest('hex');
const shots=process.env.SHOTS;
if(shots)fs.mkdirSync(shots,{recursive:true});
const state=fixture(),errors=[],observations=[];
let stage='startup';
function step(name){stage=name;console.log('•',name);}
async function routes(context){
  await context.routeWebSocket('**/*',ws=>ws.close());
  const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'authorization,content-type',
    'access-control-allow-methods':'POST,OPTIONS'};
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    const send=(json,status=200)=>route.fulfill({headers,json,status});
    const doc=body=>route.fulfill({contentType:'text/html',body});
    try{
      // WebKit reports same-document, in-memory object URLs to the interceptor.
      if(url.protocol==='blob:'&&url.origin===pilot.origin&&req.method()==='GET')return route.continue();
      if(req.method()==='OPTIONS')return send({});
      if(url.origin===pilot.origin&&url.pathname==='/studio')return doc(html);
      if(url.origin===pilot.domain&&url.pathname==='/oauth2/authorize'){
        const nonce=encodeURIComponent(url.searchParams.get('state'));
        return doc('<meta http-equiv="refresh" content="0;url='+studio+'?code=fixture&amp;state='+nonce+'">');
      }
      if(req.url()===pilot.domain+'/oauth2/token')return send({id_token:'mock',expires_in:3600});
      if(req.url()===pilot.starter+'/starter'){
        const r=req.postDataJSON();
        if(r.op==='workspace')return send({workspace:true,projects:[]});
        if(r.op==='join'||r.op==='account'){
          if(r.op==='account'&&state.offline)return send({},503);
          return send(state.account());
        }
        if(r.op==='billing'){
          let result;
          try{result=await state.billing(r);}
          catch(error){
            if(error.message==='Simulated lost checkout reply')return send({},503);
            throw error;
          }
          return send(result.json,result.status);
        }
        throw Error('Unexpected operation '+r.op);
      }
      if(req.url()===state.sessions.at(-1)?.url)return doc('<h1>Mock provider</h1>');
      throw Error('Unexpected navigation '+url.origin+url.pathname);
    }catch(e){errors.push(e.message);return route.abort();}
  });
}
async function run(){
  const browser=await require('playwright')[engine].launch(engine==='chromium'?{
    executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader','--host-resolver-rules=MAP * ~NOTFOUND']
  }:{});
  console.log(engine,browser.version(),'Studio SHA256',artifact);
  let page;
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')});};
  try{
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1050,height:710},locale:'en-US'});
    await routes(context);
    page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push(e.message));
    const button=name=>page.getByRole('button',{name,exact:true});
    const panel=page.locator('pd-membership');
    const status=panel.getByRole('status');
    const annual='Annual · 2 months free';
    const money=n=>n.toLocaleString('en-US');
    const login=async(url,message)=>{
      await page.goto(url);
      await button('Continue with email').click();
      await status.filter({hasText:message}).waitFor();
      await panel.getByText('maker@example.test',{exact:true}).waitFor();
    };
    const toggle=async message=>{
      await button('Hide plans').click();
      await button('Plans & upgrades').click();
      await status.filter({hasText:message}).waitFor();
    };
    const compare=async cycle=>{
      await panel.locator('.chooser button[aria-pressed=true]').filter({hasText:cycle==='annual'?'Annual':'Monthly'}).waitFor();
      const cards=panel.locator('.plans>div');
      assert.equal(await cards.count(),plans.length);
      for(const [i,p] of plans.entries()){
        const card=cards.nth(i);
        const rate=cycle==='annual'&&p.annual?(p.annual/12).toFixed(2):String(p.monthly);
        const expected=[p.name,p.audience,'$'+rate+' / mo',!p.monthly?'Free':cycle==='annual'?'$'+p.annual+' billed yearly':'Billed monthly',
          p.projects===null?'Unlimited projects':p.projects+(p.projects===1?' project':' projects'),
          money(p.agent)+' Agent',money(p.render)+' Render',p.storage+' project storage',
          p.bonus?'+'+p.bonus+' Agent on Mondays':'No weekly bonus'];
        const text=(await card.innerText()).replace(/\s+/g,' ');
        for(const value of expected)assert(text.includes(value),value+' missing in '+text);
      }
    };
    const balances=async(plan,agent,render,bonus)=>{
      await page.locator('.usage .section-head').getByText(plan+' plan',{exact:true}).waitFor();
      const pools=page.locator('.usage .pool');
      for(const [i,[used,total]] of [agent,render].entries()){
        await pools.nth(i).getByText(money(used)+' used of '+money(total)+' monthly',{exact:true}).waitFor();
        assert.equal((await pools.nth(i).locator('.balance').innerText()).replace(/\s+/g,' '),money(total-used)+' left');
      }
      if(bonus)await page.locator('.bonus-line').getByText(bonus+' of '+bonus+' left').waitFor();
      await panel.locator('.active').getByText(plan,{exact:true}).waitFor();
    };
    const refresh=async()=>{
      const done=page.waitForResponse(r=>r.url()===pilot.starter+'/starter'&&r.request().method()==='POST'&&r.request().postDataJSON().op==='account');
      await button('Refresh usage').click();
      await done;
      await page.locator('.usage[aria-busy="false"]').waitFor();
    };
    const handoff=async(name,action)=>{
      await button(name).click();
      await page.getByRole('heading',{name:'Mock provider'}).waitFor();
      assert.deepEqual(state.calls.at(-1),{op:'billing',...action});
      const session=state.sessions.at(-1);
      assert.equal(page.url(),session.url);
      const form=session.form;
      assert.equal(form.return_url||form.success_url,studio+'?plan=return');
      return form;
    };
    const locked=async()=>assert.equal(await panel.getByRole('button',{name:/^Choose |^Upgrade to /}).count(),0);
    step('Closed beta · annual deep link, card terms and zero-credit member');
    await login(studio+'?plan=Workshop-annual',/Preview prices only/);
    await balances('Community',[60,60],[50,50]);
    await locked();
    await compare('annual');
    await panel.locator('.selected').getByText('Workshop',{exact:true}).waitFor();
    await shot('closed');
    await button('Monthly').click();
    await compare('monthly');
    const tools=page.locator('pd-credit-tools');
    const activity=tools.locator('summary').filter({hasText:'Credit activity'});
    const estimate=tools.locator('summary').filter({hasText:'Estimate a prop'});
    const daily=tools.getByRole('table',{name:'Hosted credits used by day'});
    await button('Hide plans').click();
    const callsBefore=state.calls.length;
    await activity.click();
    assert.deepEqual(await daily.locator('tbody tr > *').allTextContents(),['Apr 15','60','0','50']);
    await estimate.click();
    await tools.getByText('Need 6 Agent and 15 Render more.').waitFor();
    await tools.getByLabel('Refinement rounds').selectOption('2');
    await tools.getByText('18 Agent + 35 Render max').waitFor();
    await tools.getByLabel('Start with').selectOption('approved');
    await tools.getByText('Need 16 Agent and 30 Render more.').waitFor();
    assert.equal(state.calls.length,callsBefore,'Planning must not call billing');
    await tools.scrollIntoViewIfNeeded();
    await shot('credit-activity');
    await page.setViewportSize({width:390,height:844});
    assert(await tools.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await tools.scrollIntoViewIfNeeded();
    await shot('estimate-narrow');
    await page.setViewportSize({width:1050,height:710});
    await button('Close settings').click();
    if(process.platform==='win32'){
      await button('Account menu').click();
      await page.getByRole('button',{name:/App settings/}).getByText('Ctrl + ,',{exact:true}).waitFor();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+,');
      await button('Close settings').click();
    }
    await button('Copper Cloud').click();
    await page.getByLabel('Describe your prop').fill('Small stone lantern');
    assert(await button('Create model · 4 Agent + 5 Render').isDisabled());
    await page.locator('pd-starter').getByText('Need 4 Agent and 5 Render more.').waitFor();
    const balance=page.getByText('0 Agent · 0 Render remaining',{exact:true});
    if(!await balance.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }))observations.push('At 1050 × 710 the zero-credit balance is below the visible area in Copper Cloud.');
    await shot('exhausted');
    await button('Close Copper Cloud').click();
    assert.equal(state.sessions.length,0);
    step('Offline fixture · annual checkout, cancel, retry, delayed settlement');
    state.enabled=true;
    await login(studio+'?plan=Creator-annual',/Review your total/);
    const annualChoice={action:'choose',plan:'Creator',cycle:'annual'};
    state.loseCheckoutReply=true;
    await button('Choose Creator').click();
    await status.filter({hasText:/Checkout was interrupted/}).waitFor();
    await locked();
    assert.equal(state.calls.filter(c=>c.action==='choose').length,1);
    assert.equal(state.sessions.length,1);
    assert.equal(await button('Change selection').count(),0);
    assert(await button('Monthly').isDisabled());
    await login(studio+'?plan=Workshop-monthly',/Checkout was interrupted/);
    await panel.locator('.resume').getByText(/Creator .*190 billed yearly/).waitFor();
    await locked();
    const first=await handoff('Resume checkout',annualChoice);
    assert.equal(state.sessions.length,1,'A lost reply must not create a new checkout');
    assert.equal(first['line_items[0][price]'],'price_Creatorannual');
    await login(first.cancel_url,/No active subscription/);
    await balances('Community',[60,60],[50,50]);
    await compare('annual');
    await panel.locator('.selected').getByText('Creator',{exact:true}).waitFor();
    await locked();
    assert(await button('Monthly').isDisabled());
    await shot('canceled-annual');
    await handoff('Resume checkout',annualChoice);
    assert.equal(state.sessions.length,1,'Retry must reuse Checkout');
    await login(first.success_url,/No active subscription/);
    state.sessions[0].status='complete';
    await status.filter({hasText:/Do not pay again/}).waitFor();
    await status.filter({hasText:/Checking automatically/}).waitFor();
    await locked();
    assert.equal(await button('Resume checkout').count(),0);
    assert.equal(state.plan,'Community');
    await shot('awaiting-confirmation');
    state.subscribe('Creator',{cycle:'annual'});
    await balances('Creator',[60,330],[50,275]);
    assert.equal(state.plan,'Creator','Automatic confirmation must check payment before the account');
    assert.equal(state.sessions.length,1);
    assert.equal(await button('Resume checkout').count(),0);
    assert(await button('Monthly').isDisabled());
    await shot('creator');
    step('Failed upgrade keeps Creator · narrow paid controls and recovery');
    await page.setViewportSize({width:390,height:844});
    assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const scrollDistance=await button('Upgrade to Workshop').evaluate(el=>Math.max(0,Math.round(el.getBoundingClientRect().bottom-innerHeight)));
    console.log('At 390 × 844 the Workshop upgrade initially ends',scrollDistance,'px below the viewport.');
    await shot('narrow');
    assert.equal(scrollDistance,0,'Next upgrade should be visible on mobile');
    const upgrade=await handoff('Upgrade to Workshop',{action:'choose',plan:'Workshop',cycle:'annual'});
    assert.equal(upgrade['flow_data[subscription_update_confirm][items][0][price]'],'price_Workshopannual');
    assert.equal(upgrade['flow_data[subscription_update_confirm][subscription]'],'sub_mock');
    state.subscribe('Workshop',{cycle:'annual',pending:true});
    await login(upgrade.return_url,/Payment pending/);
    await locked();
    await balances('Creator',[60,330],[50,275]);
    const manage=await handoff('Manage billing',{action:'manage'});
    assert.equal(manage.configuration,'manage');
    await page.setViewportSize({width:1440,height:940});
    await login(manage.return_url,/Payment pending/);
    await locked();
    await balances('Creator',[60,330],[50,275]);
    const handoffs=state.sessions.length;
    state.subscribe('Workshop',{cycle:'annual'});
    await balances('Workshop',[60,930],[50,775]);
    assert.equal(state.sessions.length,handoffs,'Pending invoice checks must never reopen Checkout or the billing portal');
    assert.equal(state.account().usage.bonus.issued,0);
    step('Duplicate return · Monday and UTC month reset, offline and recovery');
    const prior=state.account().usage;
    await login(manage.return_url,/prorated amount/);
    assert.deepEqual(state.account().usage,prior);
    await balances('Workshop',[60,930],[50,775]);
    state.now=Date.parse('2027-04-19T00:00Z');
    await refresh();
    await balances('Workshop',[60,930],[50,775],100);
    state.now=Date.parse('2027-05-01T00:00Z');
    state.offline=true;
    await refresh();
    await page.getByText(/Showing the last synced balance/).waitFor();
    await balances('Workshop',[60,930],[50,775],100);
    state.offline=false;
    await refresh();
    await balances('Workshop',[0,1800],[0,1500],100);
    await activity.click();
    await tools.getByText('No hosted credits spent this month.').waitFor();
    await estimate.click();
    await tools.getByText('After completion · 1,894 Agent · 1,485 Render left. Uses 6 bonus first.').waitFor();
    await activity.click();
    await estimate.click();
    await shot('reset');
    step('Management · cancellation at period end, resume and expiry');
    const portal=async(tier,ending=false)=>{
      const m=await handoff('Manage billing',{action:'manage'});
      state.subscribe(tier,{cycle:'annual',ending});
      await login(m.return_url,ending?/resume your subscription/:tier?/prorated amount/:/No active subscription/);
    };
    await portal('Workshop',true);
    await locked();
    await panel.getByText(/Ends /).waitFor();
    await shot('ending');
    await portal('Workshop');
    await panel.getByText(/Renews /).waitFor();
    await button('Upgrade to Studio').waitFor();
    await portal(null);
    await balances('Community',[0,60],[0,50]);
    assert.equal(await button('Manage billing').count(),0);
    if(state.account().usage.bonus.remaining){
      await shot('expired');
      await page.getByText(/100 previously earned Agent credits until Monday/).waitFor();
    }
    step('New monthly Studio subscription · highest tier, manage only');
    await button('Monthly').click();
    const highest=await handoff('Choose Studio',{action:'choose',plan:'Studio',cycle:'monthly'});
    assert.equal(highest['line_items[0][price]'],'price_Studiomonthly');
    state.subscribe('Studio');
    await login(highest.success_url,/prorated amount/);
    await balances('Studio',[0,5000],[0,4000]);
    await locked();
    assert(await button(annual).isDisabled());
    await button('Manage billing').waitFor();
    await shot('studio');
    assert.deepEqual(errors,[]);
    if(shots)fs.writeFileSync(path.join(shots,'plan-results.json'),JSON.stringify({
      engine,version:browser.version(),artifact,mode:'offline',observations,scrollDistance,
      actions:state.calls,providerSessions:state.sessions.map(s=>s.form.configuration||'checkout')
    },null,2)+'\n');
    console.log('PASS · fixture only. No external billing calls.',JSON.stringify(observations));
  }catch(e){
    console.error('Failed at',stage,errors);
    if(page)await shot('failure').catch(()=>{});
    throw e;
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
