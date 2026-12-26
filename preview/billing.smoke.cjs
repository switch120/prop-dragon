// Use the built Studio, a simulated OAuth callback and no external requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync('dist/pilot/index.html','utf8');
const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
 try{
  const page=await browser.newPage({viewport:{width:1050,height:710}});
  page.setDefaultTimeout(6500);
  const calls=[],errors=[];
  let paid=false,disabled=false,denied=false;
  page.on('pageerror',e=>errors.push(e.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url());
    const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
    const send=(json,status=200)=>route.fulfill({json,headers,status});
    if(request.method()==='OPTIONS')return send({});
    if(url.origin===pilot.origin)return route.fulfill({contentType:'text/html',body:html});
    if(url.origin===pilot.domain&&url.pathname==='/oauth2/authorize')return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+pilot.origin+'/studio?code=fixture&amp;state='+url.searchParams.get('state')+'">'});
    if(url.href===pilot.domain+'/oauth2/token')return send({id_token:'fixture',expires_in:3600});
    if(['https://billing.stripe.com','https://checkout.stripe.com'].includes(url.origin))return route.fulfill({body:'Synthetic Stripe destination'});
    if(url.href!==pilot.starter+'/starter')return route.abort();
    const r=request.postDataJSON();
    if(r.op==='billing'){
      calls.push(r);
      if(r.action==='status')return send({workspace:true,email:'member@example.test',enabled:!disabled,...(paid?{subscribed:true,plan:'Creator',cycle:'monthly'}:{})});
      return send({workspace:true,url:'https://'+(paid?'billing':'checkout')+'.stripe.com/test'});
    }
    if(r.op==='workspace')return send({workspace:true,projects:[]});
    if(r.op==='join'&&denied)return send({error:'invitation_required'},403);
    return send({memberId:'fixture',plan:paid?'Creator':'Community',folders:false,hasModel:false,
      usage:{monthlyReset:'2027-01-01',weeklyReset:'2026-12-28',agent:{issued:60,remaining:32},render:{issued:50,remaining:25},bonus:{issued:0,remaining:0}}});
  });
  const login=async suffix=>{
    await page.goto(pilot.origin+'/studio'+suffix);
    await button('Continue with Google').click();
  };
  await login('?plan=Workshop-annual');
  await button('Choose Workshop').waitFor().catch(async e=>{console.error((await page.locator('body').innerText()).slice(0,850),calls);throw e;});
  assert.deepEqual(calls,[{op:'billing',action:'status'}]);
  await page.locator('pd-membership .selected').getByText('$490 billed yearly').waitFor();
  await page.locator('pd-membership').getByText('member@example.test').waitFor();
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/usage.png'});
  for(const name of ['Choose Creator','Choose Workshop']){
    assert.ok(await button(name).evaluate(el=>{
      const {left,width,top,bottom}=el.getBoundingClientRect();
      return [top+2,bottom-2].every(y=>document.elementFromPoint(left+width/2,y)===el);
    }),name+' must be usable without scrolling');
  }
  await button('Choose Workshop').click();
  await page.waitForURL('https://checkout.stripe.com/test');
  assert.deepEqual(calls.at(-1),{op:'billing',action:'choose',plan:'Workshop',cycle:'annual'});
  paid=true;
  await login('#plans');
  await button('Upgrade to Workshop').waitFor();
  await page.setViewportSize({width:390,height:844});
  const panel=page.locator('pd-membership');
  await panel.getByText(/Optional Meshy builds use your own Meshy account/).waitFor();
  await panel.getByText('Design and refine assets for your game.').waitFor();
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/usage-mobile.png'});
  await button('Upgrade to Workshop').click();
  await page.waitForURL('https://billing.stripe.com/test');
  assert.deepEqual(calls.at(-1),{op:'billing',action:'choose',plan:'Workshop',cycle:'monthly'});
  paid=false;disabled=true;
  await login('?plan=return');
  await page.getByText(/Preview prices only/).waitFor();
  assert.equal(await button('Choose Creator').count(),0);
  const count=calls.length;
  denied=true;
  await login('?plan=Creator-monthly');
  await page.getByText(/This beta is invite-only/).waitFor();
  assert.equal(calls.length,count);
  assert.deepEqual(errors,[]);
  console.log('Plan handoff, annual checkout, monthly upgrade, narrow layout, disabled return and invitation gate passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
