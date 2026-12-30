const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const {tmpdir}=require('node:os');
const {mkdtempSync,readFileSync,mkdirSync,copyFileSync,writeFileSync}=require('node:fs');

// Reach the large-source threshold with JSON whitespace. Keep the binary mesh
// and animation identical to the small sample used by the rest of this test.
function largeSample(dir){
  const source=readFileSync(resolve(process.env.SAMPLES,'rig.glb'));
  const json=source.readUInt32LE(12),padding=16*1024*1024-source.length;
  const bytes=Buffer.concat([source.subarray(0,20+json),Buffer.alloc(padding,32),source.subarray(20+json)]);
  bytes.writeUInt32LE(bytes.length,8);
  bytes.writeUInt32LE(json+padding,12);
  const file=resolve(dir,'rig.glb');
  writeFileSync(file,bytes);
  return file;
}

async function run(){
  const dir=mkdtempSync(resolve(tmpdir(),'prop-dragon-web-'));
  const rig=largeSample(dir);
  console.log(dir);
  for(const name of ['My Drive','Team Drive']){
    mkdirSync(resolve(dir,name));
    copyFileSync(resolve(process.env.SAMPLES,'rig.glb'),resolve(dir,name,name+'.glb'));
  }
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  try{
    const file=resolve(process.env.PREVIEW||'dist/preview/index.html');
    for(const hosted of [false,true]){
      const page=await browser.newPage({viewport:{width:1320,height:840},reducedMotion:'reduce'});
      const requests=[],errors=[];
      const url=hosted?'https://preview.example.test/':pathToFileURL(file).href;
      await page.route('**/*',route=>{
        const u=route.request().url();
        if(u===url&&hosted)return route.fulfill({contentType:'text/html',body:readFileSync(file)});
        if(u===url||/^(blob|data):/.test(u))return route.continue();
        requests.push(u.slice(0,90));return route.abort();
      });
      page.on('pageerror',e=>errors.push(e.message.slice(0,140)));
      page.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,190));errors.push(m.text().slice(0,190));}});
      await page.addInitScript(available=>{
        window.dragon={member(){throw Error('Desktop IPC used in browser')},companion(){throw Error('Desktop companion used in browser')}};
        window.prompts=[];window.destroyed=0;
        Object.defineProperty(window,'LanguageModel',{value:{
          availability:async()=>available?'available':'downloadable',
          create:async()=>({prompt:async text=>{
            window.prompts.push(text);
            if(text.includes('Fail'))throw Error('Unavailable');
            return 'On-device reply';
          },destroy(){window.destroyed++;}})
        }});
      },hosted);
      const button=name=>page.getByRole('button',{name,exact:true});
      page.setDefaultTimeout(11000);
      await page.goto(url);
      await page.locator('[data-edition=browser] main canvas').first().waitFor();
      assert.equal(await page.locator('pd-companion').count(),0);
      await button('Play animation').waitFor();
      for(const name of ['Metrics','Usage','Register project folder','Render GLB','Prepare to share'])
        assert.equal(await button(name).count(),0,name);
      await page.setViewportSize({width:390,height:812});
      await page.getByRole('navigation').waitFor();
      assert(await page.evaluate(()=>{
        const rail=document.querySelector('.rail');
        return scrollY===0&&rail.scrollWidth<=rail.clientWidth+1&&
          document.querySelector('main').getBoundingClientRect().top<innerHeight/2&&document.body.scrollWidth<=innerWidth;
      }));
      await page.setViewportSize({width:1320,height:840});
      const maps=button('Maps'),category=page.getByLabel('Asset category',{exact:true});
      const filter=page.getByLabel('Filter by category',{exact:true});
      assert.equal(await button('Environments').count(),0);
      await maps.click();
      await page.getByText('No maps yet',{exact:true}).waitFor();
      await button('Browse models').click();
      await category.selectOption('Maps');
      await button('Filter by Maps').waitFor();
      await maps.click();
      await page.getByText('Open a map and choose Free fly to explore.').waitFor();
      await button('Free fly').waitFor();
      await page.locator('nav [aria-label=Models][aria-current=page]').waitFor();
      assert.equal(await filter.inputValue(),'Maps');
      await button('Free fly').click();
      await page.keyboard.press('Escape');
      await button('Free fly').waitFor();
      await category.selectOption('+');
      await page.getByLabel('Category name').fill('Puzzle pieces');
      await button('Use category').click();
      await page.waitForFunction(()=>document.querySelector('[aria-label="Filter by category"]').value==='Puzzle Pieces');
      assert.equal(await category.inputValue(),'Puzzle Pieces');
      assert.equal(await page.locator('.model-row').count(),1);
      await category.selectOption('');
      await filter.selectOption('');
      await maps.click();
      await page.getByText('No maps yet',{exact:true}).waitFor();
      await button('Browse models').click();
      await button('Play animation').waitFor();
      await page.screenshot({path:dir+'/wide.png'});
      await button('Play animation').click();
      await page.waitForFunction(()=>+document.querySelector('.timeline input').value>0);
      await button('Pause').click();
      await button('Rigging').click();
      const toggle=page.locator('.art-actions').getByRole('button',{name:'Textures',exact:true});
      await toggle.click();
      await page.locator('.art-actions button[aria-pressed=false]').waitFor();
      assert.equal(await toggle.getAttribute('aria-pressed'),'false');
      await page.waitForTimeout(250);
      await page.screenshot({path:dir+'/rig.png'});
      await button('Mesh').click();await page.locator('.art-actions button:disabled').waitFor();await button('Mesh').click();
      await button('Model').click();
      const download=page.waitForEvent('download');
      await button('Download image (PNG)').click();
      assert.match((await download).suggestedFilename(),/png$/);
      await page.locator('header input[type=file]').setInputFiles(rig);
      await page.getByRole('heading',{name:'rig.glb'}).waitFor();
      await button('Play animation').waitFor();
      await category.selectOption('+');
      await page.getByLabel('Category name').fill('Robots');
      await button('Use category').click();
      await button('Filter by Robots').click();
      await button('Checks for Robots').click();
      await page.locator('gam-performance .caption').filter({hasText:'1 open'}).waitFor();
      assert.equal(await page.getByLabel('Checks category').inputValue(),'Robots');
      await button('Clear filters').click();
      await button('Models').click();
      await button('Play animation').waitFor();
      await category.selectOption('');
      await filter.selectOption('');
      await button('Ask Copper').click();
      await page.locator('pd-browser-copper textarea').first().fill('How can I improve this rig?');
      await button('Copy for my AI').click();
      if(hosted){
        await button('Ask on device').click();
        await page.getByText('On-device reply',{exact:true}).waitFor();
        await require('./copper-avatar.cjs')(page.locator('pd-browser-copper .local-reply .copper-by'));
        await page.locator('pd-browser-copper textarea').first().fill('Fail');
        await button('Ask on device').click();
        await page.getByText(/On-device AI unavailable/).waitFor();
        assert.deepEqual(await page.evaluate(()=>[prompts.length,destroyed,prompts[0].includes('rig.glb')]),[2,2,false]);
      }else assert.equal(await button('Ask on device').count(),0);
      await button('Get Desktop').click();
      await page.getByRole('dialog').waitFor();
      if(process.env.PREVIEW){
        const installer=page.getByRole('link',{name:'Download Local for Mac'});
        assert.equal(await installer.getAttribute('href'),'Prop-Dragon-Local.zip');
      }
      await button('Close download').click();
      await button('Studio').click();
      await button('Sound').click();
      assert.equal(await button('Openverse').count(),0);
      await button('Community').click();
      await button('Library').click();
      await page.getByText('Prop Dragon starters').waitFor();
      await button('Project checks').click();
      const guide=page.locator('gam-performance .guide');
      await page.locator('gam-performance .caption').filter({hasText:'1 open'}).waitFor();
      const promptsBefore=await page.evaluate(()=>window.prompts.length);
      await page.getByLabel('Finding type',{exact:true}).selectOption('Large source');
      await button('Guided review').click();
      await guide.getByRole('heading',{name:'rig.glb',exact:true}).waitFor();
      const preview=guide.locator('.thumb.model img');
      await preview.waitFor();
      assert(await preview.evaluate(async img=>{await img.decode();return img.naturalWidth>0&&img.src.startsWith('data:image/');}));
      await page.setViewportSize({width:390,height:812});
      assert(await page.locator('gam-performance .desk').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.setViewportSize({width:1320,height:840});
      await button('Technical').click();
      await button('Compare a copy').click();
      const pair=page.locator('gam-performance dialog[open]');
      const choose=pair.locator('input[type=file]');
      await choose.setInputFiles(rig);
      await pair.getByText(/Both files are identical/).waitFor();
      await choose.setInputFiles(resolve(process.env.SAMPLES,'rig.glb'));
      await pair.locator('.decision a').waitFor();
      const view=pair.locator('.source-view canvas');
      assert.equal(await view.count(),2);
      const link=pair.getByRole('button',{name:'Link views'});
      await pair.locator('.comparison').evaluate(el=>el.scrollTop=0);
      const turn=async delta=>{
        const box=await view.first().boundingBox();
        const x=box.x+box.width/2,y=box.y+box.height/2;
        await page.mouse.move(x,y);await page.mouse.down();
        await page.mouse.move(x+delta,y+30,{steps:6});await page.mouse.up();
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      };
      await view.last().screenshot();
      const before=await view.last().screenshot();
      await turn(75);
      const linked=await view.last().screenshot();
      assert(!before.equals(linked),'Orbiting A must also rotate B');
      await link.click();
      await pair.locator('[aria-label="Link views"][aria-pressed=false]').waitFor();
      await turn(-50);
      assert(linked.equals(await view.last().screenshot()),'Unlinked B stays in place');
      await pair.locator('.timing summary').click();
      await pair.getByLabel('Route and device').fill('Synthetic route');
      await pair.getByLabel('Original (ms/frame)').fill('20');
      await pair.getByLabel('Copy (ms/frame)').fill('15');
      await button('Add to note').click();
      assert.match(await pair.locator('textarea').inputValue(),/20 ms.*15 ms/);
      await button('Keep flagged').click();
      await pair.getByText(/Saved on this device/).waitFor();
      await pair.getByRole('button',{name:/Choose copy/}).click();
      await pair.getByRole('button',{name:'Choose GLB copy'}).waitFor();
      assert.equal(await pair.locator('.subject').count(),0,'Temporary files are not prepared review sets');
      await choose.setInputFiles(resolve(process.env.SAMPLES,'rig.glb'));
      await pair.locator('.decision a').waitFor();
      assert.match(await pair.locator('textarea').inputValue(),/20 ms.*15 ms/);
      await page.keyboard.press('Escape');
      await pair.waitFor({state:'hidden'});
      await guide.getByRole('button',{name:'Ask Copper'}).click();
      const draft=page.locator('pd-browser-copper').getByLabel('Ask Copper');
      assert.match(await draft.inputValue(),/measurements.*Large source.*16\.0 MiB/);
      await button('Back to Checks').click();
      await guide.getByRole('heading',{name:'rig.glb',exact:true}).waitFor();
      assert.equal(await page.getByLabel('Finding type',{exact:true}).inputValue(),'Large source');
      assert.equal(await button('Technical').getAttribute('aria-pressed'),'true');
      assert.equal(await page.evaluate(()=>window.prompts.length),promptsBefore);
      assert.deepEqual(requests,[]);
      await button('Models').click();
      await button('Play animation').waitFor();
      await button('New project').click();
      await page.getByLabel('Project name',{exact:true}).fill('Harbor');
      await button('Create project').click();
      await page.getByText('No supported assets yet').waitFor();
      await button('Choose Godot folder').waitFor();
      await button('Project assets').waitFor();
      await button('Sources').waitFor();
      const project=page.getByLabel('Project',{exact:true});
      const harbor=await project.inputValue();
      for(const name of ['My Drive','Team Drive']){
        await button('Link a folder').click();
        if(name==='Team Drive')await page.getByLabel('Storage provider').selectOption('Dropbox');
        const picker=page.waitForEvent('filechooser');
        await button('Choose synced folder').click();
        await (await picker).setFiles(resolve(dir,name));
        await page.getByRole('heading',{name:name+'.glb'}).waitFor();
        await button('Play animation').waitFor();
      }
      await page.screenshot({path:dir+'/providers.png'});
      await button('Community').click();
      await button('Prepare to share').click();
      await page.getByLabel('Sign your work').fill('Fixture');
      await page.getByLabel('Source and rights holder').fill('Workshop sample');
      await page.getByRole('checkbox',{name:/I have permission/}).check();
      const [archive]=await Promise.all([page.waitForEvent('download'),button('Export local ZIP').click()]);
      const {unzipSync}=await import('three/examples/jsm/libs/fflate.module.js');
      const files=unzipSync(readFileSync(await archive.path()));
      assert.deepEqual(Buffer.from(files['model-1.glb']),readFileSync(resolve(dir,'Team Drive','Team Drive.glb')));
      assert.equal(JSON.parse(Buffer.from(files['manifest.json'])).components[0].title,'Team Drive.glb');
      await button('Models').click();
      await project.selectOption('browser');
      await page.getByRole('heading',{name:'rig.glb'}).waitFor();
      assert.equal(await button('Unlink My Drive').count(),0);
      await project.selectOption(harbor);
      await page.locator('.source-row').filter({hasText:'My Drive'}).click();
      await page.getByRole('heading',{name:'My Drive.glb'}).waitFor();
      await button('Unlink My Drive').click();
      await page.getByText('No supported assets yet').waitFor();
      await page.reload();
      await project.selectOption(harbor);
      await page.locator('.source-row').filter({hasText:'Reconnect'}).waitFor();
      await project.selectOption('browser');
      await button('Play animation').waitFor();
      await page.setViewportSize({width:390,height:844});
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:dir+'/narrow.png',fullPage:true});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
      console.log(hosted?'HTTPS fixture':'Local file','passed, no external requests');
      await page.close();
    }
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
