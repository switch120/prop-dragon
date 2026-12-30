'use strict';
// Against the compiled shared Angular renderer, standalone preview, and simulated login only.
const {chromium} = require('playwright');
const fs = require('node:fs'), assert=require('node:assert/strict'), path=require('node:path');
const {pathToFileURL}=require('node:url');
const work=path.resolve(process.env.STUDIO||'.'), web=path.join(work,'dist/web/browser');
const game={id:'1234567890abcdef',name:'Harbor',revision:'1',version:'4.7',renderer:'Forward Plus',total:0};
const key='pd-11111111-1234-4214-8214-0123456789ab';
const project={key,name:'Harbor',description:'Boats',directions:'Colorful',genre:'Arcade',platform:'',rev:'1'};
const member={memberId:'artist',communityMode:'starters',folders:false,plan:'Community',hasModel:true,optedIn:false,usage:{agent:{issued:60,remaining:60},bonus:{issued:0,remaining:0},render:{issued:50,remaining:50},monthlyReset:'2027-01-01'}};
const csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'";
const pathTo=file=>path.join(work,file);
const pilotText=fs.readFileSync(pathTo('dist/pilot/index.html'),'utf8');
const {pilot:p}=JSON.parse(pilotText.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
const studio=p.origin+'/studio', preview=pathToFileURL(pathTo('dist/preview/index.html')).href;
const headers={'access-control-allow-origin':p.origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
const records=[];
async function test(browser,edition,width,height){
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
 page.setDefaultTimeout(12000);
 const errors=[],requests=[],ops=[];
 const desktop=edition.startsWith('desktop'), offline=edition==='offline', local=edition==='desktop-local', active=edition==='desktop-project';
 const tag=edition+'-'+width;
 const respond=data=>{
  ops.push(data.op);
  if(data.op==='workspace')return {workspace:true,projects:active?[project]:[],projectSync:0};
  if(data.op==='gallery')return {workspace:true,items:[]};
  if(data.op==='community'&&data.action==='browse')return {workspace:true,items:[],profiles:[],me:'',downloads:{month:'2026-12',remaining:5,limit:5,received:[]}};
  if(['account','join'].includes(data.op))return member;
  errors.push('Unexpected operation '+data.op);
  return {};
 };
 page.on('pageerror',e=>errors.push(e.message.slice(0,250)));
 page.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,250));});
 await page.exposeFunction('fixture',r=>({value:respond(r)}));
 await page.addInitScript(({desktop,local,active,id,key})=>{
  if(!desktop)return;
  localStorage.setItem('pd.welcome.artist','seen');
  if(active){
   localStorage.setItem('project',id);
   localStorage.setItem('pd.key..'+id,key);
  }
  window.dragon={gameState:()=>()=>{},progress:()=>()=>{},settings:()=>()=>{},remembered:async()=>({value:true}),generation:async()=>({value:null}),status:async()=>({value:{godot:true,native:true,reports:{}}}),...(!local?{
   member:async()=>({value:{id:'artist',email:'artist@example.test',status:'active',plan:'Community'}}),
   workspace:r=>window.fixture(r)}:{})};
 },{desktop,local,active,id:game.id,key});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),part=url.pathname;
  if(['blob:','data:'].includes(url.protocol))return route.continue();
  if(offline&&url.href===preview)return route.continue();
  if(desktop&&url.origin==='https://studio.test'&&req.method()==='GET'){
   const send=json=>route.fulfill({json});
   if(part==='/api/projects')return send([game]);
   if(part==='/api/projects/'+game.id)return send({...game,assets:[],game:{name:game.name,actions:[],rawKeys:[]}});
   if(part.endsWith('/tags'))return send({byId:{},revision:'1',enabled:false,count:0});
   if(part.endsWith('/report'))return send({});
   if(part.endsWith('/thread'))return send({turns:[],enabled:false});
   if(part.startsWith('/api/'))return send([]);
   const file=path.resolve(web,'.'+(part==='/'?'/index.html':part));
   if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file,headers:{'content-security-policy':csp}});
  }
  if(!offline&&!desktop){
   const send=json=>route.fulfill({headers,json});
   if(url.origin===p.origin&&url.pathname==='/studio')return route.fulfill({contentType:'text/html',body:pilotText});
   if(req.method()==='OPTIONS')return send({});
   if(url.href.startsWith(p.domain+'/oauth2/authorize?'))return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+studio+'?code=sample&amp;state='+url.searchParams.get('state')+'">'});
   if(url.href===p.domain+'/oauth2/token')return send({id_token:'sample',expires_in:3000});
   if(url.href===p.starter+'/starter')return send(respond(req.postDataJSON()));
  }
  requests.push(part);return route.abort();
 });
 const button=name=>page.getByRole('button',{name,exact:true});
 const trigger=local||offline?button('Free prop lesson'):button('How Copper builds a prop · 0 credits');
 const modal=page.getByRole('dialog',{name:'How Copper builds a prop',exact:true});
 const shot=async label=>{if(process.env.PROOF)await page.screenshot({path:path.join(process.env.PROOF,tag+'-'+label+'.png')})};
 try{
  await page.goto(offline?preview:desktop?'https://studio.test/':studio);
  if(!offline&&!desktop)await button('Continue with Google').click();
  if(!offline&&!local)await button('Concept art').click();
  await trigger.waitFor();
  const draft=page.locator('pd-concepts textarea').first();
  if(active)await draft.fill('Keep this original idea');
  await shot('entry');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await modal.getByRole('heading',{name:'How Copper builds a prop'}).waitFor();
  const back=modal.getByRole('button',{name:/Back to (Concepts|Studio)/});
  assert(await back.evaluate(el=>el===document.activeElement),'back focused');
  const start=ops.length;let saved=[];
  await shot('lesson');
  const fit=await modal.evaluate(el=>[el.scrollWidth,el.clientWidth]);
  assert(fit[0]<=fit[1]+1,'horizontal overflow '+fit);
  {
   const examples=modal.locator('#examples button');
   assert.equal(await examples.count(),3);
   if(width<=390)await examples.nth(2).click();
   else if(local)await examples.nth(1).click();
   await modal.locator('nav button[data-go="2"]').click();
   await modal.locator('#viewer').waitFor();
   await modal.locator('#game').click();
   await modal.locator('#game[aria-pressed=true]').waitFor();
   await shot('compare');
   await modal.locator('#info').click();
   await modal.locator('#about[open]').waitFor();
   await page.keyboard.press('Escape');
   await modal.locator('#about[open]').waitFor({state:'hidden'});
   await modal.waitFor();
   await modal.locator('#canvas').focus();
   await page.keyboard.press('ArrowRight');
   await modal.locator('button[data-version="1"]').click();
   await modal.locator('#compare button[data-go="3"]').click();
   await modal.locator('#spread').click();
   await modal.locator('#spread[aria-pressed=true]').waitFor();
   await modal.locator('#partsHelp').waitFor();
   await shot('parts');
   await modal.locator('#spread').click();
   await modal.locator('[data-paint="AE8BDD"]').click();
   if(offline&&width>1200||active){
    for(const ext of ['glb','json']){
     const pending=page.waitForEvent('download');
     await modal.locator('#'+ext).click();
     const dl=await pending,bytes=fs.readFileSync(await dl.path());
     assert(dl.suggestedFilename().endsWith('-painted.'+ext));
     if(ext==='glb'){
      assert.equal(bytes.readUInt32LE(0),0x46546c67);
      assert.equal(bytes.readUInt32LE(8),bytes.length);
     }else assert(JSON.parse(bytes).surfaces.some(r=>r.color==='AE8BDD'));
     saved.push([dl.suggestedFilename(),bytes.length]);
    }
   }
   await modal.locator('#restore').click();
   await modal.locator('#canvas').focus();
  }
  await page.keyboard.press('Escape');
  await modal.waitFor({state:'hidden'});
  await trigger.evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>resolve(0))));
  assert(await trigger.evaluate(el=>el===document.activeElement),'return focus');
  await trigger.click();
  await modal.getByRole('heading',{name:'How Copper builds a prop'}).waitFor();
  await back.click();await modal.waitFor({state:'hidden'});
  if(active)assert.equal(await draft.inputValue(),'Keep this original idea');
  assert.deepEqual(ops.slice(start),[],'lesson requested connected work');
  assert.deepEqual(requests,[],'outside requests');
  assert.deepEqual(errors,[]);
  const result={edition,width,height,fit,saved,lessonOperations:ops.slice(start),outsideRequests:requests,draft:active?'preserved':undefined};
  records.push(result);console.log('PASS',result);
 }catch(err){
  console.log('FAIL',tag,errors,requests,ops,(await page.locator('body').innerText()).slice(0,620));await shot('failure');throw err;
 }finally{await page.close()}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
 try{
  for(const [ed,w,h] of [['offline',1320,900],['offline',390,844],['web',320,740],['web',1366,920],['desktop-local',1250,860],['desktop-project',1320,900]]){
   if(!process.env.ONLY||ed===process.env.ONLY)await test(browser,ed,w,h);
  }
  if(process.env.PROOF)fs.writeFileSync(path.join(process.env.PROOF,'checks.json'),JSON.stringify(records,null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
