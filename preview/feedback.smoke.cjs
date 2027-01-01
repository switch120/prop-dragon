'use strict';
// Exercise the built UI and native service against a private disposable game.
// Simulate only the provider, desktop bridge and the user's dialog choices.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
const {service}=require('../desktop/native.cjs');
const {permits}=require('../desktop/host.cjs');
const {gameChanges}=require('../dist/api/game-changes');
const {render}=require('../dist/api/feedback-render');
async function main(){
  const tmp=fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(),'pd-review-')));
  const home=join(tmp,'home'),game=join(tmp,'game'),file=join(game,'foot.wav');
  const port=19372,origin='http://127.0.0.1:'+port;
  let browser,page,calls=0;
  const operation=['fade',30,75];
  const api=service(process.cwd(),home,tmp,port,undefined,async message=>{
    assert.equal(message.task,'discuss');assert.deepEqual(message.images,[]);
    if(message.prompt.includes('Game run')){
      assert.match(message.prompt,/averageFps/);assert.match(message.prompt,/previous/);
      assert.doesNotMatch(message.prompt,/foot.wav|Footsteps|secret|res:\/\/|private|branch|abcdef/);
      calls++;
      return {output:{reply:'Compare the same scene again with the same frame cap.'}};
    }
    assert.match(message.prompt,/Fade the footstep/);
    return {output:{reply:JSON.stringify({1:operation,2:operation})}};
  });
  try{
    for(const path of [home,game])fs.mkdirSync(path,{mode:0o700});
    fs.writeFileSync(join(game,'project.godot'),'config_version=5\n[application]\nconfig/name="Footsteps"\n');
    // Leave a silent tail so the preview is still active while stepping through Checks.
    const b=Buffer.alloc(44+32000*2*6);
    b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
    b.writeUInt32LE(32000,24);b.writeUInt32LE(64000,28);b.writeUInt16LE(2,32);
    b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
    for(let i=0;i<3200;i++)b.writeInt16LE(Math.round(Math.sin(i*0.3)*Math.sin(i*0.005)*18000*(1-i/3900)),44+2*i);
    fs.writeFileSync(file,b);
    const second=join(game,'slide.wav');
    fs.writeFileSync(second,b);
    fs.writeFileSync(join(home,'projects.json'),'{}');
    // Only the path is recognized. This game has no supported throw scripts.
    const supplies=join(game,'assets','supplies');
    fs.mkdirSync(supplies,{recursive:true});
    const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.write('JSON',16);
    const bin=Buffer.alloc(36);bin.writeFloatLE(1,12);bin.writeFloatLE(1,28);
    const triangle=require('../dist/api/glb').serialize(header,{asset:{version:'2.0'},buffers:[{byteLength:36}],
      bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',max:[1,1,0],min:[0,0,0]}],
      meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}]},[bin]);
    fs.writeFileSync(join(supplies,'snare.glb'),triangle);
    const project=await api.add(game);
    const dir=join(home,'game-runs',project);
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    for(const [i,mean] of [60,52].entries()){
      const start=Date.now()-300000*(2-i),id=start+'-'+randomUUID();
      const report={id,project,start,outcome:'Stopped',importMs:850,playMs:50000,mean,min:mean-7,below30:0,below60:12,
        samples:50,stride:1,series:Array.from({length:50},(_,j)=>mean+Math.round(7*Math.sin(j))),lowAtMs:4500,
        git:{branch:'secret',commit:'a'.repeat(40),dirty:true},warnings:1,errors:0,
        issues:[{type:'WARNING',phase:'running',atMs:111,location:'res://private.gd:3'}]};
      fs.writeFileSync(join(dir,id+'.json'),JSON.stringify(report));
    }
    await api.start();
    const headers={'X-Desktop-Session':api.key};
    const get=async path=>{
      const res=await fetch(origin+path,{headers,redirect:'error'});
      assert(res.ok,path+' '+res.status);return res.json();
    };
    const doc=await get('/api/projects/'+project),asset=doc.assets.find(a=>a.path==='foot.wav');
    assert(asset);
    const row={asset:asset.id,id:randomUUID(),name:'Footstep',kind:'sound',path:asset.path,version:asset.version,
      dependencies:asset.referenceVersions??{},capture:{},use:'Walking',note:'Fade the footstep from 30 to 75 ms.',
      state:'queued',updated:new Date().toISOString()};
    browser=await chromium.launch({headless:true,executablePath:process.env.PW_CHROMIUM});
    page=await browser.newPage({viewport:{width:1170,height:820}});
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?
      route.continue({headers:{...route.request().headers(),...headers}}):route.abort());
    const confirmations=[];
    await page.exposeFunction('change',async request=>{
      assert(permits(origin+'/','boot',origin+'/',true,'gameChanges',request,true));
      return {value:await gameChanges(home,request,({key})=>get('/api/copper/library/'+project+'/feedback/approved/'+key),
        async(title,details)=>{
          assert(details.includes(game)&&details.includes('foot.wav'));
          confirmations.push(title);
          return confirmations.length>1;
        },()=>api.online())};
    });
    const other=doc.assets.find(a=>a.path==='slide.wav');
    const slide={...row,asset:other.id,id:randomUUID(),name:'Slide',path:other.path,version:other.version,
      dependencies:other.referenceVersions??{},note:'Fade the tail to leave space for the next footfall.',use:'Slide along the floor'};
    const prop=doc.assets.find(a=>a.path==='assets/supplies/snare.glb');
    const model={...row,asset:prop.id,id:randomUUID(),name:'Snare',kind:'model',path:prop.path,
      version:prop.version,dependencies:prop.referenceVersions??{},note:'Ease into flight',use:'Throwable'};
    await page.addInitScript(({project,row,slide,model})=>{
      if(location.protocol!=='http:')return;
      const scenario=location.hash;
      localStorage.setItem('project',project);
      localStorage.setItem('pd.feedback.v1.'+JSON.stringify(['local',project]),JSON.stringify({pass:0,passes:[scenario?[model]:[row,slide]]}));
      window.dragon={gameChanges:req=>scenario==='#compatible'&&req.action==='status'?
        Promise.resolve({value:{undo:[],canPatchThrows:true}}):window.change(req),progress:()=>()=>{},settings:()=>()=>{},
        playGame:async()=>({value:{phase:'running',project,report:{id:'fixture-run'}}}),
        stopGame:async id=>id==='fixture-run'?{value:{phase:'idle'}}:{error:'Unknown run'},
        status:async()=>({value:{native:true,godot:true,reports:{},version:'test'}})};
    },{project,row,slide,model});
    const button=name=>page.getByRole('button',{name,exact:true});
    await page.goto(origin+'/');
    await button('Project checks').click();
    await page.getByLabel('Checks category').selectOption('Sounds');
    const checks=page.locator('gam-performance');
    await checks.locator('summary').filter({hasText:'No direct link'}).click();
    await checks.locator('.thumb.sound gam-wave svg').nth(1).waitFor();
    await checks.getByRole('button',{name:'View guide'}).first().click();
    await checks.locator('.guide .thumb.sound gam-wave svg').waitFor();
    assert.equal(await checks.locator('.listen.sounding').count(),0);
    await checks.locator('.listen').click();
    await checks.locator('.listen.sounding').waitFor();
    await button('Next asset').click();
    await checks.getByText('Asset 2 of 2').waitFor();
    await button('Previous').click();
    await checks.getByText('Asset 1 of 2').waitFor();
    assert.equal(await checks.locator('.listen.sounding').count(),0,'Moving on stops the previous audition');
    await button('Models').click();
    await button('Feedback queue').click();
    const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,name+'.png')});};
    const routes=join(game,'catalog_swaps','sounds.json');
    fs.mkdirSync(join(game,'catalog_swaps'),{recursive:true});
    fs.writeFileSync(routes,'{"foot.wav":"slide.wav"}');
    await button('Preview changes · 2').click();
    await page.getByText(/This cue is redirected/).waitFor();
    assert.equal(await page.getByRole('checkbox',{name:'Footstep',exact:true}).isChecked(),false);
    assert.equal(await page.getByRole('checkbox',{name:'Slide',exact:true}).isChecked(),true);
    await button('Cancel').click();
    fs.unlinkSync(routes);
    await button('Preview changes · 2').click();
    await button('Generate copies').waitFor();
    assert.equal(await page.getByText(/Applying this WAV changes every use/).count(),2);
    await button('Generate copies').click();
    await button('Edit note').click();
    await page.locator('pd-feedback textarea').first().waitFor();
    await button('Cancel').click();
    await button('Approve & next').click();
    await page.getByRole('heading',{name:'Slide',exact:true}).waitFor();
    await button('Approve copy').waitFor();
    await button('Apply to game · 1').waitFor();
    await shot('review');
    await button('Approve copy').click();
    await button('Apply to game · 2').waitFor();
    const changes=page.getByRole('dialog',{name:'Changes',exact:true});
    await button('Changes').click();
    await changes.getByText('Current review pass · 2').waitFor();
    await changes.getByText('Game files · 0').waitFor();
    const readable=async()=>assert(await changes.locator('.change-entry').evaluateAll(rows=>rows.length>=2&&
      rows.every(row=>row.clientWidth>220&&row.scrollHeight<=row.clientHeight+1&&row.scrollWidth<=row.clientWidth+1)));
    await readable();
    await shot('proposals');
    await button('Close changes').click();
    const box=page.getByRole('checkbox',{name:'Apply Slide'});
    await box.uncheck();await button('Apply to game · 1').waitFor();
    await box.check();
    assert.deepEqual(fs.readFileSync(file),b);
    await button('Apply to game · 2').click();
    await page.getByText('Cancelled. No game files changed.').waitFor();
    assert.deepEqual(fs.readFileSync(file),b);
    await button('Apply to game · 2').click();
    await button('Undo last batch').waitFor();
    assert.deepEqual(fs.readFileSync(file),render(b,operation).candidate);
    assert.deepEqual(fs.readFileSync(second),render(b,operation).candidate);
    await page.getByText('Applied',{exact:true}).first().waitFor();
    await button('Changes').click();
    await changes.getByText('Game files · 2').waitFor();
    assert.equal(await changes.getByText('Applied',{exact:true}).count(),2);
    await readable();
    await shot('applied');
    // The approval must be rechecked immediately, before the next library scan.
    const applied=fs.readFileSync(file),outside=Buffer.from(applied);
    outside.writeInt16LE(1200,88);
    fs.writeFileSync(file,outside);
    await changes.getByRole('button',{name:'Refresh',exact:true}).click();
    await changes.getByText('Changed on disk',{exact:true}).waitFor();
    await changes.getByText('Needs review',{exact:true}).waitFor();
    assert.equal(await changes.getByText('Approved, waiting to apply').count(),0);
    assert.equal(await changes.getByText('Applied',{exact:true}).count(),1);
    assert.deepEqual(fs.readFileSync(file),outside);
    fs.writeFileSync(file,applied);
    await changes.getByRole('button',{name:'Refresh',exact:true}).click();
    await changes.getByText('Current review pass · 0').waitFor();
    assert.equal(await changes.getByText('Applied',{exact:true}).count(),2);
    await button('Close changes').click();
    await button('Play game').click();
    await button('Stop game').waitFor();
    assert(await button('Undo last batch').isDisabled());
    await button('Stop game').click();
    await button('Run history').click();
    await button('Analyze with Copper').click();
    await button('Send to Copper').waitFor();
    assert(!(await page.locator('pd-run-history pre').innerText()).includes('secret'));
    await shot('consent');
    assert.equal(calls,0);
    await button('Send to Copper').click();
    const advice=page.getByText('Compare the same scene again with the same frame cap.');
    await advice.waitFor();
    await shot('history');
    await button('Close run history').click();
    await button('Run history').click();
    await advice.waitFor();
    await page.getByText('secret',{exact:true}).waitFor();
    assert.equal(calls,1);
    await button('Close run history').click();
    await button('Undo last batch').click();
    await page.getByText(/Restored 2 files/).waitFor();
    assert.deepEqual(fs.readFileSync(file),b);
    assert.deepEqual(fs.readFileSync(second),b);
    await button('Changes').click();
    await changes.getByText('Game files · 2').waitFor();
    assert.equal(await changes.getByText('Original restored',{exact:true}).count(),2);
    await changes.getByText('Current review pass · 0').waitFor();
    await changes.getByText(/Restored · /).waitFor();
    await readable();
    await button('Close changes').click();
    await button('Apply to game · 0').waitFor();
    assert.equal(await button('Undo last batch').count(),0);
    await page.setViewportSize({width:1050,height:710});
    await shot('compact');
    assert(await page.locator('header').first().evaluate(el=>el.scrollWidth<=el.clientWidth));
    await button('Previous item').click();
    await page.getByRole('heading',{name:'Footstep',exact:true}).waitFor();
    await page.setViewportSize({width:1750,height:960});
    await shot('wide');
    assert.equal(confirmations.length,3);
    for(const scenario of ['unknown','compatible']){
      await page.goto('about:blank');
      await page.goto(origin+'/#'+scenario);
      await button('Feedback queue').click();
      await button('Preview changes · 1').click();
      const scale=page.getByLabel('Flight scale',{exact:true});
      await scale.waitFor();
      if(scenario==='unknown'){
        await page.getByText(/no verified flight settings/).waitFor();
        assert.equal(await scale.inputValue(),'1');
        assert.equal(await button('Use game settings').count(),0);
      }else{
        await page.getByText(/Game settings matched/).waitFor();
        assert.equal(await scale.inputValue(),'0.85');
        await scale.fill('');
        await page.getByText(/Use scales from/).waitFor();
        assert(await button('Generate copies').isDisabled());
        await scale.fill('1');
        await button('Use game settings').click();
        await page.getByText(/Game settings matched/).waitFor();
        assert.equal(await scale.inputValue(),'0.85');
        assert(await button('Generate copies').isEnabled());
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Passed inline feedback, two approvals, selection, cancellation, apply, play/stop interlock, project reports, saved Copper comparison, privacy and byte-identical undo.');
  }catch(error){
    if(page&&process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,'failure.png')});
    if(page)console.error((await page.locator('body').innerText()).slice(0,1000));
    throw error;
  }finally{
    await browser?.close();await api.stop();fs.rmSync(tmp,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
