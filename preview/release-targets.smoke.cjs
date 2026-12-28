// Run against a disposable pilot build. All member and chat traffic is intercepted.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {validWorkspace}=require('../infra/starter/workspace.cjs');

async function run(){
  const html=readFileSync('dist/pilot/index.html','utf8');
  const {pilot,model}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1300,height:900}});
  page.setDefaultTimeout(7000);
  const errors=[],prompts=[],batches=[];
  let projects=[];
  const member={memberId:'fixture',hasModel:true,plan:'Community',folders:false,usage:{agent:{remaining:20},bonus:{remaining:0},render:{remaining:10}}};
  try{
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(model=>{
      sessionStorage.setItem('pilot',JSON.stringify({state:'test',verifier:'test',studio:true}));
      const files={'project.godot':'[application]\nconfig/name="Cove"','README.md':'Release targets: iPad, Apple TV\nPRIVATE CANARY','export_presets.cfg':'[preset.0]\nplatform="Web"',
        'lantern.glb':Uint8Array.from(atob(model),c=>c.charCodeAt(0))};
      window.showDirectoryPicker=async()=>({name:'Game',async *values(){
        for(const [name,data] of Object.entries(files))yield {kind:'file',name,getFile:async()=>new File([data],name,{lastModified:1})};
      }});
    },model);
    await page.route('**/*',async route=>{
      const r=route.request();
      const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
      const send=json=>route.fulfill({json,headers});
      if(r.url().startsWith(pilot.origin+'/studio'))return route.fulfill({body:html,contentType:'text/html'});
      if(r.method()==='OPTIONS')return send({});
      if(r.url()===pilot.domain+'/oauth2/token')return send({id_token:'test',expires_in:3600});
      if(r.url()===pilot.starter+'/starter'){
        const data=r.postDataJSON();
        assert.doesNotMatch(JSON.stringify(data),/PRIVATE CANARY|README\.md|export_presets/);
        if(data.op==='workspace')return send({workspace:true,projects});
        if(data.op==='saveProject'){
          assert.ok(validWorkspace(data));
          projects=[{key:data.key,rev:crypto.randomUUID(),...data.data}];
          return send({workspace:true,projects});
        }
        if(data.op==='organize'){
          batches.push(data.summary);
          return send({workspace:true,description:'Adventure',genre:'Exploration',directions:'Walk',tags:[['Lamp']]});
        }
        if(data.op==='chat'){prompts.push(data.prompt);return send({...member,answer:'Try a controller.'});}
        if(['join','account'].includes(data.op))return send(member);
        errors.push(data.op);
      }
      errors.push(r.url());return route.abort();
    });
    await page.goto(pilot.origin+'/studio?code=example&state=test');
    const button=name=>page.getByRole('button',{name,exact:true});
    const choices=page.getByRole('group',{name:'Release targets'});
    const choice=name=>choices.getByRole('button',{name,exact:true});
    const save=async()=>{
      await button('Save project details').click();
      await page.getByText(/Project details saved/).waitFor();
      await button('Close panel').click();
    };
    await button('Add Godot root').click();
    await choice('Use suggestions').waitFor();
    assert.equal(projects[0].platform,'');
    await page.getByRole('button',{name:/Enable auto-labeling/}).click();
    await page.getByText('Up to date').waitFor();
    assert.match(batches[0],/unconfirmed.*Web, iPad, Apple TV/);
    await choice('Use suggestions').click();
    await choice('Steam').click();
    await choices.getByText(/Touch-only/).waitFor();
    await choices.getByText(/Steam services/).waitFor();
    for(const width of [1300,390]){
      await page.setViewportSize({width,height:900});
      await choices.scrollIntoViewIfNeeded();
      assert.ok(await choices.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth));
      if(process.env.SHOTS)await choices.screenshot({path:process.env.SHOTS+'/pd-release-'+width+'.png'});
    }
    await page.setViewportSize({width:1300,height:900});
    await choice('iPad').click();
    await save();
    assert.equal(projects[0].platform,'Web, Apple TV, Steam');
    await button('Copper project chat').click();
    await page.getByRole('textbox',{name:'Ask Copper'}).fill('What controls should I support?');
    await page.locator('pd-browser-copper').getByRole('button',{name:'Ask Copper'}).click();
    await page.getByText('Try a controller.').waitFor();
    assert.match(prompts[0],/Release targets · Web, Apple TV, Steam/);
    assert.doesNotMatch(prompts[0],/iPad/);
    await button('Project settings').click();
    assert.equal(await choice('Steam').getAttribute('aria-pressed'),'true');
    await choice('TBD').click();
    await choices.getByText(/ignore suggestions/).waitFor();
    assert.equal(await choice('Steam').getAttribute('aria-pressed'),'false');
    await save();
    assert.equal(projects[0].platform,'TBD');
    await page.getByText(/Release targets · TBD/).waitFor();
    await button('Project settings').click();
    await choices.getByText(/ignore suggestions/).waitFor();
    await choice('Other').click();
    await page.getByLabel('Other release targets').fill('Meta Quest');
    await choice('Web').click();
    await save();
    assert.equal(projects[0].platform,'Web, Meta Quest');
    await button('Project settings').click();
    assert.equal(await page.getByLabel('Other release targets').inputValue(),'Meta Quest');
    await choice('Web').click();
    await choice('Other').click();
    await choice('Use suggestions').waitFor();
    await save();
    await page.getByText(/unconfirmed.*Web, iPad, Apple TV/).waitFor();
    assert.equal(batches.length,1);
    assert.deepEqual(errors,[]);
    console.log('Passed',browser.version(),'inference, conflict guidance, two sizes, persistence, Copper prompt, TBD, no extra batch');
  }catch(e){
    console.error(errors,(await page.locator('body').innerText()).slice(0,1500));
    throw e;
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
