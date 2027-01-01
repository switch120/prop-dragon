'use strict';
// Run after build:web and build:api. A disposable project exercises the
// Desktop index, live source validation and local-only check decisions.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {service}=require('../desktop/native.cjs');
const {fixture,hash}=require('../tests/check-fixture.cjs');

async function run(){
  const tmp=fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(),'pd-checks-')));
  const home=join(tmp,'home'),game=join(tmp,'game'),port=19378,origin='http://127.0.0.1:'+port;
  const api=service(process.cwd(),home,tmp,port);
  let browser;
  try{
    fs.mkdirSync(home,{mode:0o700});
    fs.writeFileSync(join(home,'projects.json'),'{}');
    fs.mkdirSync(join(game,'assets'),{recursive:true});
    fs.writeFileSync(join(game,'project.godot'),'config_version=5\n[application]\nconfig/name="Workshop test"\n');
    const original=fixture(110000,16*1024*1024),copy=fixture(2000),file='assets/door.glb';
    fs.writeFileSync(join(game,file),original);
    const project=await api.add(game);
    const folder=join(home,'optimizations',project);
    fs.mkdirSync(folder,{recursive:true});
    const pair={file,name:'Door',source:hash(original),digest:hash(copy),dependencies:{},bytes:original.length,
      optimized:copy.length,originalTriangles:110001,triangles:2001,caution:'Check the latch. Separate it from the panel.',clips:[],joints:0};
    fs.writeFileSync(join(folder,pair.digest+'.glb'),copy);
    fs.writeFileSync(join(folder,'index.json'),JSON.stringify({game:'Workshop',items:[
      {...pair,digest:'a'.repeat(64),file:'assets/other.glb'},pair]}));
    await api.start();
    browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1100,height:760},serviceWorkers:'block'});
    page.setDefaultTimeout(12000);
    const errors=[],media=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin||req.method()!=='GET'&&!(req.method()==='POST'&&url.pathname==='/api/copper/library/'+project+'/checks')){
        errors.push(req.method()+' '+url.pathname);return route.abort();
      }
      if(url.pathname.includes('/optimizations/'))media.push(url.pathname.split('/').slice(-2).join('/'));
      return route.continue({headers:{...req.headers(),'X-Desktop-Session':api.key}});
    });
    await page.addInitScript(id=>localStorage.setItem('project',id),project);
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async text=>{if(window.blockCopy)throw Error('blocked');window.copied=text;}
    }}));
    await page.goto(origin+'/');
    const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
    await button('Project checks',page.getByRole('navigation',{name:'Workspace'})).click();
    const checks=page.locator('gam-performance');
    await checks.locator('summary').filter({hasText:'Dense geometry'}).click();
    const review=page.getByRole('dialog',{name:'Copper review'});
    await button('Review with Copper',checks).click();
    await review.getByText(/Check the latch/).waitFor();
    await review.getByText(/fewer triangles/).waitFor();
    assert.deepEqual(media,[pair.digest+'/a',pair.digest+'/b']);
    await review.getByRole('button',{name:/Latch/}).click();
    await button('A · Original',review).click();
    await review.getByText(/Saved on this device/).waitFor();
    await review.getByText(/Game engineering should own/).waitFor();
    await button('Add note',review).click();
    await review.getByLabel('Optimization feedback').fill('Private route timing');
    await review.getByText('Note saved on this device.').waitFor();
    const sheet=page.getByRole('dialog',{name:'Handle with my agent'}),draft=sheet.getByLabel('Agent prompt');
    await button('Handle with my agent',review).click();
    const prompt=await draft.inputValue();
    for(const s of [file,pair.source,pair.digest,pair.caution,'Prefer A','game engineering','Mark reviewed','next check, Large source?','what went wrong','repeated placements','without splitting the file','copper_review_assets','Panel','Latch'])
      assert(prompt.includes(s),s);
    assert(!prompt.includes('Private route timing')&&!prompt.includes(tmp));
    if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'agent-wide.png')});
    await button('Copy prompt',sheet).click();
    assert.equal(await page.evaluate(()=>window.copied),prompt);
    await sheet.getByRole('checkbox').check();
    await page.waitForFunction(()=>document.querySelector('pd-check-handoff textarea')?.value.includes('Private route timing'));
    await page.setViewportSize({width:390,height:780});
    assert(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'agent-narrow.png')});
    await page.evaluate(()=>window.blockCopy=true);
    await button('Copy prompt',sheet).click();
    await sheet.getByText(/Select Copy/).waitFor();
    assert(await draft.evaluate(el=>el.selectionStart===0&&el.selectionEnd===el.value.length));
    await page.keyboard.press('Escape');
    await sheet.waitFor({state:'hidden'});
    await page.setViewportSize({width:1100,height:760});
    await button('Handle with my agent',review).click();
    assert.equal(await draft.inputValue(),prompt);
    const saved=page.waitForEvent('download');
    await button('Save text file',sheet).click();
    assert.equal(fs.readFileSync(await (await saved).path(),'utf8'),prompt+'\n');
    await button('Back to review',sheet).click();
    const next=button('Review next check →',review);
    assert.equal(await next.count(),0);
    const log=review.locator('.check-log');
    await log.locator('summary').click();
    await log.getByLabel('Review decision').selectOption('measure');
    await button('Save decision',log).click();
    await log.locator('summary').filter({hasText:'Deferred pending measurement'}).waitFor();
    assert.equal(await next.count(),0);
    const {checkLedger,record}=require('../dist/api/check-ledger');
    const {scan}=require('../dist/api/scan'),{findings}=require('../dist/api/finding-queue');
    const store=await checkLedger(home,game),state=await store.read();
    const dense=findings((await scan(game)).assets,state.choices).find(f=>f.rule==='dense');
    assert.equal(dense.ack,false);
    assert(!JSON.stringify(state).includes('Private route timing'));
    await store.commit(state.revision,choices=>record(choices,dense,{disposition:'engineering',reason:'Preserve the latch attachment.'}));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await log.getByText(/Preserve the latch attachment/).waitFor();
    await log.locator('summary').click();
    await button('Mark reviewed',review).click();
    await review.getByText(/Next up · Door · Large source/).waitFor();
    if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'reviewed.png')});
    await button('Reopen check',review).click();
    await next.waitFor({state:'hidden'});
    await button('Close review',review).click();
    await button('Review with Copper',checks).click();
    await review.locator('button[aria-pressed=true]').filter({hasText:'A · Original'}).waitFor();
    await page.keyboard.press('Escape');
    await review.waitFor({state:'hidden'});
    // An equal-size change must invalidate the comparison and hide old advice.
    const changed=Buffer.from(original);changed.writeFloatLE(0.75,changed.length-6*110000-24);
    fs.writeFileSync(join(game,file),changed);
    await button('Review with Copper',checks).click();
    await review.getByText(/Couldn’t verify the saved comparison/).waitFor();
    assert.equal(await review.locator('canvas').count(),0);
    assert.equal(await review.getByText(/Check the latch/).count(),0);
    await button('Handle with my agent',review).click();
    assert.doesNotMatch(await draft.inputValue(),/Check the latch|Private route timing|Prefer A/);
    assert.equal(media.at(-1),pair.digest+'/a');
    await button('Back to review',sheet).click();
    await button('Mark reviewed',review).click();
    await next.click();
    await review.getByRole('heading',{name:'Door · Large source'}).waitFor();
    assert.equal(await next.count(),0);
    await button('Handle with my agent',review).click();
    assert.match(await draft.inputValue(),/Large source/);
    await button('Back to review',sheet).click();
    await button('Mark reviewed',review).click();
    await next.click();
    await review.waitFor({state:'hidden'});
    await checks.getByRole('button',{name:'No direct link',exact:true,pressed:true}).waitFor();
    assert.deepEqual(fs.readFileSync(join(game,file)),changed);
    assert.deepEqual(errors,[]);
    console.log('Passed native check review, verified pair, preference, reopen and stale source.');
  }finally{await browser?.close();await api.stop();fs.rmSync(tmp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
