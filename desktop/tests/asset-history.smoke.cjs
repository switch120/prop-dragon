// Use a built Studio and disposable bridge. No native file picker or game writes.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const web=path.resolve(process.env.WEB||'dist/web/browser');
const sample=fs.readFileSync('preview/samples/rig.glb');
const model={name:'Beacon',kind:'model',id:'a'.repeat(24),mtime:1,version:'1',aliases:[],uses:[],
  path:'props/Beacon.glb',bytes:sample.length,facts:{triangles:18,textures:2,clips:['Wave'],instances:1,bones:3}};
const game={id:'0123456789abcdef',name:'Harbor',total:1,revision:'1',version:'4.7',renderer:'Forward Plus'};
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'reduce'});
  const errors=[];
  page.setDefaultTimeout(9500);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),p=url.pathname;
    if(url.origin==='https://studio.test'&&route.request().method()==='GET'){
      const send=json=>route.fulfill({json});
      if(p==='/api/projects')return send([game]);
      if(p==='/api/projects/'+game.id)return send({...game,assets:[model]});
      if(p.endsWith('/tags'))return send({byId:{},revision:'1',enabled:false,count:0});
      if(p.endsWith('/report'))return send({});
      if(p.endsWith('/thread'))return send({turns:[],enabled:false});
      if(p.endsWith('/file'))return route.fulfill({body:sample});
      if(p.endsWith('/thumbnail'))return route.fulfill({body:'',status:404});
      if(p.startsWith('/api/'))return send([]);
      const file=path.resolve(web,'.'+(p==='/'?'/index.html':p));
      if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    }
    errors.push('Unexpected '+p);
    return route.abort();
  });
  await page.addInitScript(({project,model,bytes})=>{
    localStorage.setItem('project',project);
    const GiB=2**30;
    const revisions=['one','two'].map((id,i)=>({id,time:Date.now()-3600000*i,bytes:model.bytes,pin:false,facts:model.facts}));
    const item={...model,enabled:false,count:0,state:'off'};
    const state={project,scope:'off',paused:false,limit:3*GiB,free:13*GiB,reserve:10*GiB,used:0,pinned:0,needed:0,
      items:[item,{...item,id:'b'.repeat(24),path:'sfx/Radio.ogg',kind:'sound'},
        {...item,id:'c'.repeat(24),path:'props/Old.glb',state:'missing',count:2}]};
    let denyOnce=true;
    window.dragon={
      gameState:listener=>{window.job=phase=>listener({phase,project});return ()=>{};},
      progress:()=>()=>{},settings:()=>()=>{},remembered:async()=>({value:true}),generation:async()=>({value:null}),
      member:async()=>({value:{email:'artist@example.test',status:'active',plan:'Community'}}),
      status:async()=>({value:{godot:true,native:true,reports:{}}}),
      assetHistory:async r=>{
        if(r.project!==project)throw Error('Wrong project');
        if(r.action==='status'&&denyOnce){
          denyOnce=false;
          return {error:'Folder unavailable.'};
        }
        const v=revisions.find(v=>v.id===r.revision);
        if(r.action==='scope'){
          state.scope=r.scope;
          for(const row of state.items)if(row.state!=='missing'){
            row.enabled=r.scope==='all'||r.scope==='models'&&row.kind==='model';
            row.state=row.enabled?'protected':'off';
            if(row.enabled)row.count=2;
          }
          state.used=4*model.bytes;
        }
        if(r.action==='track'){
          if(r.asset!==model.id)throw Error('Wrong asset');
          if(r.enabled&&state.scope==='off')state.scope='selected';
          item.enabled=r.enabled;item.state=r.enabled?'protected':'off';item.count=2;state.used=2*model.bytes;
        }
        if(r.action==='limit')state.limit=r.gib*GiB;
        if(r.action==='pause')state.paused=r.enabled;
        if(r.action==='pin')v.pin=r.enabled;
        if(r.action==='clear'){
          if(r.asset!==model.id||item.enabled||revisions.some(v=>v.pin))throw Error('Unsafe clear');
          item.count=0;
        }
        if(r.action==='label')v.label=r.label;
        return {value:structuredClone({...state,revisions:r.asset&&item.count?revisions:[],
          preview:r.action==='preview'?Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)):undefined,
          notice:['restore','save'].includes(r.action)?r.action+' requested for '+r.revision:''})};
      }
    };
  },{project:game.id,model,bytes:sample.toString('base64')});
  const button=name=>page.getByRole('button',{name,exact:true}),dialog=page.locator('pd-asset-history dialog[open]');
  const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'history-'+name+'.png')});};
  try{
    await page.goto('https://studio.test/');
    await button('Project asset history').click();
    const error=dialog.getByRole('alert');
    await error.getByText('Folder unavailable.').waitFor();
    await error.waitFor({state:'detached'});
    const toggle=dialog.getByRole('switch',{name:'Track '+model.path});
    await toggle.click();
    await dialog.getByText('1 of 1 protected').waitFor();
    assert.equal(await toggle.getAttribute('aria-checked'),'true');
    await toggle.click();
    await dialog.getByText('0 of 0 protected').waitFor();
    assert.equal(await toggle.getAttribute('aria-checked'),'false');
    const limit=dialog.getByLabel('Limit in GiB');
    assert.equal(await limit.inputValue(),'3');
    await limit.fill('0');assert(await button('Apply limit').isDisabled());
    await limit.fill('4');await button('Apply limit').click();
    await dialog.getByText(/of 4.0 GiB used/).waitFor();
    await dialog.getByLabel('Automatic history').selectOption('all');
    await shot('coverage');
    await button('Apply coverage').click();
    await button('Pause').click();
    await button('Resume').click();
    await button('History for '+model.path).click();
    const track=dialog.getByRole('switch',{name:'Track this asset'});
    await track.click();
    await dialog.getByText(/Turn on automatic history/).waitFor();
    await track.click();
    await dialog.getByText(/Protected ·/).waitFor();
    for(const phase of ['importing','running']){
      await page.evaluate(p=>window.job(p),phase);
      await dialog.getByText(/after the game or import finishes/).waitFor();
      assert(await button('Restore to game…').first().isDisabled());
    }
    await page.evaluate(()=>window.job('idle'));
    await dialog.getByText(/after the game or import finishes/).waitFor({state:'detached'});
    await button('Pin').first().click();
    await button('Unpin').waitFor();
    await button('Add label').first().click();
    await dialog.getByLabel('Version label').fill('Before paint');
    await button('Save label').click();
    await dialog.getByText('Before paint').waitFor();
    await button('Save as…').first().click();
    await dialog.getByText('save requested for one').waitFor();
    await button('Restore to game…').last().click();
    await dialog.getByText('restore requested for two').waitFor();
    await button('Compare with…').first().click();
    await button('Compare').click();
    await dialog.locator('pd-feedback-model canvas').nth(1).waitFor();
    await shot('comparison');
    await button('All versions').click();
    await page.setViewportSize({width:900,height:640});
    await shot('timeline');
    await button('Project history').click();
    await dialog.getByLabel('Filter asset history').selectOption('missing');
    await shot('missing');
    assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await button('History for props/Old.glb').click();
    await dialog.getByText(/Original unavailable/).waitFor();
    assert.equal(await button('Restore to game…').count(),0);
    await button('Close asset history').click();
    await page.setViewportSize({width:1360,height:850});
    if(!await button('Asset history').isVisible())await button('Toggle details').click();
    await button('Asset history').click();
    await dialog.getByText('Before paint').waitFor();
    assert.equal(await button('Clear saved history…').count(),0);
    await track.click();
    const clear=button('Clear saved history…');
    await clear.waitFor();
    assert(await clear.isDisabled());
    await button('Unpin').click();
    await clear.click();
    await dialog.getByText('No saved versions yet').waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('PASS · History polling recovery, scope, storage, pause, list and individual switches, game locks, labels, pins, guarded clearing, save, restore, missing files and linked 3D views');
  }catch(error){
    console.error(errors,(await page.locator('body').innerText()).slice(0,1100));throw error;
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
