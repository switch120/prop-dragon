// Intercept both authorization exchanges and check the browser's one-time
// proof handoff without ever using a real account, network or mail service.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const html=require('node:fs').readFileSync('dist/pilot/index.html','utf8');
const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
async function run(origin){
  if(!pilot.emailLogin)return;
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(8000);
    const {domain,starter}=pilot;
    const calls=[],secret='a'.repeat(43),member='11111111-1111-4111-8111-111111111111';
    const errors=[],registrations=[],recoveries=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'POST,OPTIONS'};
      const send=json=>route.fulfill({headers,json});
      if(req.method()==='OPTIONS')return send({});
      if(url.origin===origin)return route.fulfill({body:html,contentType:'text/html'});
      if(url.origin===domain&&['/oauth2/authorize','/forgotPassword'].includes(url.pathname)){
        const q=url.searchParams;
        assert.equal(q.get('redirect_uri'),origin+'/studio');
        assert.equal(q.get('prompt'),'login');
        assert.equal(q.has('identity_provider'),false);
        assert.equal(q.get('code_challenge_method'),'S256');
        if(url.pathname==='/forgotPassword'){
          assert.equal(q.get('client_id'),pilot.client);
          assert.equal(q.has('nonce'),false);
          assert.equal(q.get('response_type'),'code');
          assert.match(q.get('state'),/^[\w-]{43}$/);
          recoveries.push(q);
          const response=recoveries.length===1?'error=access_denied':'code=recovered';
          // Keep the next navigation inside the intercepted browser fixture.
          return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+origin+'/studio?'+response+'&amp;state='+q.get('state')+'">'});
        }
        calls.push(q);
        return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+origin+'/studio?code=fixture&amp;state='+q.get('state')+'">'});
      }
      if(url.origin===domain&&url.pathname==='/oauth2/token'){
        const body=new URLSearchParams(req.postData());
        assert.equal(body.get('redirect_uri'),origin+'/studio');
        if(body.get('code')==='recovered')assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'),recoveries.at(-1).get('code_challenge'));
        return send({id_token:'token'+calls.length,expires_in:1800});
      }
      if(url.href===starter+'/test-signup'){
        registrations.push(req.postDataJSON());
        return route.fulfill({status:registrations.length===1?403:200,headers,json:{}});
      }
      if(url.href===starter+'/starter'){
        const r=req.postDataJSON();
        assert.equal(req.headers().authorization,'Bearer token'+calls.length);
        if(r.op==='startLink')return send({member,secret,method:'Google'});
        if(r.op==='join')return route.fulfill({status:403,headers,json:{error:'invitation_required'}});
        assert.deepEqual(r,{op:'finishLink',member,secret});
        return send({linked:true});
      }
      await route.abort();
    });
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    await page.goto(origin+'/studio');
    assert.equal(await page.locator('#apple').count(),pilot.appleLogin?1:0);
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    const reset=page.getByRole('button',{name:'Set or reset password'});
    assert.equal(await page.getByRole('button',{name:'Continue with email'}).getAttribute('aria-describedby'),'email-help');
    await page.getByText(/Username.*within 3 minutes.*expires/).waitFor();
    const help=page.locator('#vault-help');
    assert.equal(await help.locator('bdi').isVisible(),false);
    await page.setViewportSize({width:320,height:710});
    await help.locator('summary').press('Enter');
    await help.locator('bdi').waitFor();
    assert.equal(await help.locator('bdi').textContent(),new URL(domain).hostname);
    await help.getByText('Try another way → Password → Continue',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
    // Font metrics vary between local macOS and hosted Linux. Exercise wider text as well.
    assert(await page.locator('.pilot-login article').evaluate(article=>{
      const fits=()=>{
        const box=article.getBoundingClientRect();
        return box.left>=0&&box.right<=document.documentElement.clientWidth&&document.body.scrollWidth<=innerWidth&&
          [...article.querySelectorAll('button,summary,h1')].every(el=>el.scrollWidth<=el.clientWidth+1);
      };
      if(!fits())return false;
      const nodes=[article,...article.querySelectorAll('*')];
      const styles=nodes.map(el=>el.style.cssText);
      try{
        for(const el of nodes){el.style.letterSpacing='0.12em';el.style.wordSpacing='0.16em';}
        return fits();
      }finally{nodes.forEach((el,i)=>el.style.cssText=styles[i]);}
    }),'Sign-in controls should fit without clipping');
    assert.equal(await page.locator('input[type=password]').count(),0);
    assert.equal(calls.length+recoveries.length+registrations.length,0);
    await page.setViewportSize({width:390,height:844});
    await reset.click();
    await page.getByText(/Sign-in cancelled/).waitFor();
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('pilot')),null);
    await reset.click();
    await page.getByText(/This beta is invite-only/).waitFor();
    assert.equal(recoveries.length,2);
    assert.notEqual(recoveries[0].get('state'),recoveries[1].get('state'));
    assert.notEqual(recoveries[0].get('code_challenge'),recoveries[1].get('code_challenge'));
    assert.deepEqual(registrations,[]);
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('pilot')),null);
    await click('Link another sign-in method');
    assert.equal(await reset.count(),0);
    assert.equal(await help.isVisible(),false);
    assert.equal(await page.locator('#reset-help:visible').count(),0);
    await click('Verify original sign-in');
    await click('Verify and link new method');
    await page.getByText(/Sign-in methods linked/).waitFor();
    assert.equal(calls.length,2);
    assert.equal(calls[1].get('nonce'),createHash('sha256').update(secret).digest('base64url'));
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('pilot')),null);
    await click('Continue with email');
    await page.getByText(/This beta is invite-only/).waitFor();
    assert.deepEqual(registrations,[]);
    await page.goto(origin+'/studio#test-signup');
    const input=page.getByLabel('Internal test address');
    await input.waitFor();
    assert.equal(await help.isVisible(),false);
    assert.equal(await page.locator('#google:visible,#apple:visible,#link-login:visible,#reset-login:visible,#reset-help:visible').count(),0);
    await page.getByText(/within 3 minutes/).waitFor();
    await page.getByRole('link',{name:'Back to sign-in'}).click();
    await page.getByRole('button',{name:'Continue with Google'}).waitFor();
    assert.equal(await input.isVisible(),false);
    await page.goto('about:blank');
    await page.goto(origin+'/studio#test-signup');
    await input.fill('invalid');
    await input.press('Enter');
    assert.equal(await input.evaluate(el=>el.validity.valid),false);
    assert.deepEqual(registrations,[]);
    const email='support+pd-fixture@aethercode.com';
    await input.fill(email.toUpperCase());
    await input.press('Enter');
    await page.getByText(/Test registration unavailable/).waitFor();
    assert.deepEqual(registrations,[{email}]);
    assert.equal(calls.length,3);
    await click('Continue with email');
    await page.getByText(/This beta is invite-only/).waitFor();
    assert.deepEqual(registrations,[{email},{email}]);
    assert.equal(calls.length,4);
    assert.equal(await input.isVisible(),false);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
run('https://propdragon.app').then(()=>run('https://propdragon.aethercode.com')).catch(e=>{console.error(e);process.exitCode=1;});
