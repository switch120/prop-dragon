// Offline two-surface acceptance test. Both clients use the built Angular app.
// The service is simulated here. starter.test.cjs exercises the bundled handler.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {randomUUID,createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const {valid}=require('../infra/starter/project-sync.cjs');
const html=readFileSync('dist/pilot/index.html','utf8');
const {pilot,model,thumb}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
const glb=Buffer.from(model,'base64');
const member={id:randomUUID(),email:'fixture@example.test',plan:'Community',role:'member'};
const local='127.0.0.1:19150',root='abcd1234abcd1234',project='pd-'+randomUUID(),folder=randomUUID();
const rig={name:'Beacon',kind:'model',id:'fixture',mtime:1,version:'1',aliases:[],uses:['res://secrets/private.gd'],
  path:'private/Beacon.glb',bytes:glb.length,facts:{triangles:18,textures:2,clips:['Wave'],instances:1,bones:3}};
const doc={id:root,name:'Harbor',total:1,assets:[rig],revision:'1',renderer:'',version:'4.7'};
const scratch='pd-'+randomUUID(),handOff='fedc1234fedc1234',handoffs=[];
const requests=[],errors=[],objects=new Map(),rows=new Map(),history=[],projects=[];
const totals={stored:0,capacity:268435456,upload:0,download:0,transfer:1073741824};
let revision=0;
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const panel=p=>p.locator('pd-project-assets dialog[open]');
const sync=async r=>{
  requests.push(r);
  if(r.op==='workspace')return {workspace:true,projectSync:1,limit:1,projects};
  if(r.op==='saveProject'){
    assert.equal(r.key,project);
    projects.push({...r.data,key:r.key,rev:randomUUID()});
    return {workspace:true,projects};
  }
  if(r.op==='projectSync'){
    assert.ok(valid(r),JSON.stringify(r).slice(0,150));
    assert.equal(r.key,project);
    assert.doesNotMatch(JSON.stringify(r),/res:\/\/secrets|private\.gd|private\/Beacon/);
    const reply={workspace:true,revision:String(revision),totals};
    if(r.action==='list')return {...reply,entries:[...rows.values()]};
    if(r.action==='put'){
      assert.equal(createHash('sha256').update(Buffer.from(r.bytes,'base64')).digest('hex'),r.hash);
      objects.set(r.hash,r.bytes);return {...reply,stored:true};
    }
    if(r.action==='get')return {...reply,bytes:objects.get(r.hash)};
    if(r.action==='history')return {...reply,entries:history.filter(i=>i.id===r.id).reverse()};
    const entries=[];
    for(const {base,entry,nonce} of r.changes){
      const prior=rows.get(entry.id);
      if((prior?.version||0)!==base)return {...reply,id:entry.id,conflict:prior};
      const next={...entry,nonce,updated:Date.now(),version:base+1};
      rows.set(entry.id,next);entries.push(next);history.push(next);revision++;
    }
    return {...reply,entries};
  }
  if(r.op==='library')return {workspace:true,items:[]};
  if(r.op==='join')return {memberId:member.id,plan:member.plan,folders:false,hasModel:true,usage:{agent:{},render:{},bonus:{}}};
  throw Error('Unexpected operation '+r.op);
};
async function setup(browser,desktop,workspace=sync){
  const p=await browser.newPage({viewport:{width:desktop?1330:1130,height:830}});
  p.setDefaultTimeout(10000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.exposeFunction('workspaceCall',r=>workspace(r,p));
  await p.exposeFunction('handOff',request=>{handoffs.push(request);return handOff;});
  await p.addInitScript(({root,project,folder,desktop,member,scratch,model})=>{
    // No live credentials or connections. Deliver hints independently of HTTP
    // so we can hold one back to exercise the concurrent edit path.
    window.WebSocket=class {
      constructor(){queueMicrotask(()=>this.onopen());}
      close(){}
      send(bytes){
        const msg=JSON.parse(bytes);
        const frame=packet=>this.onmessage({data:JSON.stringify(packet)});
        if(msg.type==='connection_init')frame({type:'connection_ack'});
        if(msg.type==='subscribe'&&msg.channel==='/studio/'+member.id){
          window.broadcast=()=>frame({type:'data',id:msg.id,event:JSON.stringify({kind:'assets',key:project})});
          frame({type:'subscribe_success',id:msg.id});
        }
      }
    };
    window.open=()=>({location:{replace(){}},close(){}});
    if(!desktop){sessionStorage.setItem('pilot',JSON.stringify({state:'ok',verifier:'test',studio:true}));return;}
    if(!localStorage.getItem('project')){
      localStorage.setItem('project',root);
      localStorage.setItem('prop-dragon:project-groups:v1',JSON.stringify([{id:project,name:'Harbor',folders:[root],drives:[{id:'drive-'+folder,provider:'Google Drive',name:'Archive',google:'archive'}]}]));
      localStorage.setItem('pd.local.projects',JSON.stringify([{key:project,rev:'local',name:'Harbor',genre:'Adventure',description:'Fog at dawn',platform:'Handheld',directions:'Soft colors',foundation:{v:1,mode:'adventure',theme:'snow',speed:5,count:5,seconds:45,seed:1,fits:0}},
        {key:scratch,rev:'draft',name:'Scratch',genre:'',description:'',platform:'',directions:''}]));
    }
    const cloud=async r=>{
      if(r.op==='driveStart')return {value:{state:'test'}};
      if(r.op==='driveFinish')return {value:{seconds:3600}};
      if(r.op!=='driveGet')throw Error('Unexpected legacy access');
      const url=new URL(r.url);
      if(url.searchParams.has('alt'))return {value:{bytes:Uint8Array.from(atob(model),c=>c.charCodeAt(0))}};
      return {value:{files:[{name:'Private.glb',id:'private',mimeType:'model/gltf-binary',size:String(atob(model).length),modifiedTime:new Date().toISOString()}]}};
    };
    window.dragon={cloud,live:fn=>{
        window.broadcast=(kind='assets')=>fn(kind==='projects'?{kind}:{kind,key:project});
        return ()=>delete window.broadcast;
      },foundation:async request=>({value:await window.handOff(request)}),progress:()=>()=>{},settings:()=>()=>{},remembered:async()=>({value:true}),member:async()=>({value:member}),
      status:async()=>({value:{native:true,reports:{},version:'test'}}),workspace:async r=>({value:await window.workspaceCall(r)})};
  },{root,project,desktop,folder,member,scratch,model});
  await p.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const headers={'access-control-allow-origin':pilot.origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
    const send=json=>route.fulfill({json,headers});
    if(req.method()==='OPTIONS')return send({});
    if(url.host===local){
      if(!path.startsWith('/api/'))return route.fulfill({path:(process.env.WEB||'dist/web/browser')+(path==='/'?'/index.html':path)});
      if(path.endsWith('/file'))return route.fulfill({body:glb});
      if(path.endsWith('/thumbnail'))return route.fulfill({body:Buffer.from(thumb.split(',')[1],'base64'),contentType:'image/png'});
      if(path.endsWith('/tags'))return send({byId:{fixture:['Machine']},revision:'1',count:0,enabled:false});
      const workshop={...doc,id:'workshop',name:'Workshop',assets:[],total:0};
      if(path==='/api/projects')return send([workshop,doc,...handoffs.length?[{...doc,id:handOff}]:[]]);
      if(path==='/api/projects/workshop')return send(workshop);
      if(path.endsWith(handOff))return send({...doc,id:handOff});
      return send(path.endsWith(root)?doc:[]);
    }
    if(url.origin===pilot.origin)return route.fulfill({body:html,contentType:'text/html'});
    if(url.origin===pilot.domain)return send({id_token:'fixture',expires_in:3600});
    if(url.origin===pilot.starter)return send(await sync(req.postDataJSON()));
    if(url.origin===pilot.api){
      const op=req.postDataJSON().op;
      if(op==='driveStart')return send({url:'https://accounts.google.com/',state:'test'});
      if(op==='driveFinish')return send({access:'fixture',seconds:3600});
    }
    if(url.origin==='https://www.googleapis.com'){
      assert.equal(req.method(),'GET');
      if(path.endsWith('/file1'))return route.fulfill({body:glb,headers});
      return send({files:url.searchParams.get('q').includes("'root'")?
        [{name:'Models',id:'subfolder',mimeType:'application/vnd.google-apps.folder'}]:
        [{name:'Nested.glb',id:'file1',mimeType:'model/gltf-binary',size:String(glb.length),modifiedTime:new Date().toISOString()}]});
    }
    errors.push(url.pathname);return route.abort();
  });
  await p.goto(desktop?'http://'+local+'/':pilot.origin+'/studio?code=fixture&state=ok');
  return p;
}
async function checkEarlyNotification(browser){
  let pending=false,early=false,saved;
  const page=await setup(browser,true,async(r,p)=>{
    if(r.op==='saveProject'){
      saved={...r.data,key:r.key,rev:'created'};
      pending=true;
      // The service publishes before returning the save acknowledgement.
      await p.evaluate(()=>{window.broadcast('projects');});
      await new Promise(resolve=>setTimeout(resolve,500));
      pending=false;
    }else if(r.op==='workspace'&&saved){
      if(pending)early=true;
      else await p.evaluate(()=>{window.refreshed=true;});
    }else if(r.op!=='workspace')return sync(r);
    return {workspace:true,projectSync:1,limit:1,projects:saved?[saved]:[]};
  });
  try{
    await button(page,'Manage asset library').waitFor();
    await button(page,'New project').click();
    await page.getByRole('dialog').getByLabel('Project name').fill('Early notification');
    await button(page,'Create project').click();
    await button(page,'Create project').waitFor({state:'hidden'});
    assert.equal(early,false,'A live read overtook the save response');
    assert.equal(await page.locator('.switch select').inputValue(),saved.key);
    await page.waitForFunction(()=>window.refreshed);
    const brief=page.getByRole('region',{name:'Project settings'});
    await brief.getByText('Game brief',{exact:true}).waitFor();
    const genre=brief.getByLabel('Genre',{exact:true});
    await genre.fill('Adventure');
    await brief.getByText('Unsaved project details',{exact:true}).waitFor();
    assert(await button(brief,'Save project details').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  }finally{await page.close();}
}
async function checkProjectSearch(browser){
  const more=Array.from({length:6},(_,i)=>({name:'Cloud city '+i,key:'pd-'+randomUUID(),rev:'test'}));
  const page=await setup(browser,true,async r=>r.op==='workspace'?{workspace:true,projectSync:1,projects:more}:sync(r));
  try{
    await button(page,'Project settings').click();
    await button(page,'Open project').click();
    const list=page.getByRole('dialog',{name:'Open project'});
    const input=list.getByRole('searchbox');
    await input.fill('CITY 4');
    await button(list,'Open Cloud city 4').waitFor();
    assert.equal(await button(list,'Open Cloud city 3').count(),0);
    await input.fill('Does not exist');
    await list.getByText(/No matching projects/).waitFor();
    await page.keyboard.press('Escape');
    if(await list.isVisible())await page.keyboard.press('Escape');
    await button(page,'Open project').click();
    await button(list,'Open Scratch').waitFor();
    assert.equal(await input.inputValue(),'');
    await button(list,'Close project list').click();
  }finally{await page.close();}
}
async function checkLocalLibrary(browser){
  const page=await setup(browser,true);
  const library=panel(page);
  const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'});};
  const stored=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('pd-project-files-v1');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const read=db.transaction('assets').objectStore('assets').getAll();
      read.onsuccess=()=>{db.close();resolve(read.result.map(row=>row.file?.size||0));};
      read.onerror=()=>reject(read.error);
    };
  }));
  try{
    await page.locator('.asset').filter({hasText:'Game folder'}).waitFor();
    await page.locator('.surface canvas').waitFor();
    assert.deepEqual(await page.locator('header .project-files-action').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['Project changes']);
    await shot('library');
    await button(page,'Manage asset library').click();
    await library.locator('.entry').filter({hasText:'Beacon'}).waitFor();
    assert.equal(await library.locator('.entry').count(),1);
    const show=library.getByLabel('Show assets');
    await show.selectOption('sound');
    await library.getByText('No matching assets.').waitFor();
    await show.selectOption('model');
    await library.locator('.entry').filter({hasText:'Beacon'}).waitFor();
    await shot('originals');
    await button(page,'Select originals…').click();
    assert(await button(page,'Copy files to this device').isDisabled());
    assert(await button(page,'Save details only').isDisabled());
    await library.getByRole('checkbox').check();
    await button(library,'Cancel').click();
    assert.deepEqual(await stored(),[]);
    await button(library,'Save details or copy…').click();
    assert.equal(await library.getByRole('checkbox',{checked:true}).count(),0);
    await library.getByRole('checkbox').check();
    await button(library,'Save details only').click();
    await library.locator('.entry').filter({hasText:'Details only'}).waitFor();
    assert.deepEqual(await stored(),[0]);
    await show.selectOption('files');
    await library.getByText('No matching assets.').waitFor();
    await show.selectOption('details');
    await library.locator('.entry').filter({hasText:'Beacon'}).waitFor();
    await show.selectOption('');
    await button(page,'Select originals…').click();
    await button(library,'Select all').click();
    await shot('choose-copies');
    await button(page,'Copy files to this device').click();
    await show.selectOption('files');
    await library.locator('.entry').filter({hasText:'Local copy'}).waitFor();
    assert.deepEqual(await stored(),[glb.length]);
    assert.equal(await library.locator('.entry').count(),1);
    await page.setViewportSize({width:900,height:640});
    await shot('original-and-copy');
    assert(await library.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await button(page,'Close asset library').click();
    await page.reload();
    await page.locator('.asset').filter({hasText:'Game folder'}).filter({hasText:'Local copy'}).waitFor();
    assert.equal(await page.locator('.asset').count(),1);
    assert.equal(objects.size,0);
    assert.equal(rows.size,0);
    await button(page,'Manage asset library').click();
    const file=(name,buffer)=>({name,buffer,mimeType:'model/gltf-binary'});
    const upload=async files=>{
      page.once('dialog',dialog=>dialog.accept());
      await library.locator('input[type=file][multiple]').setInputFiles(files);
    };
    await upload([file('Repeat.glb',glb),file('Broken.glb',Buffer.from('damaged'))]);
    await button(library,'Use existing').click();
    const result=library.getByRole('region',{name:'Import results'});
    await result.getByText(/Broken.glb/).first().waitFor();
    assert.deepEqual(await stored(),[glb.length]);
    assert.equal(objects.size,0);
    assert.equal(rows.size,0);
    console.log('PASS · Originals visible, cancel writes nothing, details are file-free, explicit local copy remains one row after reload');
  }finally{await page.close();}
}
async function checkLocalReopen(browser){
  const page=await setup(browser,true);
  try{
    const picker=page.getByLabel('Project',{exact:true});
    await button(page,'Open project').click();
    const list=page.getByRole('dialog',{name:'Open project'});
    await list.getByText('Local projects',{exact:true}).waitFor();
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/local-project-list.png'});
    await button(list,'Open Scratch').click();
    await page.locator('.switch span').filter({hasText:/^Scratch$/}).waitFor();
    assert.equal(await picker.inputValue(),scratch);
    const saved=await page.evaluate(()=>localStorage.getItem('pd.local.projects'));
    assert.equal(await page.evaluate(()=>localStorage.getItem('project')),'cloud-'+scratch);
    await page.reload();
    await page.locator('.switch span').filter({hasText:/^Scratch$/}).waitFor();
    for(const [restore,raw] of [[false,saved],[true,'[]'],[true,'['],[true,'[null]']]){
      await page.evaluate(({restore,raw,member,scratch})=>{
        localStorage.setItem('project','cloud-'+scratch);
        localStorage.setItem('pd.welcome.'+member.id,'seen');
        localStorage.setItem('prop-dragon:local:preferences',JSON.stringify({restore}));
        localStorage.setItem('pd.local.projects',raw);
      },{restore,raw,member,scratch});
      await page.reload();
      await page.locator('.switch span').filter({hasText:/^Workshop$/}).waitFor();
      await button(page,'New project').click();
      if(!restore)assert.equal(await picker.locator('option[value="'+scratch+'"]').count(),1);
      if(raw==='['||raw==='[null]'){
        await page.getByRole('alert').filter({hasText:'Existing data was left untouched'}).waitFor();
        await button(page,'Local').click();
        await page.getByRole('dialog').getByLabel('Project name',{exact:true}).fill('Should not overwrite');
        await button(page,'Create project').click();
        await page.locator('dialog[open] input + [role=alert]').filter({hasText:'Existing data was left untouched'}).waitFor();
      }
      assert.equal(await page.evaluate(()=>localStorage.getItem('pd.local.projects')),raw);
    }
    console.log('PASS · Local restart, opt-out, missing project and damaged project list');
  }finally{await page.close();}
}
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader']});
  let d,w;
  try{
    await checkLocalLibrary(browser);
    if(process.env.LIBRARY_ONLY)return;
    await checkEarlyNotification(browser);
    await checkLocalReopen(browser);
    await checkProjectSearch(browser);
    d=await setup(browser,true);
    await button(d,'Manage asset library').waitFor();
    await button(d,'Home').click();
    await d.locator('pd-studio-home').waitFor();
    if(process.env.SHOTS)await d.screenshot({path:process.env.SHOTS+'/desktop-home.png'});
    await button(d,'Open model tools').click();
    assert.equal(await d.locator('.switch select').inputValue(),project);
    await button(d,'Project settings').click();
    await button(d,'Move project to Cloud').click();
    await d.getByText(/Cloud project created/).waitFor();
    await button(d,'Choose assets to sync').click();
    await panel(d).getByText(/small previews/).waitFor();
    assert.equal(projects[0].description,'Fog at dawn');
    assert.equal(rows.size,0);
    assert.equal(await d.locator('.switch select').inputValue(),project);
    assert.equal(await panel(d).getByRole('checkbox',{checked:true}).count(),0);
    assert(await button(d,'Copy files to Cloud').isDisabled());
    await panel(d).getByRole('checkbox').first().check();
    await button(d,'Sync details only').click();
    await panel(d).getByText('Details only',{exact:true}).first().waitFor();
    assert.equal(objects.size,0);
    assert.equal(rows.size,1);
    assert.ok(history[0].preview);
    assert.equal(history[0].uses,1);
    w=await setup(browser,false);
    await button(w,'Open project').focus();
    await w.keyboard.press('Enter');
    const list=w.getByRole('dialog',{name:'Open project'});
    await list.getByText('Cloud projects',{exact:true}).waitFor();
    assert.equal(await button(list,'Open Scratch').count(),0);
    await button(list,'Open Harbor').click();
    await w.locator('.switch span').filter({hasText:/^Harbor$/}).waitFor();
    assert.equal(await w.locator('.switch select').inputValue(),project);
    await w.locator('.asset').filter({hasText:'Details only'}).click();
    await panel(w).getByLabel('Notes for Copper').fill('Web review');
    await panel(w).getByLabel('Tags',{exact:true}).fill('Machine, Harbor');
    await panel(w).getByLabel('Collections',{exact:true}).fill('Docks, Machinery');
    await panel(w).getByRole('combobox',{name:'Review'}).selectOption('keep');
    await button(w,'Save details').click();
    await panel(w).getByText(/Version 2/).waitFor();
    if(process.env.SHOTS)await w.screenshot({path:process.env.SHOTS+'/project-assets.png'});
    const tools=await panel(w).locator('.tools').boundingBox(),entry=await panel(w).locator('.entry').first().boundingBox();
    assert.ok(entry.y>=tools.y+tools.height-1,'Asset row must remain clear of the toolbar');
    await w.setViewportSize({width:390,height:844});
    assert.ok(await w.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await w.setViewportSize({width:1130,height:830});
    await panel(d).getByLabel('Notes for Copper').fill('Desktop review');
    await panel(d).getByLabel('Tags',{exact:true}).fill('Edited on Desktop');
    await button(d,'Save details').click();
    await button(d,'Keep my changes as a new version').waitFor();
    // Start the next session on Home with the conflicted project closed.
    // The saved device record should point to the conflict without resolving it.
    await d.evaluate(()=>localStorage.setItem('prop-dragon:local:preferences',JSON.stringify({home:true,restore:true})));
    const beforeHome=history.length;
    await d.reload();
    const home=d.locator('pd-studio-home');
    await home.getByRole('button',{name:/^Check conflicts in Harbor/}).waitFor();
    await home.getByText('Beacon',{exact:true}).waitFor();
    assert.equal(history.length,beforeHome);
    if(process.env.SHOTS)await d.screenshot({path:process.env.SHOTS+'/desktop-home-recovery.png'});
    await home.getByRole('button',{name:/^Check conflicts in Harbor/}).click();
    await button(d,'Keep my changes as a new version').waitFor();
    assert.equal(history.length,beforeHome);
    // Return to the default startup preference for the direct reopen below.
    assert.equal(await d.evaluate(()=>localStorage.getItem('project')),root);
    await d.evaluate(()=>localStorage.setItem('prop-dragon:local:preferences',JSON.stringify({restore:true})));
    await button(d,'Use cloud and keep a local copy').click();
    const receipt=panel(d).getByRole('region',{name:'Conflict resolution'});
    await receipt.getByText(/Web review/).waitFor();
    await receipt.getByText(/Desktop review/).waitFor();
    assert.equal(await panel(d).getByLabel('Notes for Copper').inputValue(),'Web review');
    assert.equal(await button(d,'Load latest version').count(),0);
    await button(d,'Open recovered review').click();
    await panel(d).getByRole('heading',{name:/Recovered/}).waitFor();
    assert.equal(await panel(d).getByLabel('Notes for Copper').inputValue(),'Desktop review');
    await panel(d).getByLabel('Filter by collection').selectOption('Docks');
    assert.equal(await panel(d).locator('.entry').count(),1);
    await button(d,'Select originals…').click();
    assert.equal(await panel(d).getByRole('checkbox',{checked:true}).count(),0);
    assert(await button(d,'Copy files to Cloud').isDisabled());
    await panel(d).getByRole('checkbox').first().check();
    await button(d,'Copy files to Cloud').click();
    await panel(d).getByText(/Version 3/).waitFor();
    assert.equal(objects.size,1);
    if(pilot.eventHost)await w.evaluate(()=>window.broadcast());
    else await button(w,'Refresh asset library').click();
    await panel(w).getByText(/Version 3/).waitFor();
    await button(w,'Version history').click();
    await panel(w).getByText(/v1 ·/).waitFor();
    await button(w,'Open model').click();
    await w.locator('.surface canvas').waitFor();
    await button(w,'Google Drive').first().click();
    await button(w,'Connect Google Drive').click();
    await button(w,'Scan subfolders').click();
    await w.locator('.drive-browser .cloud-entry').filter({hasText:'Nested.glb'}).click();
    await w.locator('.drive-detail canvas').first().waitFor();
    if(process.env.SHOTS)await w.screenshot({path:process.env.SHOTS+'/project-drive.png'});
    const [localCopy]=await Promise.all([w.waitForEvent('download'),button(w,'Save local copy').click()]);
    assert.equal(localCopy.suggestedFilename(),'Nested.glb');
    await w.getByRole('status').filter({hasText:'Download requested for Nested.glb'}).waitFor();
    assert.equal(rows.size,1);
    const action=await button(w,'Import to Cloud').boundingBox();
    assert.ok(action.y+action.height<830,'Cloud import must be visible at common laptop heights');
    await w.setViewportSize({width:390,height:844});
    assert.ok(await w.locator('.drive-browser').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await w.setViewportSize({width:1130,height:830});
    assert.equal(rows.size,1);
    await button(w,'Import to Cloud').click();
    await w.getByText(/Added Nested.glb/).waitFor();
    assert.equal(rows.size,2);
    assert.equal(objects.size,1);
    await panel(d).getByLabel('Filter by collection').selectOption('');
    await d.evaluate(()=>window.broadcast());
    await panel(d).locator('.entry').filter({hasText:'Nested.glb'}).waitFor({timeout:3500});
    await button(w,'Close folder').click();
    await button(w,'Manage asset library').click();
    await panel(w).locator('.entry').filter({hasText:'Nested.glb'}).waitFor();
    await button(w,'Version history').click();
    await button(w,'Restore as new version').first().click();
    await panel(w).getByText(/Version 4/).waitFor();
    await button(w,'Version history').click();
    await button(w,'Restore as new version').first().click();
    await panel(w).getByText(/Version 5/).waitFor();
    await w.context().setOffline(true);
    await panel(w).getByLabel('Tags',{exact:true}).fill('Saved offline');
    await button(w,'Save details').click();
    await panel(w).getByText(/Offline. Work saved/).waitFor();
    assert.equal(history.at(-1).version,5);
    await w.context().setOffline(false);
    await panel(w).getByText(/Version 6/).waitFor();
    const plan={format:'rig-plan/1',title:'Beacon rig',notes:'Check the elbow',body:'Biped',joints:[{name:'Shoulder',parent:-1,x:.4,y:.4}]};
    w.once('dialog',d=>d.accept());
    await panel(w).locator('input[multiple]').setInputFiles({name:'Beacon.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plan))});
    await panel(w).getByText(/Version 1/).first().waitFor();
    await button(w,'Open in Studio').click();
    const direction=w.getByLabel('Direction',{exact:true});
    await direction.fill('Edited in Web Studio');
    await button(w,'Save changes').click();
    await button(w.getByRole('navigation',{name:'Workspace'}),'Models').click();
    await w.waitForFunction(status=>document.querySelector('.manage-library')?.dataset.status===status,pilot.eventHost?'Live':'Synced');
    await button(w,'Manage asset library').click();
    await panel(w).locator('.entry').filter({hasText:'Beacon rig'}).first().click();
    await panel(w).getByText(/Version 2/).waitFor();
    assert.equal([...rows.values()].filter(row=>row.kind==='rig').length,1);
    await d.reload();
    await d.locator('.asset').filter({hasText:'Nested.glb'}).waitFor();
    await d.locator('.asset').filter({hasText:'Beacon'}).first().waitFor();
    await button(d,'Manage asset library').click();
    await panel(d).locator('.entry').filter({hasText:'Saved offline'}).waitFor();
    await panel(d).locator('.entry').filter({hasText:'Beacon rig'}).first().click();
    await button(d,'Open in Studio').click();
    await d.getByLabel('Direction',{exact:true}).waitFor();
    assert.equal(await d.getByLabel('Direction',{exact:true}).inputValue(),'Edited in Web Studio');
    await button(d.getByRole('navigation',{name:'Workspace'}),'Models').click();
    await button(d,'Manage asset library').click();
    const tree=await d.evaluate(()=>JSON.parse(localStorage.getItem('prop-dragon:project-groups:v1')));
    assert.deepEqual(tree[0].folders,[root]);
    assert.equal(tree[0].drives[0].name,'Archive');
    assert.equal(tree[0].id,project);
    await button(d,'Close asset library').click();
    if(!await button(d,'Google Drive').first().isVisible())await button(d,'Sources').click();
    await button(d,'Google Drive').first().click();
    await button(d,'Connect Google Drive').click();
    await d.locator('.drive-browser .cloud-entry').filter({hasText:'Private.glb'}).click();
    await d.getByLabel('Import destination').selectOption(scratch);
    const before=history.length;
    await button(d,'Import to Local').click();
    await d.getByText(/Added Private.glb to Scratch/).waitFor();
    await button(d,'Close folder').click();
    await d.locator('.switch select').selectOption(scratch);
    await d.locator('.asset').filter({hasText:'Private.glb'}).waitFor();
    assert.equal(history.length,before);
    await d.locator('.switch select').selectOption(project);
    await button(d,'Play & edit game').click();
    await button(d,'Create local game').click();
    await d.waitForFunction(id=>JSON.parse(localStorage.getItem('prop-dragon:project-groups:v1')).some(g=>g.folders.includes(id)),handOff);
    assert.equal(await d.locator('.switch select').inputValue(),project);
    assert.deepEqual(handoffs,[{name:'Harbor',recipe:projects[0].foundation}]);
    assert.deepEqual(await d.evaluate(()=>JSON.parse(localStorage.getItem('prop-dragon:project-groups:v1'))[0].folders),[root,handOff]);
    assert.deepEqual(errors,[]);
    console.log('PASS · Local promotion, metadata-only review, cross-device tags, recoverable conflict, restore, collections, offline edits, Web rig edits on Desktop, Drive to both project types and Foundation handoff');
  }catch(e){
    console.error(errors,requests.map(r=>r.action||r.op));
    for(const p of [w,d])if(p)console.error((await p.locator('body').innerText()).slice(-1000));
    throw e;
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
