// Intercept both authorization exchanges and check the browser's one-time
// proof handoff without ever using a real account, network or mail service.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const html=require('node:fs').readFileSync('dist/pilot/index.html','utf8');
const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
async function run(){
  if(!pilot.emailLogin)return;
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(8000);
    const {origin,domain,starter}=pilot;
    const calls=[],secret='a'.repeat(43),member='11111111-1111-4111-8111-111111111111';
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'POST,OPTIONS'};
      const send=json=>route.fulfill({headers,json});
      if(req.method()==='OPTIONS')return send({});
      if(url.origin===origin)return route.fulfill({body:html,contentType:'text/html'});
      if(url.origin===domain&&url.pathname==='/oauth2/authorize'){
        const q=url.searchParams;
        assert.equal(q.get('prompt'),'login');
        assert.equal(q.has('identity_provider'),false);
        assert.equal(q.get('code_challenge_method'),'S256');
        calls.push(q);
        return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+origin+'/studio?code=fixture&amp;state='+q.get('state')+'">'});
      }
      if(url.origin===domain&&url.pathname==='/oauth2/token')return send({id_token:'token'+calls.length,expires_in:1800});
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
    await click('Link another sign-in method');
    await click('Verify original sign-in');
    await click('Verify and link new method');
    await page.getByText(/Sign-in methods linked/).waitFor();
    assert.equal(calls.length,2);
    assert.equal(calls[1].get('nonce'),createHash('sha256').update(secret).digest('base64url'));
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('pilot')),null);
    await click('Continue with email');
    await page.getByText(/This beta is invite-only/).waitFor();
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
