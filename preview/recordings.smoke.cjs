// Fake camera and mic. Intercept every request and compare the approved media byte for byte.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const {randomUUID, createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const {valid} = require('../infra/starter/project-sync.cjs');
const html = readFileSync('dist/pilot/index.html', 'utf8');
const {pilot,model} = JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
console.log('Web Studio SHA-256', digest(html));

async function check(browser, kind, reconnect) {
  const page = await browser.newPage({viewport:{width:1450,height:930},serviceWorkers:'block'});
  page.setDefaultTimeout(12000);
  const button = name => page.getByRole('button',{name,exact:true});
  const project = {key:'pd-'+randomUUID(),rev:'created',name:'Harbor',genre:'Adventure',description:'',platform:'',directions:''};
  const member = {memberId:randomUUID(),plan:'Community',folders:false,hasModel:true,usage:{agent:{},render:{},bonus:{}}};
  const errors = [], entries = [], blocks = new Map();
  const totals = {stored:0,capacity:268435456,upload:0,download:0,transfer:1073741824};
  let puts = 0;
  function respond(req) {
    if (req.op==='join'||req.op==='account') return member;
    if (req.op==='workspace') return {workspace:true,projectSync:1,limit:1,projects:[project]};
    if(req.op==='library')return {workspace:true,items:[]};
    assert.equal(req.op,'projectSync');
    assert.ok(valid(req));
    assert.equal(req.key,project.key);
    const reply = {workspace:true,revision:String(entries.length),totals};
    if (req.action==='list') return {...reply,entries};
    if (req.action==='put') {
      const bytes=Buffer.from(req.bytes,'base64');
      assert.equal(digest(bytes),req.hash);
      puts++;
      blocks.set(req.hash,bytes);
      return {...reply,stored:true};
    }
    if (req.action==='get') return {...reply,bytes:blocks.get(req.hash).toString('base64')};
    assert.equal(req.action,'commit');
    const added=req.changes.map(({entry,nonce,base})=>({...entry,nonce,version:base+1,updated:Date.now()}));
    entries.push(...added);
    return {...reply,entries:added};
  }
  try {
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.WebSocket=class { close(){} send(){} };
      sessionStorage.setItem('pilot',JSON.stringify({state:'ok',verifier:'fixture',studio:true}));
    });
    await page.context().route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
      const send=json=>route.fulfill({json,headers});
      try {
        if(req.method()==='OPTIONS') return send({});
        if(url.origin===pilot.origin && url.pathname==='/studio') return route.fulfill({body:html,contentType:'text/html'});
        if(url.href===pilot.domain+'/oauth2/token') return send({id_token:'fixture',expires_in:3600});
        if(url.href===pilot.starter+'/starter') return send(respond(req.postDataJSON()));
        throw Error('Unexpected request to '+url.pathname);
      } catch(e) { errors.push(e.message);return route.abort(); }
    });
    await page.goto(pilot.origin+'/studio?code=fixture&state=ok');
    await page.locator('.switch select').selectOption(project.key);
    await button('Manage asset library').click();
    const panel=page.locator('pd-project-assets dialog[open]');
    page.once('dialog',d=>d.accept());
    await panel.locator('input[multiple]').setInputFiles({name:'Beacon.glb',mimeType:'model/gltf-binary',buffer:Buffer.from(model,'base64')});
    await panel.getByText(/Version 1/).first().waitFor();
    await button('Open model').click();
    await page.locator('.surface canvas').waitFor();
    if(!await page.locator('.model-tabs').isVisible()) await button('Toggle details').click();
    const video=kind==='animation';
    await page.locator('.model-tabs').getByText(video?'Animation':'Sounds',{exact:true}).click();
    if(video) await page.locator('gam-perform .launch:visible').click();
    else await button('New sound').click();
    const dialog=page.getByRole('dialog',{name:video?'Perform':'Add sound'});
    const claim=(await dialog.locator(video?'.privacy':'.head small').innerText()).trim();
    if(video) await dialog.getByText('Include microphone').click();
    const before=puts;
    await button(video?'Record camera':'Start recording').click();
    const stop=page.getByRole('button',{name:/Stop recording/});
    await stop.waitFor();
    await page.waitForTimeout(1450);
    await stop.click();
    if(!video) await dialog.getByLabel('Take name').fill('Test mic');
    const [download]=await Promise.all([page.waitForEvent('download'),button(video?'Save video':'Download WAV').click()]);
    const expected=readFileSync(await download.path());
    assert.ok(expected.length>44);
    const preSave=puts-before;
    if(reconnect) await page.context().setOffline(true);
    await button(video?'Save to Studio':'Save to project').click();
    if(video) await dialog.getByText(/Saved to Studio with directions/).waitFor();
    else await page.getByText('Saved in this project’s Studio.',{exact:true}).waitFor();
    const remove=reconnect&&!video;
    if(remove){
      await button('Remove saved copy').click();
      await button('Confirm removal').click();
      await page.getByText('Removed the saved copy from this project on this device.',{exact:true}).waitFor();
    }
    if(reconnect){
      await page.waitForTimeout(1500);
      assert.equal(puts,before);
      await page.context().setOffline(false);
    }
    await page.waitForTimeout(2200);
    assert.equal(preSave,0);
    assert.equal(puts,before,'Local take should never enter the Cloud queue');
    assert.equal(entries.length,1);
    if(reconnect){
      // Simulate an interrupted automatic upload from a pre-beta client.
      // Only the project queue contains this synthetic draft.
      const stale=randomUUID();
      await page.evaluate(async ({owner,key,id,kind})=>{
        const db=await new Promise((ok,no)=>{
          const req=indexedDB.open('pd-project-files-v1');
          req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
        });
        const entry={id,name:'Previous take',kind,source:'studio',note:'',tags:[],review:'',size:5,uses:0,
          file:{name:'old.wav',size:5,parts:['a'.repeat(64)]}};
        await new Promise((ok,no)=>{
          const tx=db.transaction('assets','readwrite');
          tx.oncomplete=ok;tx.onabort=()=>no(tx.error);
          tx.objectStore('assets').put({entry,token:id,studio:id,version:0,send:true,
            file:new File(['audio'],'old.wav'),pending:{entry,base:0,nonce:id}},[owner,key,id]);
        });
        db.close();
      },{owner:member.memberId,key:project.key,id:stale,kind});
      await page.goto(pilot.origin+'/studio?code=fixture&state=ok');
      await page.locator('.switch select').selectOption(project.key);
      await page.waitForFunction(async ({owner,key,id})=>new Promise(resolve=>{
        const req=indexedDB.open('pd-project-files-v1');
        req.onsuccess=()=>{
          const db=req.result,read=db.transaction('assets').objectStore('assets').get([owner,key,id]);
          read.onsuccess=()=>{db.close();resolve(!read.result);};
        };
      }),{owner:member.memberId,key:project.key,id:stale});
      assert.equal(puts,before);
      if(remove){
        await button('Manage asset library').click();
        assert.equal(await panel.getByLabel('Copy from Studio').locator('option:not(:disabled)').count(),0);
      await panel.locator('.privacy').click();
      const overview=page.getByRole('dialog',{name:'Privacy & reuse'});
      await overview.locator('.item').first().waitFor();
      await page.waitForFunction(()=>!document.querySelector('pd-privacy dialog[open] [role=status]'));
      assert.equal(await overview.locator('.item').filter({hasText:'This device only'}).count(),0);
      }
    }
    if(!remove){
      if(video&&!reconnect)await button('Close Perform').click();
      await page.getByRole('navigation',{name:'Workspace'}).getByRole('button',{name:'Models',exact:true}).click();
      await button('Manage asset library').click();
      async function checkOverview(copied){
        const start=puts;
        await panel.locator('.privacy').click();
        const overview=page.getByRole('dialog',{name:'Privacy & reuse'});
        const takes=overview.locator('.item').filter({hasText:'This device only'});
        await takes.first().waitFor();
        assert.match(await takes.first().innerText(),video?/Video/:/Sound/);
        const copy=overview.locator('.item').filter({hasText:'Separate Studio copy'});
        if(copied)await copy.filter({hasText:'Private Cloud · Synced'}).waitFor();
        assert.equal(await copy.count(),copied?1:0);
        await page.keyboard.press('Escape');
        await overview.waitFor({state:'hidden'});
        assert.equal(puts,start,'Privacy check must never upload a recording');
      }
      await checkOverview(false);
      const select=panel.getByLabel('Copy from Studio');
      for(const accept of [false,true]){
        const event=page.waitForEvent('dialog');
        page.once('dialog',d=>accept?d.accept():d.dismiss());
        await select.selectOption({index:1});
        assert.match((await event).message(),/microphone audio/);
        if(!accept){
          await page.waitForTimeout(1000);
          assert.equal(puts,before);
        }
      }
      // Originals also appear immediately. Wait for the copy's Cloud state,
      // since row count alone cannot distinguish a queued transfer.
      await panel.locator('.entry').filter({hasText:kind}).filter({hasText:'Cloud copy'}).first().waitFor({timeout:20000});
      const item=entries.find(x=>x.kind===kind);
      if(!item)console.error({kind,reconnect,puts,errors,entries:entries.map(e=>e.kind),panel:await panel.innerText()});
      assert.ok(item,'Confirmed Cloud copy must commit');
      const packed=Buffer.concat(item.file.parts.map(key=>blocks.get(key)));
      assert.ok(expected.equals(packed.subarray(8+packed.readUInt32LE(4))));
      await checkOverview(true);
    }
    if(!reconnect){
      // A different account in the same browser cannot select the first member's take.
      member.memberId=randomUUID();
      await page.goto(pilot.origin+'/studio?code=fixture&state=ok');
      await page.locator('.switch select').selectOption(project.key);
      await button('Manage asset library').click();
      await panel.getByText(/Version 1/).first().waitFor();
      assert.equal(await panel.getByLabel('Copy from Studio').locator('option:not(:disabled)').count(),0);
      await panel.locator('.privacy').click();
      const overview=page.getByRole('dialog',{name:'Privacy & reuse'});
      await overview.locator('.item').first().waitFor();
      await page.waitForFunction(()=>!document.querySelector('pd-privacy dialog[open] [role=status]'));
      assert.equal(await overview.locator('.item').filter({hasText:'This device only'}).count(),0);
    }
    console.log(kind,claim,{reconnect,remove,localMediaBlocks:preSave,explicitMediaBlocks:puts-before});
    assert.deepEqual(errors,[]);
  } finally {await page.context().close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,
    args:['--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  try{
    console.log('Browser',browser.version());
    for(const kind of ['animation','sound']) for(const reconnect of [false,true]){
      await check(browser,kind,reconnect);
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=2;});
