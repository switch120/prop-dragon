// Offline shared Angular build. Supply only disposable game files to the folder picker.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const {createHash}=require('node:crypto');
function sample(){
  const bytes=readFileSync('preview/samples/rig.glb');
  const end=20+bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,end));
  const clip=doc.animations[0];
  clip.extras={events:[{frame:2,name:'bell'}],fps:30};
  doc.animations.push({...clip,name:'Repeat',extras:{}});
  const text=Buffer.from(JSON.stringify(doc)),padded=Buffer.alloc((text.length+3)&~3,32);
  text.copy(padded);
  const glb=Buffer.concat([bytes.subarray(0,20),padded,bytes.subarray(end)]);
  glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(padded.length,12);
  const wav=Buffer.alloc(1644);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(1600,40);
  return {glb,wav};
}
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1350,height:950},reducedMotion:'reduce'});
  const panel=page.locator('pd-hybrid'),errors=[];
  const button=name=>page.getByRole('button',{name,exact:true});
  const click=async name=>button(name).click();
  const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.jpg'})};
  const url=pathToFileURL(resolve('dist/preview/index.html')).href;
  page.setDefaultTimeout(9000);
  try{
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const path=route.request().url();
      if(path===url||/^(data:|blob:)/.test(path))return route.continue();
      errors.push(path);return route.abort();
    });
    const {glb,wav}=sample();
    await page.addInitScript(({avatar,audio})=>{
      const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
      const files={'project.godot':'[application]\nconfig/name="Studio example"','actor.glb':bytes(avatar),'other.glb':bytes(avatar),'third.glb':bytes(avatar),
        'level.tscn':'[gd_scene format=3]\n[ext_resource type="PackedScene" path="res://actor.glb" id="1_actor"]\n[node name="Room" type="Node3D"]\n[node name="Actor" parent="." instance=ExtResource("1_actor")]',
        'bell.wav':bytes(audio),'cues.json':'{"cues":[{"id":"bell","file":"bell.wav"}]}',
        'actor.gd':'const ACTOR=preload("res://actor.glb")\nfunc pose():\n  player.play("Wave")\n  sk.find_bone("Chest")\n  sound("bell")'};
      window.showDirectoryPicker=async()=>({name:'Studio test',async *values(){
        for(const [name,value]of Object.entries(files))yield {kind:'file',name,getFile:async()=>new File([value],name,{lastModified:10})};
      }});
      window.plays=0;document.addEventListener('playing',()=>window.plays++,true);
      const original=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){return original.call(this).then(()=>window.plays++)};
    },{avatar:glb.toString('base64'),audio:wav.toString('base64')});
    await page.goto(url);
    await panel.getByText('Motion & sound').waitFor();
    await click('Add Godot root');
    await click('Close panel');
    const advanced=button('Advanced');
    assert.equal(await advanced.getAttribute('aria-pressed'),'false');
    assert(!await button('Save plan JSON').isVisible());
    await advanced.click();
    await button('Save plan JSON').waitFor();
    assert.equal(await advanced.getAttribute('aria-pressed'),'true');
    await panel.getByRole('button',{name:/bell.*bell[.]wav/}).waitFor();
    await shot('overview');
    await click('Preload clips');
    await click('Sound off');
    await click('Play animation');
    await page.waitForFunction(()=>window.plays>0);
    await click('Pause');
    await panel.getByRole('button',{name:/Cue at/}).click();
    await panel.getByRole('button',{name:'Frame',exact:true}).click();
    assert.equal(await panel.getByLabel('Frames per second').inputValue(),'30');
    await panel.getByLabel('Frame number').fill('6');
    await panel.getByText('Preview at 0.20 s',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'Cancel',exact:true}).click();
    await panel.getByLabel('Cue animation').selectOption('1');
    await panel.getByRole('button',{name:/Cue at/}).click();
    await panel.getByLabel('Event name').fill('Chime');
    await panel.getByLabel('Time in seconds').fill('0.1');
    await panel.getByLabel('Joint or socket').selectOption('0');
    await click('Save cue');
    await panel.getByText('Saved on this device.').waitFor();
    await panel.getByRole('button',{name:'Edit',exact:true}).click();
    await panel.getByLabel('Time in seconds').fill('0.2');
    await click('Save cue');
    await panel.getByText('Saved on this device.').waitFor();
    const output=async name=>{
      const download=page.waitForEvent('download');
      await click(name);return readFileSync(await (await download).path());
    };
    const plan=JSON.parse(await output('Save plan JSON'));
    assert.deepEqual(plan.sceneTest,{scene:'level.tscn',node:'Actor',depth:0});
    assert.match(plan.checks.geometry,/triangles/);
    assert.equal(plan.clips[1].events[0].time,.2);
    assert.equal(plan.clips[1].events[0].recording,'bell.wav');
    assert.equal(plan.clips[1].events[0].joint,plan.rig[0]);
    assert.equal(plan.source,createHash('sha256').update(glb).digest('hex'));
    const copy=await output('Save GLB with markers');
    const doc=JSON.parse(copy.subarray(20,20+copy.readUInt32LE(12)));
    assert.deepEqual(doc.animations[1].extras.events,[{name:'Chime',cue:'Chime',time:.2}]);
    assert.equal(doc.animations[0].extras.events[0].frame,2);
    await panel.locator('.jump').click();
    await page.locator('.model-tabs .on').filter({hasText:'Rigging'}).waitFor();
    assert.equal(await page.getByLabel('Track joint or socket').inputValue(),'0');
    await click('Sounds');
    const sounds=page.locator('pd-model-sounds');
    await sounds.getByText(/Chime/).first().waitFor();
    await sounds.getByRole('combobox',{name:'Action',exact:true}).selectOption('Repeat');
    await sounds.getByLabel('Rig or attachment').selectOption(plan.rig[0]);
    await click('Attach sound');
    await sounds.getByText('Repeat · '+plan.rig[0],{exact:true}).waitFor();
    await click('Edit context');
    await sounds.getByRole('combobox',{name:'Action',exact:true}).selectOption('');
    await click('Save context');
    await sounds.locator('.clip').filter({hasText:'General'}).getByTitle('Detach from model').click();
    await click('Model');
    await panel.locator('summary').filter({hasText:'Copper'}).click();
    const timing={median:2,p95:3,overBudget:0};
    const data={format:'copper-hybrid-1',revision:'a'.repeat(40),scope:'roster',samples:8,budget:16.6,
      models:[{source:plan.source,candidate:createHash('sha256').update(copy).digest('hex'),clips:2,
        events:[{cue:'Chime',clip:1,time:.2,observations:2,voices:[{path:'bell.wav',rate:1}]}]}],current:timing,demand:timing,preload:timing,
      setupMS:30,extraMiB:2,contactsMM:1,reachMM:2,decision:'review-preload',reviewReach:true};
    const report=()=>panel.locator('input[type=file]:not([multiple])').setInputFiles({name:'test.copper-hybrid',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await report();await panel.getByText(/Original matched/).waitFor();
    await shot('plan');
    await panel.locator('input[multiple]').setInputFiles({name:'trial.glb',mimeType:'model/gltf-binary',buffer:copy});
    await click('Compare matched GLB');
    await panel.locator('dialog[open]').getByLabel('Compare action').selectOption('1');
    await panel.locator('dialog[open] .markers button').first().click();
    await click('Close comparison');
    await click('Open candidate in editor');
    await panel.getByText(/Candidate matched/).waitFor();
    await panel.getByLabel('Cue animation').selectOption('1');
    await panel.locator('.jump').getByText('bell.wav').waitFor();
    await panel.locator('.jump').getByText(/2 observations/).waitFor();
    assert.equal(await panel.getByRole('button',{name:'Edit',exact:true}).count(),0);
    await click('Back to original');
    await panel.getByText(/Original matched/).waitFor();
    data.models[0].source='c'.repeat(64);
    await report();await panel.getByText(/No exact model match/).waitFor();
    await click('Clear');
    await panel.locator('summary').filter({hasText:'Copper'}).click();
    for(const width of [1050,390]){
      await page.setViewportSize({width,height:850});
      if(await panel.isVisible()){
        await panel.scrollIntoViewIfNeeded();
        assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await shot('width'+width);
      }
    }
    await page.setViewportSize({width:1350,height:950});
    await panel.getByLabel('Cue animation').selectOption('1');
    await click('Sounds');await page.locator('pd-model-sounds button[title="Detach from model"]').click();
    await panel.getByText('Chime',{exact:true}).waitFor({state:'hidden'});
    await click('Project checks');
    await page.locator('gam-performance .coverage').filter({hasText:'2 models left'}).waitFor();
    await click('Inspect next model →');
    await page.locator('main .bar h1').filter({hasText:/other/i}).waitFor();
    await button('Play animation').waitFor();
    await click('Back to Checks');
    await page.locator('gam-performance .coverage button:focus').waitFor();
    await click('Measure all remaining');
    await page.getByText('Measured 1 of 1 models.').waitFor();
    assert.equal(await page.locator('gam-performance .coverage').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Hybrid editor passed. Local scan, warm-up, timed playback, marker editing, joint focus, GLB and JSON export, evidence binding and detach.');
  }catch(e){await shot('error');console.error(errors,(await page.locator('body').innerText()).slice(-800));throw e;}
  finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
