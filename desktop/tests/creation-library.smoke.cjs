'use strict';
// Run after build:web. Exercise the compatibility path with a simulated
// existing service. This fixture has no credentials or external requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const web=path.resolve(process.env.WEB||'dist/web/browser');
const game={id:'1234567890abcdef',name:'Harbor',revision:'1',version:'4.7',renderer:'Forward Plus',total:0};
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  const page=await browser.newPage({viewport:{width:1240,height:850},reducedMotion:'reduce'});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),p=url.pathname;
    if(url.origin==='https://studio.test'&&route.request().method()==='GET'){
      const send=json=>route.fulfill({json});
      if(p==='/api/projects')return send([game]);
      if(p==='/api/projects/'+game.id)return send({...game,assets:[],game:{name:game.name,actions:[],rawKeys:[]}});
      if(p.endsWith('/tags'))return send({byId:{},revision:'1',enabled:false,count:0});
      if(p.endsWith('/report'))return send({});
      if(p.endsWith('/thread'))return send({turns:[],enabled:false});
      if(p.startsWith('/api/'))return send([]);
      const file=path.resolve(web,'.'+(p==='/'?'/index.html':p));
      if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    }
    errors.push('Unexpected '+p);return route.abort();
  });
  const earlier={key:'0000000000000#legacy',title:'Desk lamp',kind:'original'};
  const items=[];
  await page.exposeFunction('fixture',r=>{
    requests.push(r);
    if(r.op==='workspace')return {value:{projects:[],projectSync:1}};
    if(r.op==='library')return {value:r.cursor?{items}:{items:[earlier],cursor:earlier.key}};
    if(r.op==='concept'){
      const row={key:Date.now()+'#'+r.id,title:'Field radio',kind:'concept'};
      items.push(row);
      return {value:{key:row.key,reference:{title:row.title}}};
    }
    throw Error('Unexpected workspace operation '+r.op);
  });
  await page.addInitScript(id=>{
    const key='pd-11111111-1234-4214-8214-0123456789ab';
    localStorage.setItem('project',id);
    localStorage.setItem('pd.key..'+id,key);
    localStorage.setItem('pd.local.projects',JSON.stringify([{key,name:'Harbor',description:'Boats',directions:'Colorful',genre:'Arcade',platform:'',rev:'1'},
      {key:'pd-22222222-1234-4214-8214-0123456789ab',name:'Hilltop',description:'Secret mountain',directions:'',genre:'',platform:'',rev:'1'}]));
    window.dragon={
      gameState:()=>()=>{},progress:()=>()=>{},settings:()=>()=>{},remembered:async()=>({value:true}),generation:async()=>({value:null}),
      member:async()=>({value:{id:'artist',email:'artist@example.test',status:'active',plan:'Community'}}),
      status:async()=>({value:{godot:true,native:true,reports:{}}}),
      workspace:r=>window.fixture(r)
    };
  },game.id);
  const button=name=>page.getByRole('button',{name,exact:true});
  try{
    await page.goto('https://studio.test/');
    await button('My Creations').click();
    await page.getByText('Start your first model').waitFor();
    assert.equal(await button('Open Desk lamp').count(),0);
    await button('New model').click();
    const prompt=page.getByRole('textbox',{name:'Describe your prop'});
    await prompt.fill('A field radio');
    assert.equal(await prompt.inputValue(),'A field radio');
    await button('Add game context').click();
    await page.waitForFunction(()=>document.querySelector('pd-workbench .copper textarea').value.includes('Game context'));
    assert.match(await prompt.inputValue(),/Harbor.*Boats/);
    assert.doesNotMatch(await prompt.inputValue(),/Hilltop|Secret mountain/);
    assert(!requests.some(r=>r.op==='concept'));
    const approved=await prompt.inputValue();
    await button('Create model · 4 Agent + 5 Render').click();
    await button('Open Field radio').waitFor();
    const sent=requests.filter(r=>r.op==='concept');
    assert.equal(sent.length,1);
    assert.deepEqual(sent[0],{op:'concept',provider:'propdragon-v1',id:sent[0].id,kind:'custom',prompt:approved});
    await button('Find earlier models in Project settings').click();
    await button('Assign…').click();
    await button('Assign to Harbor').click();
    await button('Open My Creations').click();
    await button('Open Desk lamp').waitFor();
    await page.reload();
    await button('My Creations').click();
    await button('Open Desk lamp').waitFor();
    await button('Open Field radio').waitFor();
    await button('Open project').click();await button('Open Hilltop').click();
    await page.getByText('Made for Hilltop').waitFor();
    await page.getByText('Start your first model').waitFor();
    assert.equal(await button('Open Desk lamp').count(),0);assert.equal(await button('Open Field radio').count(),0);
    assert(!requests.some(r=>r.project||r.op==='assignCreation'));
    assert.deepEqual(errors,[]);
    console.log('PASS · legacy API, quick model, context review, second page, manual assignment, reload and game isolation');
  }catch(e){console.error(errors,requests.map(r=>r.op),(await page.locator('body').innerText()).slice(0,1800));throw e;}
  finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
