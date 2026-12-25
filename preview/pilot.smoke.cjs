// Exercise the real hosted build entirely offline with a synthetic member and Drive.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
async function run(){
  const origin='https://propdragon.aethercode.com', html=readFileSync('dist/pilot/index.html','utf8');
  const {model,pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const bytes=Buffer.from(model,'base64');
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1400,height:920}});
    page.setDefaultTimeout(10000);
    let reports=0;
    const actions=[],google=[],errors=[];
    const catalog={projects:[{name:'Workshop',id:'test',files:[]}],usage:{stored:0,download:0},limits:{storage:268435456,download:1073741824}};
    const file={id:'sample',name:'Example.glb',mimeType:'model/gltf-binary',size:String(bytes.length),modifiedTime:new Date().toISOString()};
    const button=name=>page.getByRole('button',{name,exact:true});
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      sessionStorage.setItem('pilot',JSON.stringify({state:'test',verifier:'verifier',studio:true}));
      window.open=()=>({location:{replace(){}},close(){}});
    });
    await page.route('**/*',async route=>{
      const r=route.request(),url=new URL(r.url());
      const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
      const send=json=>route.fulfill({json,headers});
      if(url.origin===origin)return route.fulfill({body:html,contentType:'text/html'});
      if(r.method()==='OPTIONS')return send({});
      if(url.href===pilot.domain+'/oauth2/token')return send({id_token:'fixture',expires_in:3600});
      if(url.href===pilot.starter+'/starter'){
        if(r.postDataJSON().op==='cloudMetrics'){
          assert.deepEqual(r.postDataJSON(),{op:'cloudMetrics'});
          if(++reports>1)return route.fulfill({headers,status:403,json:{error:'Owner access required.'}});
          return send({workspace:true,asOf:Date.now(),limit:9700000,committed:125000,attempts:7,
            tasks:[{task:'model',attempts:6,completed:5,input:700,output:81,committed:120000}]});
        }
        if(r.postDataJSON().op==='workspace')return send({workspace:true,projects:[]});
        return send({memberId:'owner',folders:true,hasModel:true,plan:'Community',usage:{owner:true,agent:{},render:{},bonus:{}}});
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
    await button('Google Drive').click();
    await button('Connect Google Drive').click();
    await page.locator('.cloud-entry').filter({hasText:file.name}).click();
    await page.locator('.drive-detail canvas').first().waitFor();
    assert.ok((await page.locator('.drive-browser').boundingBox()).width>=1380);
    await button('Open in Models').click();
    await page.locator('dialog.drive-browser[open]').waitFor({state:'detached'});
    await button('Play animation').waitFor();
    const download=page.waitForEvent('download');download.catch(()=>{});
    await button('Save local copy').click();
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
    assert.deepEqual(errors,[]);
    console.log('Read-only Drive, local download and explicit cloud import verified with sample bytes.');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
