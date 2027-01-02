// Offline Google callback and starter responses. Block every other request.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {glb,fitted}=require('../infra/starter/model.cjs');
const assert=require('node:assert/strict');
async function run(){
  const html=readFileSync('dist/pilot/index.html','utf8');
  const {pilot:p}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const studio=p.origin+'/studio',errors=[],ops=[];
  const model=fitted('lantern','{"body":"CA773A","trim":"005354","accent":"FCE598","height":1.1}');
  const bytes=glb(model);
  const chunks=new Map();
  let hold,holdHistory,failProbe=false;
  const versions=[{version:1,surface:'Copper',parts:model.parts,note:'Original model'}];
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1400,height:920}});
  page.setDefaultTimeout(8500);
  page.on('pageerror',e=>errors.push(e.message));
  const member={memberId:require('node:crypto').randomUUID(),folders:false,plan:'Community',hasModel:false,optedIn:false,
    usage:{agent:{remaining:60},bonus:{remaining:0},render:{remaining:50},monthlyReset:'2027-01-01'}};
  const button=name=>page.getByRole('button',{name,exact:true});
  const mockEvents=()=>{
    window.WebSocket=class {
      constructor(){queueMicrotask(()=>this.onopen());}
      close(){}
      send(raw){
        const msg=JSON.parse(raw),frame=data=>this.onmessage({data:JSON.stringify(data)});
        if(msg.type==='connection_init')frame({type:'connection_ack'});
        if(msg.type==='subscribe'){
          window.creationChanged=()=>frame({type:'data',id:msg.id,event:'{"kind":"creations"}'});
          frame({type:'subscribe_success',id:msg.id});
        }
      }
    };
  };
  const headers={'access-control-allow-origin':p.origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
  try{
    let creator={displayName:'',studioName:'',avatar:'initials',bio:'',experience:'',role:''},projects=[];
    let assigned='';
    const older={title:'Copper lantern',key:'0000000000000#legacy',kind:'original'};
    const handle=async route=>{
      const r=route.request(),url=new URL(r.url());
      const send=json=>route.fulfill({headers,json});
      if(url.origin===p.origin&&url.pathname==='/studio')return route.fulfill({contentType:'text/html',body:html});
      if(r.method()==='OPTIONS')return send({});
      if(url.href.startsWith(p.domain+'/oauth2/authorize?')){
        assert.equal(url.searchParams.get('redirect_uri'),studio);
        assert.equal(url.searchParams.get('code_challenge_method'),'S256');
        return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+studio+'?code=sample&amp;state='+url.searchParams.get('state')+'">'});
      }
      if(url.href===p.domain+'/oauth2/token'){
        assert.equal(new URLSearchParams(r.postData()).get('redirect_uri'),studio);
        return send({id_token:'sample',expires_in:3000});
      }
      if(url.href===p.starter+'/starter'){
        assert.equal(r.headers().authorization,'Bearer sample');
        const data=r.postDataJSON();ops.push(data.op);
        if(data.op==='workspace')return send({workspace:true,creator,projects,creationSync:1});
        if(data.op==='saveCreator'){creator=data.data;assert.equal(creator.avatar,'leaf');return send({workspace:true,creator});}
        if(data.op==='saveProject'){projects=[{...data.data,key:data.key,rev:'test'}];return send({workspace:true,projects});}
        if(data.op==='library'){
          assert.ok(data.project==='unassigned'||data.project===projects[0].key);
          return send({workspace:true,items:(assigned||'unassigned')===data.project?[{...older,project:assigned}]:[]});
        }
        if(data.op==='gallery')return send({workspace:true,items:[]});
        if(data.op==='assignCreation'){
          assert.equal(data.key,older.key);assert.equal(data.project,projects[0].key);
          assigned=data.project;return send({workspace:true,project:assigned});
        }
        if(data.op==='putPieces'){
          const hashes=data.pieces.map(value=>{
            const hash=require('node:crypto').createHash('sha256').update(value,'base64').digest('hex');
            chunks.set(hash,value);return hash;
          });
          return send({workspace:true,hashes});
        }
        if(data.op==='getPieces')return send({workspace:true,pieces:data.pieces.map(h=>chunks.get(h))});
        if(data.op==='history'&&data.target){
          const revision=versions[data.target-1];
          return send({workspace:true,key:data.key,revision,name:'Copper lantern.glb',bytes:glb({...model,parts:revision.parts}).toString('base64')});
        }
        if(data.op==='history'&&data.after){
          if(failProbe&&r.frame().page()===page){
            failProbe=false;
            return route.fulfill({headers,status:429,json:{error:'Retry later'}});
          }
          const rows=data.after<versions.length?[versions.at(-1)]:[];
          if(holdHistory&&r.frame().page()===page){
            const wait=holdHistory;holdHistory=undefined;await wait();
          }
          return send({workspace:true,rows});
        }
        if(data.op==='history')return send({workspace:true,rows:[...versions].reverse()});
        if(['creation','revise','rollback'].includes(data.op)){
          if(data.op!=='creation'){
            if(hold){const wait=hold;hold=undefined;await wait;}
            if(data.base!==versions.length)return route.fulfill({headers,status:409,json:{error:'A newer version exists. Open version history to load it.'}});
            versions.push({surface:'Web',checkpoint:data.checkpoint,version:versions.length+1,note:data.note||'Restored v'+data.target,
              work:data.target?versions[data.target-1].work:data.work??versions.at(-1).work,
              parts:data.parts||versions[data.target-1].parts,at:Date.now()});
          }
          const revision=versions.at(-1);
          return send({workspace:true,key:data.key,revision,name:'Copper lantern.glb',bytes:glb({...model,parts:revision.parts}).toString('base64')});
        }
        if(data.op==='organize'){
          assert.match(data.summary,/1 models/);
          assert.doesNotMatch(JSON.stringify(data),/Private data|My Gear/);
          if(ops.filter(op=>op==='organize').length>1){
            assert.deepEqual(data.items,['gd player.gd']);
            return send({workspace:true,description:'Changed',genre:'Adventure',directions:'Jump',tags:[['Movement']]});
          }
          assert.equal(data.items.length,2);
          assert.ok(!JSON.stringify(data).includes('Private data'));
          return send({workspace:true,description:'Collect objects',genre:'Adventure',directions:'Jump',
            categories:data.items.map(item=>item.startsWith('glb ')?'Light Sources':''),
            tags:data.items.map(item=>item.startsWith('glb ')?['Prop']:['Player'])});
        }
        if(['model','chat'].includes(data.op))assert.equal(data.provider,'propdragon-v1');
        if(data.op==='chat')assert.equal(data.kind,ops.filter(o=>o==='chat').length===1?'custom':'deep');
        if(data.op==='updates')member.optedIn=data.enabled;
        if(data.op==='chat')return send({...member,answer:'Drag the GLB into the Godot project.'});
        if(data.op==='model'||data.op==='restore'){
          member.hasModel=true;
          return send({...member,name:'Copper lantern.glb',bytes:bytes.toString('base64')});
        }
        return send(member);
      }
      errors.push(url.pathname);return route.abort();
    };
    await page.route('**/*',handle);
    await page.addInitScript(mockEvents);
    await page.addInitScript(()=>{
      const interval=window.setInterval;
      window.setInterval=(fn,ms,...rest)=>{
        if(ms===15000)window.rescan=fn;
        return interval(fn,ms,...rest);
      };
    });
    await page.goto(studio);
    assert.equal(ops.length,0);
    await button('Continue with Google').click();
    await button('Skip tour').click();
    await page.locator('pd-studio-home').waitFor();
    await button('New project').click();
    await page.getByRole('textbox',{name:'Project name',exact:true}).fill('Lantern Quest');
    await button('Create project').click();
    await button('My Creations').click();
    await page.getByText('Made for Lantern Quest').waitFor();
    await page.getByText('No models assigned to Lantern Quest yet').waitFor();
    assert.equal(await button('Open Copper lantern').count(),0);
    await button('Find earlier models in Project settings').click();
    await button('Preview Copper lantern').click();
    await page.locator('.earlier-preview').getByText(/triangles/).waitFor();
    assert(!assigned,'Preview must leave the earlier model unassigned');
    await button('Assign…').click();
    await button('Assign to Lantern Quest').click();
    await button('Open My Creations').click();
    await button('Open Copper lantern').waitFor();
    const portable=page.waitForEvent('download');
    await button('Save locally…').click();
    assert.deepEqual(readFileSync(await (await portable).path()),bytes);
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/library.png'});
    await button('Open Copper lantern').click();
    await page.getByRole('heading',{name:'Copper lantern.glb'}).waitFor();
    if(process.env.PD_RETURN_CHECK){
      const duplicate=button('Duplicate to My Creations'),compare=button('Compare with another GLB');
      await duplicate.waitFor();
      await compare.waitFor();
      const box=await duplicate.boundingBox();
      assert(box.y>=0&&box.y+box.height<=page.viewportSize().height&&box.y<(await compare.boundingBox()).y);
      if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/model-actions.png'});
      await duplicate.click();
      await page.getByRole('dialog',{name:'Duplicate to My Creations'}).getByRole('button',{name:'Cancel'}).click();
      assert(!ops.includes('duplicate'));
      member.hasModel=true;
      await page.goto(studio);
      await button('Continue with Google').click();
      const home=page.locator('pd-studio-home');
      await home.getByRole('heading',{name:'Copper lantern',exact:true}).waitFor();
      assert.match(await home.innerText(),/Lantern Quest · My Creations/);
      await button('Open model').click();
      await page.getByRole('heading',{name:'Copper lantern.glb'}).waitFor();
      assert.deepEqual(errors,[]);
      console.log('Earlier model preview, assignment, project recovery and reopen passed.');
      return;
    }
    const download=page.waitForEvent('download');
    const picker=page.locator('pd-revisions #part-picker');
    await picker.waitFor();
    assert(await picker.evaluate(el=>el.getBoundingClientRect().bottom<=el.closest('.inspector').getBoundingClientRect().bottom));
    assert.match(await page.locator('pd-revisions').innerText(),/Other viewers may light/);
    await button('Download GLB · v1').click();
    const savedV1=await download;
    assert.equal(savedV1.suggestedFilename(),'Copper lantern-v1.glb');
    assert.deepEqual(readFileSync(await savedV1.path()),bytes);
    await button('Tint #61c9b8').click();
    await page.getByText('Changes waiting to sync',{exact:true}).waitFor();
    assert(await button('Download GLB · v1').isDisabled());
    await button('Position & size').click();
    const width=page.locator('pd-revisions').getByLabel('Width',{exact:true});
    await width.fill('1.44');await width.press('Tab');
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/editor.png'});
    await page.getByText('Model version 2',{exact:true}).waitFor();
    assert.equal(versions[1].parts[0][1],'61c9b8');
    assert.equal(versions[1].parts[0][5],1.44);
    assert.equal(versions[1].note,'Autosave');
    const newFile=page.waitForEvent('download');
    await button('Download GLB · v2').click();
    assert.deepEqual(readFileSync(await (await newFile).path()),glb({...model,parts:versions[1].parts}));
    await button('Version history').click();
    await button('Preview version 1').click();
    await button('Restore as v3').waitFor();
    const original=page.waitForEvent('download');
    await button('Download GLB · v1').click();
    assert.deepEqual(readFileSync(await (await original).path()),bytes);
    assert.equal(versions.length,2);
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/versions.png'});
    await button('Restore as v3').click();
    await page.getByText('Model version 3',{exact:true}).waitFor();
    const restored=page.waitForEvent('download');
    await button('Download GLB · v3').click();
    assert.deepEqual(readFileSync(await (await restored).path()),bytes);
    await button('My Creations').click();
    await button('Open Copper lantern').click();
    await page.getByText('Model version 3',{exact:true}).waitFor();
    await button('Version history').click();
    await button('Preview version 2').waitFor();
    await button('Version history').click();
    // Keep native source files private. Optional fixtures come from an
    // external folder, never the static Studio bundle.
    const folder=process.env.PD_REVISION_FIXTURE;
    let files=[];
    await page.context().setOffline(true);
    if(folder){
      files=require('node:fs').readdirSync(folder).filter(f=>/\.(blend|glb|pdrig|pdanimation|wav)$/.test(f));
      assert.equal(files.length,5);
      await page.getByLabel('Version files').setInputFiles(files.map(f=>folder+'/'+f));
      await button('View Blender edit').click();
      await page.getByText(/2 bones · Handle sway/).waitFor();
      await button('Close preview').click();
    }
    await button('Split view').click();
    const copper=page.locator('pd-browser-copper');
    await copper.getByLabel('Ask Copper').fill('How do I import the lantern?');
    await copper.getByRole('button',{name:'Ask Copper',exact:true}).click();
    await copper.getByText(/Drag the GLB/).waitFor();
    await require('./copper-avatar.cjs')(copper.locator('.local-reply .copper-by'));
    await button('Model only').click();
    await page.context().setOffline(false);
    await page.getByText('Model version 4',{exact:true}).waitFor();
    assert.deepEqual(versions[3].work.counts,folder?[1,1,1,1,1]:[0,0,0,0,1]);
    await button('Version history').click();
    await button('Preview version 3').click();
    await button('Restore as v5').click();
    await page.getByText('Model version 5',{exact:true}).waitFor();
    await page.locator('pd-revisions .bundle strong').waitFor({state:'detached'});
    await button('Version history').click();
    await button('Preview version 4').click();
    await button('Restore as v6').click();
    await page.getByText('Model version 6',{exact:true}).waitFor();
    await page.locator('pd-revisions .bundle strong').filter({hasText:'Copper reply'}).waitFor();
    assert.ok(ops.includes('getPieces'));
    if(folder){
      for(const file of files.filter(f=>/\.(glb|blend)$/.test(f))){
        const saved=page.waitForEvent('download');
        await button('Download '+file).click();
        assert.deepEqual(readFileSync(await (await saved).path()),readFileSync(folder+'/'+file));
      }
    }
    await button('Split view').click();
    await copper.getByText(/How do I import the lantern/).waitFor();
    await copper.getByText(/Drag the GLB/).waitFor();
    await require('./copper-avatar.cjs')(copper.locator('.local-reply .copper-by'));
    await button('Model only').click();
    // A checkpoint is useful even immediately after an autosave.
    await page.getByLabel('Version note').fill('Before lighting');
    await button('Save checkpoint').click();
    await page.getByText('Synced · v7',{exact:true}).waitFor();
    assert.equal(versions[6].checkpoint,true);
    assert.equal(versions[6].note,'Before lighting');
    assert.deepEqual(versions[6].work,versions[5].work);
    member.hasModel=true;
    const other=await browser.newPage({viewport:{width:1400,height:920}});
    other.setDefaultTimeout(10000);
    other.on('pageerror',e=>errors.push(e.message));
    const second=name=>other.getByRole('button',{name,exact:true});
    await other.route('**/*',handle);
    await other.addInitScript(mockEvents);
    await other.goto(studio);
    await second('Continue with Google').click();
    await other.getByRole('combobox',{name:'Project',exact:true}).selectOption(assigned);
    await second('My Creations').click();
    await second('Open Copper lantern').click();
    await other.getByText('Synced · v7',{exact:true}).waitFor();
    await other.context().setOffline(true);
    await second('Tint #79acf8').click();
    await button('Tint #61c9b8').click();
    await page.getByText('Synced · v8',{exact:true}).waitFor();
    await other.context().setOffline(false);
    await other.getByRole('alert').getByText('Edits on two devices').waitFor();
    await other.getByLabel('Model sync').getByText('Edits on two devices').waitFor();
    assert.equal(versions.length,8);
    assert.equal(versions[7].parts[0][1],'61c9b8');
    if(process.env.SHOTS)await other.screenshot({path:process.env.SHOTS+'/conflict.png'});
    // Hold the v8 snapshot until a second forced check arrives. Focus and
    // creation notifications both request a forced history probe.
    let releaseHistory;
    const blocked=new Promise(resolve=>releaseHistory=resolve);
    const started=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Missing initial history check')),8500);
      holdHistory=()=>{clearTimeout(timer);resolve();return blocked;};
    });
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await started;
    await second('Keep my edits').click();
    await other.getByText('Synced · v9',{exact:true}).waitFor();
    assert.equal(versions[8].parts[0][1],'79acf8');
    // Resume without manually opening history. A width edit and finish can merge.
    await page.bringToFront();
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    releaseHistory();
    await page.getByText('Synced · v9',{exact:true}).waitFor({timeout:4500});
    if(p.eventHost){
      // No second notification, focus or reconnect to rescue this failed read.
      failProbe=true;
      await page.evaluate(()=>window.creationChanged());
      await page.getByText(/Cannot check for updates/).waitFor();
      await page.getByText('Synced · v9',{exact:true}).waitFor({timeout:17000});
    }
    await other.context().setOffline(true);
    await second('Position & size').click();
    const otherWidth=other.locator('pd-revisions').getByLabel('Width',{exact:true});
    await otherWidth.fill('1.51');await otherWidth.press('Tab');
    await button('Tint #b395ef').click();
    await page.getByText('Synced · v10',{exact:true}).waitFor();
    await other.context().setOffline(false);
    await other.getByText('Synced · v11',{exact:true}).waitFor();
    assert.equal(versions[10].parts[0][1],'b395ef');
    assert.equal(versions[10].parts[0][5],1.51);
    assert.deepEqual(versions[10].work,versions[6].work);
    // A second edit during an outstanding request must survive its acknowledgement.
    let finish;
    hold=new Promise(resolve=>finish=resolve);
    await second('Tint #e58b52').click();
    await other.getByText('Syncing…',{exact:true}).waitFor();
    await second('Tint #e0c969').click();
    finish();
    await other.getByText('Synced · v13',{exact:true}).waitFor();
    assert.equal(versions[11].parts[0][1],'e58b52');
    assert.equal(versions[12].parts[0][1],'e0c969');
    // Drop the page with an offline draft. Reload and sign in again, so
    // the test cannot pass through in-memory state or a manual save.
    const swatch=second('Tint #79acf8'),status=other.getByLabel('Model sync');
    await swatch.scrollIntoViewIfNeeded();
    const position=await swatch.boundingBox();
    await other.context().setOffline(true);
    await status.getByText(/Offline · v13 last synced/).waitFor({timeout:2000});
    assert.deepEqual(await swatch.boundingBox(),position);
    await swatch.click();
    await status.getByText(/Draft saved in this browser[.] Safe to close/).waitFor();
    assert(await second('Save checkpoint').isDisabled());
    await other.reload();
    await other.context().setOffline(false);
    await second('Continue with Google').click();
    await other.getByRole('combobox',{name:'Project',exact:true}).selectOption(assigned);
    await second('My Creations').click();
    await second('Open Copper lantern').click();
    await other.getByText('Synced · v14',{exact:true}).waitFor();
    assert.equal(versions[13].parts[0][1],'79acf8');
    assert.deepEqual(versions[13].work,versions[6].work);
    // Deny only the model draft. A delayed retry must never replace the warning.
    await other.context().setOffline(true);
    await other.evaluate(()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(this===localStorage&&key.startsWith('pd.model.'))throw new DOMException('Full','QuotaExceededError');
        return write.call(this,key,value);
      };
    });
    const quitBlocked=()=>other.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
    await second('Tint #b395ef').click();
    await status.getByText(/Unsaved changes/).waitFor();
    await other.waitForTimeout(2000);
    assert.match(await status.innerText(),/Keep Studio open until synced/);
    assert(await quitBlocked());
    await other.context().setOffline(false);
    await other.getByText('Synced · v15',{exact:true}).waitFor();
    assert.equal(versions[14].parts[0][1],'b395ef');
    assert(!await quitBlocked());
    await other.close();
    console.log('Autosaves, offline restart, checkpoint, concurrent edits, live refresh and disjoint merge passed.');
    await button('Account menu').click();
    await button('Creator profile').click();
    await page.getByLabel('Display name').fill('Test developer');
    await button('Avatar leaf').click();
    await button('Save creator profile').click();
    await page.getByText(/Profile saved/).waitFor();
    await button('Close panel').click();
    await button('Project settings').click();
    await page.locator('pd-workbench dialog[open]').getByRole('textbox',{name:'Project name',exact:true}).fill('Game Jam');
    await button('Save project details').click();
    await page.getByText(/Project details saved/).waitFor();
    await button('Close panel').click();
    await page.evaluate(()=>Object.defineProperty(window,'showDirectoryPicker',{value:undefined,configurable:true}));
    const dir=require('node:fs').mkdtempSync('/private/tmp/pd-game-');
    try{
      const write=(name,data)=>require('node:fs').writeFileSync(dir+'/'+name,data);
      write('project.godot','[application]\nconfig/name="Lantern Walk"\nconfig/features=PackedStringArray("4.6")\n[input]\njump={\n}\n');
      write('lantern.glb',bytes);
      write('player.gd','func test():\n    print(Input.is_key_pressed(KEY_B)) # Private data');
      for(const name of ['project.godot','lantern.glb','player.gd'])require('node:fs').utimesSync(dir+'/'+name,1730000000,1730000000);
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),button('Add Godot root').click()]);
      await picker.setFiles(dir);
      await page.locator('pd-workbench dialog[open]').getByText('Lantern Walk',{exact:true}).first().waitFor();
      await page.getByRole('button',{name:/Enable auto-labeling/}).click();
      await page.getByText('Up to date').waitFor();
      assert.equal(await page.getByLabel('Genre',{exact:true}).inputValue(),'Adventure');
      if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/project.png'});
      await page.setViewportSize({width:390,height:780});
      if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/small-project.png'});
      assert.ok(await page.locator('pd-workbench dialog[open]').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.setViewportSize({width:1400,height:920});
      const selected=await page.getByRole('combobox',{name:'Project',exact:true}).inputValue();
      await page.evaluate(({body,assets})=>{
        window.source=assets;
        const dir={name:'Firefly',kind:'directory',async *values(){
          for(const [name,content,mtime] of window.source){
            yield {name,kind:'file',getFile:async()=>new File([name==='lantern.glb'?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):content],name,{lastModified:mtime})};
          }
        }};
        Object.defineProperty(window,'showDirectoryPicker',{value:async()=>dir,configurable:true});
      },{body:bytes.toString('base64'),assets:['project.godot','lantern.glb','player.gd'].map(name=>[name,name.endsWith('.glb')?'':readFileSync(dir+'/'+name,'utf8'),require('node:fs').statSync(dir+'/'+name).mtime.getTime()])});
      await button('Refresh folder').click();
      // The second picker chose the same game under a different folder name.
      const links=page.getByRole('dialog',{name:'Review folder links'});
      await links.waitFor();
      assert.match(await links.innerText(),/pd-game-[^/]+\/project\.godot → Firefly\/project\.godot/);
      await links.getByRole('button',{name:'Relink and reconnect'}).click();
      await button('Project settings').click();
      await page.getByText('Watching while viewing models',{exact:false}).waitFor();
      await button('Close panel').click();
      // Opening a creation now preserves its parent project and selection.
      // Choose the actual Godot file before checking its classification.
      await page.locator('.library').getByText('lantern.glb',{exact:true}).click();
      // A model with no dense-geometry warning still supports a local comparison.
      const localCopy=glb(fitted('lantern','{"body":"4080CC","trim":"005354","accent":"FCE598","height":1.1}'));
      const comparison=page.getByRole('dialog',{name:'Compare with another GLB'});
      const compare=async name=>{
        await button('Compare with another GLB').click();
        await comparison.locator('input[type=file]').setInputFiles({name,mimeType:'model/gltf-binary',buffer:localCopy});
        await comparison.getByRole('link',{name:'Download B'}).waitFor();
      };
      await compare('trial.glb');
      const privateNote=comparison.getByLabel('Optimization feedback');
      await privateNote.fill('Check trim.');
      await button('Prefer B').click();
      await comparison.getByText(/Saved on this device/).waitFor();
      await privateNote.fill('Check trim and silhouette.');
      await page.keyboard.press('Escape');
      await comparison.waitFor({state:'hidden'});
      const record=page.locator('pd-comparison-history details').filter({hasText:'trial.glb'});
      await record.locator('summary').click();
      await record.getByText('Check trim and silhouette.',{exact:true}).waitFor();
      await compare('renamed.glb');
      assert.equal(await privateNote.inputValue(),'Check trim and silhouette.');
      assert.equal(await button('Prefer B').getAttribute('aria-pressed'),'true');
      await page.keyboard.press('Escape');
      await comparison.waitFor({state:'hidden'});
      const category=page.getByLabel('Asset category',{exact:true});
      await category.locator('option').filter({hasText:'Suggested · Light Sources'}).waitFor({state:'attached'});
      await category.selectOption('+');
      await page.getByLabel('Category name').fill('My Gear');
      await button('Use category').click();
      await button('Filter by My Gear').waitFor();
      await page.evaluate(async()=>{window.source[2][1]+='\n# change';window.source[2][2]+=5000;await window.rescan();});
      await page.locator('.folder-check').getByText(/Changed · player.gd/).waitFor();
      await button('Check folder').click();
      await page.locator('.folder-check').getByText(/No asset changes detected/).waitFor();
      await page.waitForFunction(()=>Object.values(localStorage).some(v=>v.includes('Movement')));
      await page.evaluate(()=>window.rescan());
      const select=page.getByRole('combobox',{name:'Project',exact:true});
      await select.selectOption('browser');
      await select.selectOption(selected);
      await button('Filter by My Gear').waitFor();
      assert.equal(await category.inputValue(),'My Gear');
      await button('Project settings').click();
      await page.getByText('Watching while viewing models',{exact:false}).waitFor();
      const catalog=page.locator('pd-workbench details[open]').filter({has:page.locator('summary',{hasText:'Catalog'})});
      await catalog.getByLabel('Search project catalog').waitFor();
      await page.getByText('gd · Movement').waitFor();
      await page.getByText('glb · My Gear · Prop').waitFor();
      await page.getByRole('button',{name:/Review Godot guidance/}).click();
      await page.getByText(/Show players their current controls/).waitFor();
      await page.getByText(/Support remappable controls/).waitFor();
      assert.equal(ops.filter(op=>op==='organize').length,2);
      assert.equal(ops.includes('model'),false);
      assert.deepEqual(errors,[]);
      console.log('Model edits, exported GLBs, history, non-destructive restore, reopen, profile, project settings, Godot folder, explicit batch, mobile and Checks passed.');
    }finally{require('node:fs').rmSync(dir,{recursive:true,force:true});}
  }catch(e){if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/failed.png'});console.error(ops,errors,await page.evaluate(()=>document.visibilityState),(await page.locator('pd-revisions').allInnerTexts()).join('').slice(0,330));throw e;}
  finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
