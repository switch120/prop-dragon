// Run against dist/pilot/index.html in a fresh browser profile. Nothing goes to AWS.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFileSync,mkdtempSync,writeFileSync,unlinkSync,rmdirSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
async function run(){
  const html=readFileSync('dist/pilot/index.html','utf8');
  const {pilot,model}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  const dir=mkdtempSync(join(tmpdir(),'pd-picker-')),name='Picker test.pdanimation',path=join(dir,name);
  const data=Buffer.from(JSON.stringify({kind:'animation',title:'Picker test',notes:'Synthetic reference',meta:{duration:1,tracks:[]}}));
  const header=Buffer.alloc(8);header.write('PDS1');header.writeUInt32LE(data.length,4);
  const sample=Buffer.concat([header,data]);writeFileSync(path,sample);
  const second=join(dir,'Second.pdanimation'),third=join(dir,'Third.pdanimation');
  const glb=join(dir,'Dropped.glb'),bad=join(dir,'Broken.wav');
  writeFileSync(second,sample);writeFileSync(third,sample);
  writeFileSync(glb,Buffer.from(model,'base64'));writeFileSync(bad,'damaged');
  const errors=[],files=[],writes=[],requests=[],events=[];
  const catalog=()=>({projects:[{name:'Workshop',id:'test',files}],limits:{storage:268435456,download:1073741824},usage:{stored:0,download:0}});
  let pending;
  try{
    console.log('Browser',browser.version(),'pilot SHA-256',createHash('sha256').update(html).digest('hex'));
    const page=await browser.newPage({viewport:{width:1150,height:800}});
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',e=>{if(e.text().startsWith('file event:'))events.push(e.text());});
    await page.addInitScript(()=>{
      sessionStorage.setItem('pilot',JSON.stringify({state:'test',verifier:'test',studio:true}));
      for(const event of ['input','change','cancel'])document.addEventListener(event,e=>{
        if(e.target.type==='file')console.log('file event:'+event+' '+e.target.files.length);
      },true);
    });
    await page.route('**/*',async route=>{
      const r=route.request(),u=new URL(r.url());
      const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
      const send=json=>route.fulfill({json,headers});
      if(u.origin===pilot.origin)return route.fulfill({body:html,contentType:'text/html'});
      if(r.method()==='OPTIONS')return send({});
      if(u.href===pilot.domain+'/oauth2/token')return send({id_token:'test',expires_in:3600});
      if(u.href===pilot.starter+'/starter')return send({memberId:'owner',folders:true,hasModel:true,plan:'Community',usage:{agent:{},render:{},bonus:{}}});
      if(u.href===pilot.api+'/sync'){
        const d=r.postDataJSON();requests.push(d.op);
        if(d.op==='list')return send(catalog());
        if(d.op==='begin'){pending=d;return send({id:'file-'+files.length});}
        if(d.op==='write'){
          writes.push(Buffer.from(d.bytes,'base64'));
          files.push({name:pending.name,id:d.file,size:pending.size,sha:pending.sha,done:true,created:Date.now()});
          return send(catalog());
        }
      }
      errors.push(u.pathname);return route.abort();
    });
    await page.goto(pilot.origin+'/studio?code=example&state=test');
    const button=name=>page.getByRole('button',{name,exact:true});
    const panel=page.locator('dialog.cloud-panel[open]');
    await button('Open model tools').click();
    await button('Cloud folder').click();
    const upload=button('Upload asset');
    await upload.waitFor();
    async function pick(input){
      const start=Date.now();
      const [chooser]=await Promise.all([page.waitForEvent('filechooser'),upload.click()]);
      console.log('Chooser ready',Date.now()-start,'ms');
      assert.ok(chooser.isMultiple());
      await chooser.setFiles(input);
    }
    await pick([]);
    assert.equal(requests.filter(op=>op==='begin').length,0);
    await pick(path);
    await panel.getByText(name,{exact:true}).waitFor();
    assert.ok(writes[0].equals(sample));
    assert.equal(files[0].sha,createHash('sha256').update(sample).digest('base64url'));
    console.log('File picker path passed, exact bytes. Events:',events);
    const client=await page.context().newCDPSession(page);
    async function drag(locator,paths,allowed=true,backdrop=false){
      await locator.scrollIntoViewIfNeeded();
      const box=await locator.boundingBox();
      const x=backdrop?1:Math.round(box.x+box.width/2),y=backdrop?1:Math.round(box.y+box.height/2);
      const send=type=>client.send('Input.dispatchDragEvent',{type,x,y,data:{items:[],files:paths,dragOperationsMask:1}});
      const sustained=process.env.PD_DRAG==='sustained';
      await page.evaluate(()=>{
        window.dragTrace=[];
        const ctrl=new AbortController();
        window.stopDragTrace=()=>ctrl.abort();
        for(const type of ['dragenter','dragleave','dragover','drop'])
          document.addEventListener(type,e=>window.dragTrace.push([type,e.target.tagName,e.dataTransfer.files.length]),
            {capture:true,signal:ctrl.signal});
      });
      await send('dragEnter');await send('dragOver');
      if(allowed)await page.locator('.cloud-hover').waitFor();
      else assert.equal(await page.locator('.cloud-hover').count(),0);
      // Cover both immediate release and a pointer that remains over the
      // target as the hint changes. Never auto-retry a failed quick drop.
      if(sustained){await send('dragOver');await send('dragOver');}
      await send('drop');
      try{await page.locator('.cloud-hover').waitFor({state:'detached'});}
      finally{
        const trace=await page.evaluate(()=>{window.stopDragTrace();return window.dragTrace;});
        console.log(sustained?'Sustained drag':'Quick drag',JSON.stringify(trace));
      }
    }
    await pick([path,second]);
    await panel.getByText('Uploaded 1 of 2 to Workshop.').waitFor();
    assert.match(await panel.getByRole('alert').innerText(),/name already in use/);
    await panel.getByLabel('Search cloud assets').fill('no match');
    await drag(panel.locator('.cloud-upload'),[glb,bad,path,third]);
    await panel.getByText('Uploaded 2 of 4 to Workshop.').waitFor();
    const error=await panel.getByRole('alert').innerText();
    assert.match(error,/Broken.wav.*damaged/);assert.match(error,/Picker test.*already in use/);
    assert.equal(await panel.locator('.cloud-entry').count(),4);
    assert.ok(writes[2].equals(readFileSync(glb)));assert.ok(writes[3].equals(sample));
    await drag(panel,[dir]);
    await panel.getByText(/Folders cannot be uploaded/).waitFor();
    await button('Close folder').click();
    const row=page.locator('.source-row[data-cloud-drop]');
    await drag(row,[join(dir,'Third.pdanimation')]);
    await panel.getByText('Uploaded 0 of 1 to Workshop.').waitFor();
    await button('Close folder').click();
    writeFileSync(join(dir,'Sidebar.pdanimation'),sample);
    await drag(row,[join(dir,'Sidebar.pdanimation')]);
    await panel.getByText('Uploaded 1 of 1 to Workshop.').waitFor();
    assert.ok(writes[4].equals(sample));
    await drag(panel,[path],false,true);
    await button('Close folder').click();
    await button('Google Drive').click();
    await drag(panel,[path],false);
    await button('Connect Google Drive').waitFor();
    assert.equal(requests.filter(op=>op==='begin').length,5);
    assert.equal(writes.length,5);
    assert.deepEqual(errors,[]);
    console.log('Brave/Chromium multi-pick, real disk drops on panel and sidebar, partial success, duplicates, directory, backdrop and Drive guards passed.');
  }finally{
    await browser.close();
    for(const p of [path,second,third,glb,bad,join(dir,'Sidebar.pdanimation')]){
      try{unlinkSync(p);}catch(e){if(e.code!=='ENOENT')throw e;}
    }
    rmdirSync(dir);
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
