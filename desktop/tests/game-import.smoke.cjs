// Run after build:web with Playwright available. Only serve the build and fixture reads.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const web=path.resolve(process.env.WEB||'dist/web/browser');
const project={id:'1234567890abcdef',name:'Broadcast Zed',version:'4.7',total:0,revision:'1',renderer:'Forward Plus',updated:new Date().toISOString()};
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),p=url.pathname;
    if(url.origin==='https://studio.test'&&route.request().method()==='GET'){
      const send=json=>route.fulfill({json});
      if(p==='/api/projects')return send([project]);
      if(p==='/api/projects/'+project.id)return send({...project,assets:[]});
      if(p.endsWith('/checks'))return send({ready:true,revision:'fixture',choices:{}});
      if(p.endsWith('/tags'))return send({byId:{},revision:'1',enabled:false,count:0});
      if(p.endsWith('/report'))return send({});
      if(p.endsWith('/thread'))return send({turns:[],enabled:false});
      if(p.endsWith('/inbox')||p==='/api/sounds/starter')return send([]);
      if(p.endsWith('/plays')){
        const row={project:project.id,importMs:3200,playMs:51200,samples:40,mean:60,min:60,lowAtMs:1000,
          series:Array(40).fill(60),stride:1,below30:0,below60:0,outcome:'Exited',errors:0,warnings:0,issues:[]};
        return send({rows:[
          {...row,start:1798833483577,id:'1798833483577-f44d888f-7a5c-4cdb-b491-7fa3482c131b',
            gpu:[{pass:'Render Opaque Pass',count:35,meanMs:5.2,maxMs:7.3,peakAtMs:2300}],
            git:{branch:'private-branch',commit:'0123456789',dirty:true}},
          {...row,start:1798588890712,id:'1798588890712-14689fde-1045-467b-9a5d-61b2c9f55d36'}
        ]});
      }
      const file=path.resolve(web,'.'+(p==='/'?'/index.html':p));
      if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    }
    errors.push('Unexpected '+p);
    return route.abort();
  });
  await page.addInitScript(id=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.promptText=text;}}});
    localStorage.setItem('project',id);
    let state={phase:'idle'},emit,run=0;
    window.pushGame=changes=>{state={...state,...changes};emit(state);return {value:state};};
    window.dragon={
      companion:async()=>({value:false}),progress:()=>()=>{},settings:()=>()=>{},gameState:fn=>{emit=fn;return ()=>{};},
      member:async()=>({value:{email:'artist@example.test',status:'active',plan:'Community'}}),
      remembered:async()=>({value:true}),generation:async()=>({value:null}),
      status:async()=>({value:{godot:true,native:true,game:state,reports:{}}}),
      playtestPreset:async({project,preset})=>{
        if(project!==id)throw Error('Wrong project');
        const key='test-preset-'+project;
        const settings=JSON.parse(localStorage.getItem(key)||'null')||{
          selected:'standard',limited:false,missing:false,
          options:[{id:'o-1',label:'Open routes',flag:'--open-routes',source:'game/main.gd',line:274,note:'Start with 15,000 credits.'}],
          presets:[{id:'standard',name:'Standard',options:[],available:true},{id:'o-1',name:'Open routes',options:['o-1'],available:true}]};
        if(preset){
          if(preset.action==='save'){
            const id=preset.id||'p-1';
            settings.presets=settings.presets.filter(p=>p.id!==id);
            settings.presets.push({id,name:preset.name,options:preset.options,available:true});
            settings.selected=id;
          }else if(preset.action==='select')settings.selected=preset.id;
          else if(preset.action==='delete'){
            settings.presets=settings.presets.filter(p=>p.id!==preset.id);
            if(settings.selected===preset.id)settings.selected='standard';
          }
          localStorage.setItem(key,JSON.stringify(settings));
        }
        return {value:settings};
      },
      playGame:async project=>{
        const parallel=state.progress?.background?state:undefined;
        return window.pushGame({phase:'importing',project,parallel,progress:{cold:true},report:{
          project,preset:JSON.parse(localStorage.getItem('test-preset-'+project)||'null')?.selected,quick:!!parallel,id:String(++run),start:Date.now(),importMs:615000,playMs:0,errors:0,warnings:0,issues:[],samples:0,series:[]}});
      },
      joinImport:async runId=>{
        if(runId!==state.report.id)throw Error('Wrong target');
        return window.pushGame({progress:{...state.progress,background:false}});
      },
      backgroundImport:async({project,enabled})=>window.pushGame({watching:enabled?[project]:[]}),
      pauseImport:async(paused,id)=>{
        if(state.parallel?.report.id===id)return window.pushGame({parallel:{...state.parallel,progress:{...state.parallel.progress,paused}}});
        if(id!==state.report.id)throw Error('Wrong pause target');
        return window.pushGame({progress:{...state.progress,paused}});
      },
      stopGame:async id=>{
        if(id!==state.report.id)throw Error('Wrong stop target');
        return window.pushGame(state.parallel?{...state.parallel,parallel:undefined}:
          {phase:'idle',project:undefined,progress:undefined,report:{...state.report,outcome:'Stopped'}});
      }
    };
  },project.id);
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=page.locator('#game-import');
  const advance=()=>page.evaluate(()=>window.pushGame({progress:{cold:true,stage:'Importing assets',asset:'concrete_floor.png',percent:42,cacheMs:611000}}));
  try{
    await page.goto('https://studio.test/');
    await button('Playtest preset · Standard').click();
    const menu=page.locator('#playtest-presets');
    await menu.getByText('--open-routes',{exact:true}).waitFor();
    await button('Manage presets…').click();
    const manager=page.getByRole('dialog',{name:'Playtest presets'});
    await manager.getByText(/15,000 credits/).waitFor();
    await manager.getByText(/main.gd · line 274/).waitFor();
    await manager.getByRole('textbox',{name:'Preset name'}).fill('Unlocked solo');
    assert(await button('Save and select').isDisabled());
    await manager.getByRole('checkbox',{name:/Open routes/}).check();
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'presets.png'});
    await button('Save and select').click();
    const unlocked=button('Playtest preset · Unlocked solo');
    await unlocked.waitFor();
    await page.reload();
    await unlocked.waitFor();
    for(const width of [900,951,1024,1121,1181,1280,1321,1381,1531,1360]){
      await page.setViewportSize({width,height:800});
      await unlocked.click();
      await menu.waitFor();
      assert(await menu.evaluate(el=>el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth));
      if(process.env.SHOT&&width<=1121)await page.screenshot({path:process.env.SHOT+'preset-'+width+'.png'});
      assert(await page.locator('header').filter({has:unlocked}).evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Header overflow at '+width);
      await page.keyboard.press('Escape');
    }
    await button('Play game').click();
    await panel.waitFor();
    assert(await unlocked.isDisabled());
    assert.equal(await page.locator('dialog:modal').count(),0);
    assert.equal(await panel.locator('progress').getAttribute('value'),null);
    await advance();
    await panel.getByText('concrete_floor.png').waitFor();
    assert.match(await panel.innerText(),/Cache updated 0:04 ago/);
    for(const [width,height] of [[1360,850],[900,640]]){
      await page.setViewportSize({width,height});
      if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+width+'.png'});
      assert(await page.locator('pd-game-import .import-strip').evaluate(el=>el.scrollHeight<=el.clientHeight&&el.scrollWidth<=el.clientWidth));
      assert(await panel.evaluate(el=>el.scrollWidth===el.clientWidth&&el.getBoundingClientRect().bottom<=innerHeight));
    }
    await button('Minimize import').click();
    await advance();
    await panel.waitFor({state:'hidden'});
    await button('Expand import details for Broadcast Zed').click();
    await button('Pause import').click();
    await button('Resume import').waitFor();
    await button('Account menu').click();
    assert(await button('Sign out').isDisabled());
    await button('Manage account').click();
    assert(await page.getByLabel('Display name',{exact:true}).isDisabled());
    assert(await button('Sign out').isDisabled());
    await button('Close settings').click();
    await button('Resume import').click();
    await button('Pause import').waitFor();
    await page.evaluate(()=>window.pushGame({phase:'running',progress:undefined}));
    await panel.waitFor({state:'detached'});
    await button('Stop game').click();
    await button('Account menu').click();
    assert(await button('Sign out').isEnabled());
    await page.keyboard.press('Escape');
    await button('Play game').click();
    await button('Stop import').click();
    await panel.waitFor({state:'detached'});
    await button('Play game').click();
    await page.evaluate(()=>window.pushGame({phase:'idle',report:undefined,progress:undefined,error:'Godot import failed.'}));
    await page.locator('.task-notice.problem').filter({hasText:'Godot import failed.'}).waitFor();
    await button('Run history').click();
    const report=page.locator('pd-run-history .report');
    await report.getByText(/GPU profiling · Timings captured/).click();
    await report.getByText(/Render Opaque Pass.*5.2 ms/).waitFor();
    assert.equal(await report.locator('.delta').count(),0);
    await report.getByText('Discuss this run with the Copper plugin').click();
    await button('Copy playthrough prompt').click();
    const prompt=await page.evaluate(()=>window.promptText);
    assert.match(prompt,/^@Copper use copper-playthrough.*1798833483577-f44d888f-7a5c-4cdb-b491-7fa3482c131b/);
    assert.doesNotMatch(prompt,/private-branch|0123456789|Render Opaque|Broadcast Zed/);
    for(const width of [1360,900]){
      await page.setViewportSize({width,height:760});
      await button('Prompt copied').scrollIntoViewIfNeeded();
      assert(await report.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'playthrough-'+width+'.png'});
    }
    await page.locator('pd-run-history .runs button').last().click();
    await button('Copy playthrough prompt').click();
    assert.match(await page.evaluate(()=>window.promptText),/1798588890712-14689fde/);
    assert.equal(await report.getByText(/GPU profiling/).count(),0);
    console.log('PASS · GPU profile, ordinary baseline isolation and local prompt selection');
    await button('Background imports · Off').click();
    await button('Background imports · On').waitFor();
    await button('Close run history').click();
    await page.evaluate(async id=>{
      await window.dragon.playGame(id);
      window.pushGame({progress:{background:true,stage:'Checking assets for changes',percent:7,updatedMs:613000}});
    },project.id);
    await panel.getByText(/game stays closed/).waitFor();
    assert.doesNotMatch(await panel.innerText(),/open automatically/);
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'background.png'});
    await button('Quick Play').waitFor();
    assert(await unlocked.isEnabled());
    await button('Quick Play').click();
    await button('Pause full import').click();
    await button('Resume full import').waitFor();
    await button('Pause import').waitFor();
    assert.equal(await button('Play when ready').count(),0);
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'parallel.png'});
    await page.evaluate(()=>window.pushGame({phase:'running',progress:undefined}));
    await button('Resume import').click();
    await button('Stop game').click();
    await button('Quick Play').waitFor();
    await button('Play when ready').click();
    await panel.getByText(/will open automatically/).waitFor();
    await button('Stop import').click();
    await unlocked.click();
    await button('Manage presets…').click();
    await manager.getByRole('textbox',{name:'Preset name'}).fill('Routes test');
    await button('Save and select').click();
    await button('Playtest preset · Routes test').click();
    await menu.getByRole('button',{name:/Standard/}).click();
    await button('Playtest preset · Standard').click();
    await menu.getByRole('button',{name:/Routes test/}).click();
    await button('Playtest preset · Routes test').click();
    await button('Manage presets…').click();
    await button('Delete preset').click();
    await button('Confirm delete').click();
    await button('Delete preset').waitFor({state:'detached'});
    await button('Close preset manager').click();
    await button('Playtest preset · Standard').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS · Playtest presets, reload, narrow headers and lock during launch');
    console.log('PASS · Nonblocking progress, collapse, pause, account lock, launch, stop and failure');
  }catch(e){console.error(errors,(await page.locator('body').innerText()).slice(0,850));throw e;}
  finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
