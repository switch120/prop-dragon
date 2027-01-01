// Exercise the real hosted build entirely offline with a synthetic member and Drive.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
async function run(){
  const html=readFileSync('dist/pilot/index.html','utf8');
  const {model,pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const origin=pilot.origin;
  const bytes=Buffer.from(model,'base64');
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1400,height:920}});
    page.setDefaultTimeout(10000);
    let reports=0,reserved=false;
    const invites=[];
    const actions=[],google=[],errors=[];
    const catalog={projects:[{name:'Workshop',id:'test',files:[]}],usage:{stored:0,download:0},limits:{storage:268435456,download:1073741824}};
    const file={id:'sample',name:'Example.glb',mimeType:'model/gltf-binary',size:String(bytes.length),modifiedTime:new Date().toISOString()};
    const button=name=>page.getByRole('button',{name,exact:true});
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      if(location.protocol!=='https:')return;
      if(!sessionStorage.getItem('pilot'))sessionStorage.setItem('pilot',JSON.stringify({state:'test',verifier:'verifier',studio:true}));
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});
      window.open=()=>({location:{replace(){}},close(){}});
    });
    await page.route('**/*',async route=>{
      const r=route.request(),url=new URL(r.url());
      const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
      const send=json=>route.fulfill({json,headers});
      if(url.origin===origin)return route.fulfill({body:html,contentType:'text/html'});
      if(r.method()==='OPTIONS')return send({});
      if(url.href.startsWith(pilot.domain+'/oauth2/authorize?'))return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+origin+'/studio?code=fixture&amp;state='+url.searchParams.get('state')+'">'});
      if(url.href===pilot.domain+'/oauth2/token')return send({id_token:'fixture',expires_in:3600});
      if(url.href===pilot.starter+'/starter'){
        if(r.postDataJSON().op==='betaInvite'){
          const {action,email}=r.postDataJSON();
          invites.push(action);
          if(action==='status')return send({workspace:true,accepting:false});
          assert.equal(email,'guest@example.test');
          if(action==='reserve'){reserved=true;return send({workspace:true,accepting:false,state:'reserved',emailPrepared:true});}
          if(action==='revoke')reserved=false;
          return send({workspace:true,accepting:false,state:reserved?'reserved':'available'});
        }
        if(r.postDataJSON().op==='cloudMetrics'){
          assert.deepEqual(r.postDataJSON(),{op:'cloudMetrics'});
          if(++reports>1)return route.fulfill({headers,status:403,json:{error:'Owner access required.'}});
          return send({workspace:true,asOf:Date.now(),limit:require('../infra/starter/pilot-limit.cjs'),committed:125000,attempts:7,
            tasks:[{task:'model',attempts:6,completed:5,input:700,output:81,committed:120000}]});
        }
        if(r.postDataJSON().op==='workspace')return send({workspace:true,projects:[]});
        return send({memberId:'owner',folders:true,hasModel:true,plan:'Community',usage:{owner:true,monthlyReset:'2027-01-01',weeklyReset:'2026-12-28',
          agent:{issued:100000,remaining:99993},render:{issued:100000,remaining:99995},bonus:{issued:200,remaining:190}}});
      }
      if(url.href===pilot.api+'/sync'){
        const data=r.postDataJSON();actions.push(data);
        switch(data.op){
          case 'list':return send(catalog);
          case 'driveStart':return send({url:'https://accounts.google.com/',state:'verified'});
          case 'driveFinish':return send({access:'sample-only',seconds:3600});
          case 'begin':return send({id:'import'});
          case 'write':return send({...catalog,projects:[{...catalog.projects[0],files:[{...file,done:true}]}]});
        }
      }
      if(url.origin==='https://www.googleapis.com'){
        google.push([r.method(),url.pathname]);
        if(url.pathname.endsWith('/files'))return send({files:[file]});
        if(url.pathname.endsWith('/sample'))return route.fulfill({body:bytes,headers});
      }
      errors.push(url.pathname);return route.abort();
    });
    await page.goto(origin+'/studio');
    await button('Continue with Google').waitFor();
    assert.equal(actions.length,0);
    await page.goto(origin+'/studio?code=fixture&state=test');
    await page.locator('.rail .usage-link').click();
    const usage=page.getByRole('region',{name:'Credit usage'});
    await usage.getByText('7 used of 100,000 monthly').waitFor();
    await usage.getByText('5 used of 100,000 monthly').waitFor();
    await button('Refresh usage').click();
    assert.equal(reports,0);
    assert.deepEqual(invites,[]);
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/usage.png'});
    await button('Close settings').click();
    await button('Account menu').click();
    await button('Beta invites').click();
    const sheet=page.getByRole('dialog',{name:'Beta invites'});
    await sheet.getByText(/Admissions paused/).waitFor();
    await sheet.getByLabel('Email address').fill('Guest@example.test');
    const focused=async name=>assert(await button(name).evaluate(el=>el===document.activeElement),name);
    await sheet.getByText('Desktop → Manage members',{exact:true}).waitFor();
    await button('Check invitation').click();
    await sheet.getByText(/may already be a member/).waitFor();
    await button('Reserve spot').click();
    await focused('Go back');
    await page.keyboard.press('Escape');
    await focused('Reserve spot');
    assert.deepEqual(invites,['status','check']);
    await button('Reserve spot').click();
    await page.keyboard.press('Tab');
    await focused('Confirm reservation');
    await page.keyboard.press('Enter');
    await sheet.getByText('Spot reserved. No email sent.').waitFor();
    if(pilot.emailLogin){
      const help=sheet.getByText(/Email sign-in is set up/);
      await help.waitFor();
      await page.setViewportSize({width:390,height:844});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const bounds=await help.boundingBox();
      for(const label of ['Copy invitation','Revoke invite']){
        const box=await button(label).boundingBox();
        assert.ok(bounds.y>=box.y+box.height,'Setup instructions must be below '+label);
      }
      await page.setViewportSize({width:1400,height:920});
      assert.equal(await button('Prepare email sign-in').count(),0);
    }
    await button('Copy invitation').click();
    await sheet.getByText(/Invitation copied/).waitFor();
    const invitation=await page.evaluate(()=>window.copied);
    assert.match(invitation,/studio.*guest@example.test/);
    assert.match(invitation,/spot is reserved/);
    assert.match(invitation,/The Prop Dragon team/);
    if(pilot.emailLogin)assert.match(invitation,/Continue with email/);
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/invites.png'});
    await button('Revoke invite').click();
    await focused('Keep invite');
    await page.keyboard.press('Enter');
    await focused('Revoke invite');
    assert.deepEqual(invites,['status','check','reserve']);
    await button('Revoke invite').click();
    await page.keyboard.press('Tab');
    await focused('Confirm revocation');
    await page.keyboard.press('Enter');
    await sheet.getByText(/Unused invite revoked/).waitFor();
    assert.deepEqual(invites,['status','check','reserve','revoke']);
    await sheet.getByRole('button',{name:'Close'}).click();
    await button('Account menu').click();
    assert.equal(reports,0);
    await button('Cloud metrics').click();
    const report=page.getByRole('dialog',{name:'Cloud metrics'});
    await report.getByText('$0.125',{exact:true}).waitFor();
    assert.equal(await report.locator('.totals b').last().innerText(),'1');
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/owner.png'});
    await report.getByRole('button',{name:'Refresh'}).click();
    await report.getByRole('alert').waitFor();
    assert.equal(await report.locator('table').count(),0);
    await page.keyboard.press('Escape');
    await button('Open model tools').click();
    await button('Google Drive').click();
    await button('Connect Google Drive').click();
    await page.locator('.cloud-entry').filter({hasText:file.name}).click();
    await page.locator('.drive-detail canvas').first().waitFor();
    assert.ok((await page.locator('.drive-browser').boundingBox()).width>=1380);
    await button('Open in Models').click();
    await page.locator('dialog.drive-browser[open]').waitFor({state:'detached'});
    await button('Play animation').waitFor();
    const download=page.waitForEvent('download');download.catch(()=>{});
    await button('Download GLB').click();
    const saved=await download;
    assert.equal(saved.suggestedFilename(),file.name);
    assert.ok(readFileSync(await saved.path()).equals(bytes));
    await button('Import to Prop Dragon…').click();
    await button('Import to Prop Dragon').waitFor();
    assert.ok(actions.every(d=>['list','driveStart','driveFinish'].includes(d.op)));
    await button('Import to Prop Dragon').click();
    await page.locator('.cloud-entry').filter({hasText:file.name}).waitFor();
    assert.deepEqual(actions.slice(-2).map(d=>d.op),['begin','write']);
    assert.equal(actions.at(-2).project,'test');
    assert.equal(actions.at(-2).name,file.name);
    assert.ok(Buffer.from(actions.at(-1).bytes,'base64').equals(bytes));
    assert.deepEqual(google,[['GET','/drive/v3/files'],['GET','/drive/v3/files/sample']]);
    await page.goto('about:blank');
    await page.goto(origin+'/studio#beta-invites');
    await button('Continue with Google').click();
    await sheet.getByText(/Admissions paused/).waitFor();
    assert.equal(await sheet.getByLabel('Email address').inputValue(),'');
    assert.deepEqual(invites,['status','check','reserve','revoke','status']);
    await page.goto('about:blank');
    await page.goto(origin+'/studio#cloud-metrics');
    await button('Continue with Google').click();
    await report.getByRole('alert').waitFor();
    assert.equal(reports,3);
    console.log('Owner Usage, Cloud metrics, invite confirmation, copy, revocation and Desktop link passed.');
    assert.deepEqual(errors,[]);
    console.log('Read-only Drive, local download and explicit cloud import verified with sample bytes.');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
