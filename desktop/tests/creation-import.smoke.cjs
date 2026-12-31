'use strict';
// Built Desktop UI + real native importer, with disposable games and mock account.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {glb,fitted}=require('../../infra/starter/model.cjs');
const {importer}=require('../creation-import.cjs');
const {queue}=require('../creation-inbox.cjs');
const web=path.resolve(process.env.WEB||'dist/web/browser');
const sample=glb(fitted('lantern','{"height":1,"body":"fff000","trim":"222222","accent":"666666"}'));
const project='0123456789abcdef',homeKey='pd-11111111-1234-4214-8214-0123456789ab';
const key='1798542000000#438b9904-045d-43ee-bf73-5e9bf35f09ab';
const game={id:project,name:'Harbor',total:0,revision:'1',version:'4.7',renderer:'Forward Plus'};
const scene='shop.tscn',original='[gd_scene format=3]\n\n[node name="Shop" type="Node3D"]\n\n[node name="Desk" type="Node3D" parent="."]\n';
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'reduce'});
  const tmp=fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'creation-ui-')));
  const root=path.join(tmp,'Project'),home=path.join(tmp,'Profile'),appData=path.join(tmp,'App');
  for(const folder of [root,home,appData])fs.mkdirSync(folder,{mode:0o700});
  fs.writeFileSync(path.join(home,'projects.json'),JSON.stringify({[project]:root}));
  fs.writeFileSync(path.join(root,'project.godot'),'[application]\nconfig/name="Harbor"\n');
  const target=path.join(root,scene);
  fs.writeFileSync(target,original);
  await queue(root,appData,{creation:'Desk lamp',revision:4,intent:'Put the lamp on the desk.',mode:'place',scene,node:'Desk',position:[1,2,3]});
  const service=importer(),errors=[];
  let approved=false;
  await page.exposeFunction('invoke',async r=>{
    if(r.bytes)r.bytes=Buffer.from(r.bytes,'base64');
    try{return {value:await service.run({home,appData,active:()=>true,idle:async()=>{},choose:async name=>path.join(tmp,name),confirm:async()=>approved},r)}}
    catch(e){return {error:e.message}}
  });
  page.setDefaultTimeout(6000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),p=url.pathname;
    if(url.origin==='https://studio.test'&&route.request().method()==='GET'){
      const send=json=>route.fulfill({json});
      if(p==='/api/projects')return send([game]);
      if(p==='/api/projects/'+game.id)return send({...game,assets:[],game:{name:game.name,actions:[],rawKeys:[],main:'res://shop.tscn'}});
      if(p.endsWith('/tags'))return send({byId:{},revision:'1',enabled:false,count:0});
      if(p.endsWith('/report'))return send({});
      if(p.endsWith('/thread'))return send({turns:[],enabled:true});
      if(p.startsWith('/api/'))return send([]);
      const file=path.resolve(web,'.'+(p==='/'?'/index.html':p));
      if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    }
    errors.push('Unexpected '+p);return route.abort();
  });
  await page.addInitScript(({project,homeKey,key,bytes})=>{
    localStorage.setItem('project',project);
    localStorage.setItem('pd.key..'+project,homeKey);
    localStorage.setItem('pd.local.projects',JSON.stringify([{key:homeKey,name:'Harbor',description:'Boats',directions:'Colorful',genre:'Arcade',platform:'',rev:'1'},{key:'pd-22222222-1234-4214-8214-0123456789ab',name:'Hilltop',description:'Hills',directions:'',genre:'',platform:'',rev:'1'}]));
    localStorage.setItem('pd.creation.project.v1.artist.'+key,homeKey);
    localStorage.setItem('pd.welcome.artist','1');
    window.dragon={
      gameState:()=>()=>{},progress:()=>()=>{},settings:()=>()=>{},remembered:async()=>({value:true}),generation:async()=>({value:null}),
      member:async()=>({value:{id:'artist',email:'artist@example.test',status:'active',plan:'Community'}}),
      status:async()=>({value:{godot:true,native:true,reports:{}}}),
      workspace:async r=>{
        if(r.op==='workspace')return {value:{projects:[],projectSync:1}};
        if(r.op==='library')return {value:{items:[{key,title:'Desk lamp',kind:'concept'},{key:'1798542000001#legacy',title:'Unassigned',kind:'model'}]}};
        if(r.op==='creation'&&r.portable&&r.key===key)return {value:{key,bytes,name:'Desk lamp.glb',revision:{version:4,parts:[]}}};
        if(r.op==='history')return {value:{rows:[]}};
        throw Error('Unexpected request '+r.op);
      },
      creationImport:async r=>window.invoke({...r,...(r.bytes?{bytes:btoa(String.fromCharCode(...r.bytes))}:{})})
    };
  },{project,homeKey,key,bytes:sample.toString('base64')});
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=page.locator('pd-creation-import dialog[open]');
  const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'creation-'+name+'.png')})};
  try{
    await page.goto('https://studio.test/');
    await button('My Creations').click();
    await button('Find model').click();
    await button('Review request…').waitFor();
    assert.equal(await button('Open Unassigned').count(),0);await shot('project');
    await button('Review request…').click();
    await button('Review changes').click();
    await button('Apply to game…').waitFor();
    await panel.getByText(/meshes · Model preview|Preview unavailable/).waitFor();
    await shot('plan');
    assert(await panel.evaluate(d=>d.querySelector('header').clientHeight<130&&d.querySelector('.content').clientHeight>250));
    await button('Apply to game…').click();
    await button('Back').click();
    assert.equal(fs.readFileSync(target,'utf8'),original);
    await page.setViewportSize({width:860,height:620});
    await shot('options');
    assert.equal(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth),true);
    await button('Review changes').click();approved=true;
    await button('Apply to game…').click();
    await button('Undo import…').waitFor();
    assert.match(fs.readFileSync(target,'utf8'),/prop_dragon/);
    await button('Undo import…').click();await panel.waitFor({state:'hidden'});
    assert.equal(fs.readFileSync(target,'utf8'),original);
    await button('Save locally…').click();await page.getByText(/Saved Desk lamp-v4/).waitFor();
    assert.deepEqual(fs.readFileSync(path.join(tmp,'Desk lamp-v4.glb')),sample);
    await button('Import into Godot…').click();
    await panel.getByText('Files only',{exact:false}).first().click();await button('Review changes').click();
    await button('Apply to game…').click();await button('Done').click();
    assert.equal(fs.readFileSync(target,'utf8'),original);
    await button('Undo last import…').click();await button('Undo last import…').waitFor({state:'hidden'});
    await page.setViewportSize({width:1360,height:850});
    await button('Open project').click();await button('Open Hilltop').click();
    await page.getByText('Made for Hilltop').waitFor();
    assert.equal(await button('Open Desk lamp').count(),0);assert.equal(await button('Import into Godot…').count(),0);
    await button('Open project').click();await button('Open Harbor').click();
    await button('Open Desk lamp').waitFor();
    await button('Import into Godot…').click();
    await panel.locator('textarea').fill('Use this lamp for our desk pickup.');
    await button('Discuss with Copper…').click();
    await button('Return to import').waitFor();
    assert.match(await page.locator('gam-thread textarea').inputValue(),/desk pickup/);
    await button('Return to import').click();
    assert.match(await panel.locator('textarea').inputValue(),/desk pickup/);
    await button('Close import').click();
    assert.deepEqual(errors,[]);
    console.log('PASS · built Desktop UI to native host · project isolation, director request, cancel, place, files only, save, undo');
  }catch(e){console.error(errors,(await page.locator('body').innerText()).slice(0,2200));await shot('failure');throw e;}
  finally{service.reset();await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1});
