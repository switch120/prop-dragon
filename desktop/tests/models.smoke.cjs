// Run after packaging with Playwright and Chromium available to Node:
// node desktop/tests/models.smoke.cjs
// WEB and SAMPLES override the web build and Workshop fixture directories.
// Set PW_CHROMIUM for a custom Chromium executable. No running app or login required.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require('playwright');
const {allowance}=require('../../infra/community/allowance.cjs');
const web=path.resolve(process.env.WEB||path.join(__dirname,'../../dist/web/browser'));
const samples=path.resolve(process.env.SAMPLES||path.join(__dirname,'../out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/Resources/studio/samples'));
const origin='https://prop-dragon.test';
const screenshots=fs.mkdtempSync(path.join(os.tmpdir(),'prop-dragon-models-'));
const {compareMaterials}=require('../../tests/compare-glb.cjs');
const models=Array.from({length:20},(_,i)=>({
  id:'radio'+i,name:i===0?'Beacon':i===1?'Radio':'Transmitter '+i,kind:'model',bytes:fs.statSync(path.join(samples,'rig.glb')).size,
  path:'art/device'+i+'.glb',mtime:10,aliases:[],uses:[],
  facts:{triangles:i===19?501000:508,instances:2,textures:0,clips:['Wave'],bones:3}
}));
const scene={id:'dock',name:'Dock',kind:'scene',path:'levels/dock.tscn',bytes:500,mtime:10,aliases:[],uses:[]};
const projects=['Cinder Bay','Slate Harbor'].map((name,i)=>({
  name,id:i?'slate':'cinder',total:i?0:models.length+1,revision:'1',version:'4.7',renderer:'Compatibility',
  failed:false,updated:'2026-12-21T12:00:00Z'
}));
const data={'/api/projects':projects,'/api/projects/workshop/report':{},'/api/copper/library/activity/inbox':[],'/api/sounds/starter':[]};
for(const p of projects){
  data['/api/projects/'+p.id]={...p,assets:p.total?[...models,scene]:[]};
  data['/api/copper/library/'+p.id+'/tags']={
    byId:p.total?{radio0:['Signal','Rig'],radio1:['Rig','Map']}:{},count:p.total,enabled:false,running:false,revision:p.revision
  };
  data['/api/copper/library/'+p.id+'/thread']={enabled:true,reviews:true,more:false,provider:'codex',turns:[{
    id:p.id+'1',phase:'completed',at:p.updated,question:'What should I look at first in '+p.name+'?',
    reply:p.total?'Start with the Beacon silhouette.':'No models are indexed yet.',review:false,links:p.total?['radio0','radio1']:[]
  }]};
}
for(const model of models){
  data['/api/copper/library/cinder/'+model.id+'/conversation/Discuss']={
    configured:true,provider:'codex',turns:[
      {question:'What can move?',reply:'Try the arm on '+model.name+'.'},
      {question:'Which animation should I play?',reply:'Select Wave to see it move.'}
    ]
  };
}

async function accountCheck(page,button,shot){
  // Start in the web UI, then reload under a fake preload bridge. The same
  // fixture-only network guard applies throughout, including to account actions.
  await button('Account menu').click();
  assert.equal(await button('Manage account').count(),0);
  const revisions=[1,2,3].map(n=>'1b5cb10a-6e53-4390-ab13-74f035f70a2'+n);
  const now=Date.now(),today=new Date(now).toISOString().slice(0,10);
  const usage=allowance('Community',true,{[revisions[0]]:{[today]:[190,1,8,12,4,5,5]}},now);
  usage.extra=require('../../infra/community/packs.cjs').extras('Community',true);
  const proof=process.env.PROOF;
  const image=fs.readFileSync(proof?path.join(proof,'concept.jpg'):path.join(samples,'rig.png')).toString('base64');
  const spec=proof?JSON.parse(fs.readFileSync(path.join(proof,'sculpture.json'),'utf8')):{title:'Fin',surfaces:[{name:'Fin',axis:'y',profile:3,color:'55aeef',metal:.1,rough:.4,sections:[[0,0,0,.15,.22,0],[0,.4,0,.3,.3,10],[.3,.72,0,.01,.01,0]]}]};
  await page.addInitScript(({revisions,usage,image,spec})=>{
    const jobs=window.modelReviewJobs=[];
    const log=window.privacyCalls={reads:0,writes:[],other:[]};
    const meter=window.usageFixture={offline:false,reads:0};
    let saved={privateOnly:false,revision:'0',reuseEnabled:false};
    window.dragon={
      progress:()=>()=>{},settings:()=>()=>{},
      workspace:async r=>{
        if(r.op==='community'&&r.action==='browse')return {value:{workspace:true,me:'',profiles:[],items:[],downloads:{month:'2026-12',remaining:null,limit:null,received:[]}}};
        const key='pd-'+revisions[0];
        if(r.op==='generateArt'&&r.key===key){
          const item={id:r.id,status:'ready',prompt:'Rescue robot',created:Date.now(),...(r.type==='judge'
            ?{type:'review',sources:r.sources,paired:true,winner:'original'}
            :{type:'mesh',parent:r.sources[0],sources:[revisions[1]],weathered:r.weathered})};
          jobs.unshift(item);return {value:{workspace:true,item:{...item,status:'queued'}}};
        }
        if(r.op==='gallery'&&r.key===key)return {value:{workspace:true,items:[...jobs,
          {type:'mesh',id:revisions[2],sources:[revisions[1]],status:'ready',created:Date.now(),prompt:'Rescue robot'},
          {type:'image',id:revisions[1],sources:[],approved:true,status:'ready',created:Date.now()-30000,prompt:'Rescue robot'}
        ]}};
        const study=jobs.find(i=>i.id===r.id);
        if(r.op==='artwork'&&study)return {value:{workspace:true,result:study.paired?{winner:'original',reason:'The original matches better.'}:spec}};
        if(r.op==='artwork'&&r.key===key)return {value:{workspace:true,...(r.id===revisions[2]?{result:spec}:{image})}};
        return {value:{workspace:true,projects:[{key:'pd-'+revisions[0],rev:'1',name:'Team adventure',platform:'Desktop',
        description:'',genre:'Adventure',directions:'',foundation:{v:1,mode:'adventure',theme:'desert',fits:1,seconds:45,speed:5,seed:16,count:5}}]}};},
      status:async()=>({value:{version:'test',native:true,python:true,blender:false,godot:false,reports:{}}}),
      member:async()=>({value:{id:'810b5c80-c9ff-4f06-aaad-f52b85f3d74a',email:'member@example.test',
        role:'global-admin',plan:'Community',status:'active',createdAt:'2026-01-01T00:00:00Z',marketingOptIn:false}}),
      testRefill:async order=>{
        if(order.pool!=='render'||order.cents!==700||order.revision!=='0')return {error:'Invalid order'};
        usage.extra.test.render+=500;
        usage.extra.revision=revisions[0];
        return {value:usage};
      },
      usage:async()=>{
        meter.reads++;
        return meter.offline?{error:'Could not sync usage.'}:{value:usage};
      },
      remembered:async()=>({value:true}),
      saveProfile:async()=>log.other.push('profile'),consent:async()=>log.other.push('marketing'),
      generation:async()=>++log.reads===2?{error:'Privacy service offline.'}:{value:saved},
      saveGeneration:async change=>{
        log.writes.push(change);
        // The main process reloads on 409. The second save receives that
        // latest revision, with private mode still on, instead of an overwrite.
        const conflict=log.writes.length===2;
        saved={...saved,revision:revisions[log.writes.length-1],privateOnly:conflict||change.privateOnly};
        return {value:{...saved,conflict}};
      }
    };
  },{revisions,usage,image,spec});
  await page.reload();
  await button('Account menu').click();
  assert.equal(await page.getByRole('button',{name:/metrics/i,includeHidden:true}).count(),0);
  assert.equal(await page.evaluate(()=>window.privacyCalls.reads),0);
  await button('Manage account').click();
  let account=page.getByRole('dialog',{name:'App settings'});
  const name='Always keep generated assets private';
  const toggle=checked=>account.getByRole('switch',{name,exact:true,checked});
  const profile=account.getByRole('textbox',{name:'Display name'});
  await toggle(false).waitFor();
  await account.getByText(/Hosted reuse is off today/).waitFor();
  await account.getByText(/never grants permission to share/).waitFor();
  await profile.fill('Unsaved draft');
  await toggle(false).click();
  await toggle(true).waitFor();
  await account.locator('.generation-privacy').scrollIntoViewIfNeeded();
  await shot('privacy');
  await toggle(true).click();
  await account.getByRole('alert').filter({hasText:'changed elsewhere'}).waitFor();
  await toggle(true).click();
  await toggle(false).waitFor();
  await button('Refresh account',account).click();
  await account.getByRole('alert').filter({hasText:'Privacy service offline.'}).waitFor();
  assert.equal(await account.getByRole('switch',{name}).count(),0);
  await button('Reload',account).click();
  await toggle(false).waitFor();
  assert.equal(await profile.inputValue(),'Unsaved draft');
  assert.equal(await account.getByRole('switch',{name:'Product news and offers'}).getAttribute('aria-checked'),'false');
  assert.deepEqual(await page.evaluate(()=>window.privacyCalls),{reads:3,other:[],writes:[
    {privateOnly:true,revision:'0'},{privateOnly:false,revision:revisions[0]},{privateOnly:false,revision:revisions[1]}
  ]});
  await button('Close settings',account).click();
  const rail=page.getByRole('navigation',{name:'Workspace'});
  const shortcut=button('Usage',rail);
  await shortcut.hover();
  const tooltip=page.getByRole('tooltip').filter({hasText:'Agent'}).filter({hasText:'Render'});
  await tooltip.waitFor();
  assert((await shortcut.boundingBox()).y<(await button('Account menu',rail).boundingBox()).y);
  await shot('usage-tooltip');
  await shortcut.click();
  account=page.getByRole('region',{name:'App settings'});
  await account.getByRole('button',{name:'Usage',exact:true,pressed:true}).waitFor();
  for(const name of ['Agent credits','Render credits'])
    await account.getByRole('heading',{name,exact:true}).waitFor();
  await account.getByText(/Weekly bonus/).first().waitFor();
  await account.getByText('211 Agent · 14 Render estimated').waitFor();
  assert.equal(await account.getByText('100,000 left').count(),2);
  await account.getByText('200 of 200 left').waitFor();
  await shot('usage');
  await account.locator('.packs summary').click();
  await button('Test Agent refill',account).click();
  await button('Cancel',account).click();
  await button('Test Render refill',account).click();
  await button('Confirm free test',account).click();
  await account.getByText('Added 500 test Render credits. No charge.').waitFor();
  await account.getByText('0 purchased · 500 test').waitFor();
  const tools=account.locator('pd-credit-tools');
  await tools.locator('summary').filter({hasText:'Credit activity'}).click();
  await tools.getByText('No hosted credits spent this month.').waitFor();
  await tools.locator('summary').filter({hasText:'Estimate a prop'}).click();
  await tools.getByText('After completion · 100,194 Agent · 99,985 Render left. Uses 6 bonus first.').waitFor();
  assert.equal(await page.locator('#usage-popover').getByText('100,500',{exact:true}).count(),0);
  await shot('credit-tools');
  await tools.locator('summary').filter({hasText:'Estimate a prop'}).click();
  await tools.locator('summary').filter({hasText:'Credit activity'}).click();
  await shot('refill');
  const refresh=button('Refresh usage',account);
  const error=account.getByRole('alert').filter({hasText:'Could not sync usage.'});
  const before=await page.evaluate(()=>{
    window.usageFixture.offline=true;
    return window.usageFixture.reads;
  });
  assert(before>0);
  await refresh.click();
  await error.waitFor();
  await page.evaluate(()=>window.usageFixture.offline=false);
  await refresh.click();
  await error.waitFor({state:'hidden'});
  await account.getByRole('heading',{name:'Render credits',exact:true}).waitFor();
  assert(await page.evaluate(()=>window.usageFixture.reads)>=before+2);
}

async function checkCategories(page,button,rail,rows){
  const field=label=>page.getByLabel(label,{exact:true});
  await field('Asset category').selectOption('Weapons');
  await field('Filter by category').selectOption('Weapons');
  await field('Filter by tag').selectOption('Rig');
  await rows.getByText('Beacon',{exact:true}).waitFor();
  assert.equal(await rows.count(),1);
  await button('Checks for Weapons').click();
  const panel=page.locator('gam-performance');
  await panel.locator('.caption').filter({hasText:'1 open'}).waitFor();
  assert.equal(await field('Checks category').inputValue(),'Weapons');
  assert.equal(await field('Checks tag').inputValue(),'Rig');
  await panel.locator('summary').click();
  await panel.locator('gam-model-thumb img.ready').waitFor();
  const image=panel.locator('.thumb.model');
  assert.match(await image.locator('img').getAttribute('src'),/radio0\/thumbnail/);
  await page.mouse.click(...await image.evaluate(el=>{
    const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];
  }));
  await button('Back to Checks').click();
  await panel.locator('details[open]').waitFor();
  assert.equal(await field('Checks tag').inputValue(),'Rig');
  await button('Clear filters',panel).click();
  await button('Models',rail).click();
  assert.equal(await field('Filter by category').inputValue(),'Weapons');
  await field('Filter by category').selectOption('');
  await field('Asset category').selectOption('');
}

async function guidedReview(page,button,shot){
  const panel=page.locator('gam-performance'),guide=panel.locator('.guide');
  await button('Guided review',panel).click();
  await guide.getByRole('heading',{name:'Transmitter 19'}).waitFor();
  await guide.locator('ol').waitFor();
  await guide.locator('.thumb.model img.ready[src*="/radio19/thumbnail"]').waitFor();
  await shot('checks-guide');
  const priority=guide.getByLabel('Priority for Transmitter 19');
  await priority.selectOption('Low');
  await guide.getByText('Your priority').waitFor();
  assert.equal(await guide.locator('[aria-pressed=true]').last().innerText(),'Dense geometry');
  await priority.selectOption('');
  await guide.getByText('Rule priority').waitFor();
  await button('Quick review',guide).click();
  await guide.locator('ol').waitFor({state:'detached'});
  await button('Technical',guide).click();
  await guide.locator('.metrics').waitFor();
  await button('Draft question',guide).click();
  const text=page.getByLabel('Message Copper');
  await text.waitFor();
  assert.match(await text.inputValue(),/measurements.*Dense geometry/);
  assert(await text.evaluate(el=>el.clientHeight+2>=el.scrollHeight),'The initial question must be fully visible');
  await page.locator('gam-guide .check-draft button.send').waitFor();
  await page.waitForFunction(()=>['pd-model-checks .review','gam-guide .check-draft button.send'].every(selector=>{
    const button=document.querySelector(selector);
    if(!button)return false;
    const box=button.getBoundingClientRect();
    return [box.top+3,box.bottom-3].every(y=>button.contains(document.elementFromPoint(box.x+box.width/2,y)));
  }));
  await shot('check-question');
  await text.fill('A draft just for dense geometry');
  const ordinary=button('Ask Copper',page.locator('.inspector'));
  await ordinary.click();
  await page.waitForFunction(()=>document.querySelector('gam-guide textarea')?.value==='');
  await text.fill('A separate discussion');
  await button('Back to Checks').click();
  await button('Draft question',guide).click();
  await text.waitFor();
  assert.equal(await text.inputValue(),'A draft just for dense geometry');
  await ordinary.click();
  await page.waitForFunction(()=>document.querySelector('gam-guide textarea')?.value==='A separate discussion');
  await button('Back to Checks').click();
  await guide.locator('.metrics').waitFor();
  await button('Record feedback',guide).click();
  const dialog=page.locator('pd-feedback dialog[open]');
  await dialog.getByText('Project checks · Dense geometry').waitFor();
  await dialog.locator('textarea').fill('Keep the original silhouette at player distance.');
  await button('Queue feedback',dialog).click();
  await guide.getByText('Feedback queued').waitFor();
  await button('No direct link',guide).click();
  await guide.getByText('Feedback queued').waitFor({state:'detached'});
  await button('Draft question',guide).click();
  await text.waitFor();
  assert.match(await text.inputValue(),/read-only verification/);
  await button('Back to Checks').click();
  await button('All checks',panel).click();
  await panel.locator('.caption').filter({hasText:'2 open'}).waitFor();
}

async function exercise(browser,compact){
  const viewport=compact?{width:1050,height:710}:{width:1440,height:940};
  const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];
  // Only serve fixture reads. A stray send, upload or external request fails the test.
  await context.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url()),p=url.pathname;
    if(url.origin===origin&&request.method()==='GET'){
      if(compact&&(p.endsWith('/thread')||p.endsWith('/conversation/Discuss'))&&Object.hasOwn(data,p))
        return route.fulfill({json:{...data[p],provider:'propdragon'}});
      if(Object.hasOwn(data,p))return route.fulfill({json:data[p]});
      if(p==='/api/projects/workshop/assets/rig/preview')return route.fulfill({path:path.join(samples,'rig.png')});
      const model=/^\/api\/projects\/cinder\/assets\/radio\d+\/(thumbnail|file)$/.exec(p);
      if(model)return route.fulfill({path:path.join(samples,model[1]==='thumbnail'?'rig.png':'rig.glb')});
      const file=path.resolve(web,'.'+(p==='/'?'/index.html':p));
      if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    }
    errors.push('Unexpected '+request.method()+' '+p);
    return route.abort();
  });
  await require('./companion.fixture.cjs')(context,origin,compact,(page,name)=>
    page.screenshot({path:path.join(screenshots,(compact?'compact-':'wide-')+name+'.png')}));
  assert.deepEqual(errors,[]);
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.addInitScript(compact=>{
    localStorage.setItem('project','cinder');
    localStorage.setItem('prop-dragon:local:preferences',JSON.stringify({compact}));
  },compact);
  const shot=name=>page.screenshot({path:path.join(screenshots,(compact?'compact-':'wide-')+name+'.png')});
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const rail=page.getByRole('navigation',{name:'Workspace'});
  const project=page.getByLabel('Project',{exact:true});
  const pin=button('Copper project chat');
  const search=page.getByRole('searchbox',{name:'Search assets'});
  const list=page.locator('aside.library .assets');
  const rows=list.locator('.model-row');
  const inspector=page.locator('.inspector');
  const canvas=page.locator('.surface canvas');
  const projectDraft=page.locator('gam-thread textarea');
  const modelDraft=page.locator('gam-guide textarea');
  const history=name=>page.getByText('What should I look at first in '+name+'?',{exact:true});
  const layout=async name=>{
    await button(name).click();
    await page.getByRole('button',{name,exact:true,pressed:true}).waitFor();
    await canvas.waitFor({state:name==='Chat only'?'hidden':'visible'});
    await projectDraft.waitFor({state:name==='Model only'?'hidden':'visible'});
  };
  try{
    await page.goto(origin);
    await canvas.waitFor();
    assert.equal(await page.locator('pd-companion').count(),0);
    assert.equal(await button('Models',rail).getAttribute('aria-current'),'page');
    for(const name of ['Assets','Copper','Sound'])assert.equal(await button(name,rail).count(),0);
    assert.equal(await button('Copper',inspector).count(),0);
    const a=await pin.boundingBox(),b=await search.boundingBox(),c=await list.boundingBox();
    assert(a.y+a.height<=b.y&&b.y+b.height<=c.y,'Project chat is above search and catalog');
    await list.evaluate(el=>el.scrollTop=el.scrollHeight);
    assert((await list.evaluate(el=>el.scrollTop))>0);
    assert.deepEqual(await pin.boundingBox(),a);
    await list.evaluate(el=>el.scrollTop=0);
    await checkCategories(page,button,rail,rows);
    await pin.click();
    await history('Cinder Bay').waitFor();
    await require('../../preview/copper-avatar.cjs')(page.locator('gam-thread .by .copper-avatar'));
    await page.waitForFunction(()=>document.activeElement.matches('gam-thread textarea'));
    await projectDraft.fill('Optimize Beacon');
    const price=page.locator('#thread-cost');
    await price.getByText('Enter starts optimization',{exact:false}).first().waitFor();
    assert.match(await price.innerText(),compact?/up to 13 Agent/i:/0 Prop Dragon credits/);
    assert(await price.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    await shot('optimize-price');
    await projectDraft.fill('');
    // Each keystroke must reach the textarea. A bulk fill hides keydown regressions.
    await projectDraft.pressSequentially('Look at the shipe');
    await projectDraft.press('Backspace');
    await projectDraft.press('Shift+Enter');
    await projectDraft.pressSequentially('Check size / shape.');
    const draft='Look at the ship\nCheck size / shape.';
    assert.equal(await projectDraft.inputValue(),draft);
    assert.equal(await button('Split view').getAttribute('aria-pressed'),'true');
    const modelBox=await canvas.boundingBox(),chatBox=await projectDraft.boundingBox();
    assert(modelBox.y+modelBox.height<=chatBox.y&&chatBox.y+chatBox.height<=viewport.height);
    await shot('split');
    await layout('Chat only');
    await inspector.waitFor();
    await button('Toggle details').click();
    await inspector.waitFor({state:'hidden'});
    await layout('Model only');
    await inspector.waitFor({state:'hidden'});
    await button('Toggle details').click();
    await inspector.waitFor();
    await layout('Split view');
    await button('Toggle Copper chat').click();
    await projectDraft.waitFor({state:'hidden'});
    await button('Toggle Copper chat').click();
    assert.equal(await projectDraft.inputValue(),draft);

    const filters=page.locator('aside.library .filters');
    assert.deepEqual(await filters.locator('button').allTextContents(),['All','Models','Sounds']);
    assert.equal(await list.getByText('Dock',{exact:true}).count(),0);
    await page.locator('.tagbar .review-filter').click();
    await rows.first().waitFor({state:'detached'});
    await page.locator('.tagbar .review-filter').click();
    await button('All',filters).click();
    await search.fill('no-match-XYZ');
    await page.getByText('No matching assets',{exact:true}).waitFor();
    assert.equal(await projectDraft.inputValue(),draft);
    await search.fill('Radio');
    await rows.getByText('Radio',{exact:true}).click();
    await page.getByText('Try the arm on Radio.',{exact:true}).waitFor();
    const speakers=page.locator('gam-guide .mine + .copper-by');
    assert.equal(await speakers.count(),2);
    for(const speaker of await speakers.all())await require('../../preview/copper-avatar.cjs')(speaker);
    assert.equal(await page.locator('gam-guide .mine.copper-by, gam-guide .mine .copper-avatar').count(),0);
    assert.equal(await modelDraft.inputValue(),'');
    await modelDraft.pressSequentially('Model draft');
    await pin.click();
    assert.equal(await projectDraft.inputValue(),draft);
    await page.getByLabel('Copper conversation').selectOption('Discuss');
    assert.equal(await modelDraft.inputValue(),'Model draft');
    await button('Sounds',inspector).click();
    await inspector.getByRole('heading',{name:'Studio attachments',exact:true}).waitFor();
    await button('New sound',inspector).waitFor();
    await shot('model');
    await button('New sound',inspector).click();
    await page.getByLabel('Recording input').waitFor();
    await shot('sound');
    await button('Close Add sound').click();
    await button('Models',rail).click();
    await canvas.waitFor();

    await pin.click();
    await project.selectOption('slate');
    await history('Slate Harbor').waitFor();
    assert.equal(await rows.count(),0);
    assert.equal(await history('Cinder Bay').count(),0);
    assert.equal(await projectDraft.inputValue(),'');
    await projectDraft.pressSequentially('Harbor');
    await project.selectOption('cinder');
    await history('Cinder Bay').waitFor();
    assert.equal(await projectDraft.inputValue(),draft);
    await project.selectOption('slate');
    await history('Slate Harbor').waitFor();
    assert.equal(await projectDraft.inputValue(),'Harbor');
    await project.selectOption('cinder');
    await history('Cinder Bay').waitFor();

    await button('Studio',rail).click();
    const tools=page.getByRole('group',{name:'Studio tools'});
    await button('Animation',tools).click();
    await button('New animation').waitFor();
    await button('Rigging',tools).click();
    await button('Add picture').waitFor();
    await shot('rig');
    await button('Sound',tools).click();
    await page.locator('sound-studio').waitFor();
    await button('Community',rail).click();
    await page.locator('pd-community').waitFor();
    await shot('community');
    await button('Model catalog',page.locator('pd-community')).click();
    const exchange=page.locator('pd-community pd-exchange');
    await exchange.getByText(/First-party starters only/).waitFor();
    await exchange.getByRole('heading',{name:'Foundation collection · 60 models'}).waitFor();
    // Sterling is a standalone Community card outside the Foundation grid.
    assert.equal(await exchange.locator('.grid > article').count(),60);
    assert.equal(await exchange.locator('article').count(),61);
    await exchange.getByRole('button',{name:'Download Sterling GLB',exact:true}).waitFor();
    for(const name of ['Game assets','Wildlife','Share a model','Create profile','Get a copy']){
      assert.equal(await button(name,exchange).count(),0);
    }
    await button('Library',page.locator('pd-community')).click();
    await page.getByRole('searchbox',{name:'Search starters'}).fill('Biped');
    await page.locator('pd-community').getByText('Biped',{exact:true}).click();
    const motion=page.locator('pd-motion-studio');
    await motion.getByLabel('Search models').fill('Beacon');
    await motion.getByText('Beacon',{exact:true}).click();
    await button('Save and view on model').click();
    await inspector.locator('pd-rig-reference').getByText('Biped',{exact:true}).waitFor();
    await button('Community',rail).click();
    await button('Prepare to share',page.locator('pd-community')).click();
    await page.getByRole('checkbox',{name:/Rig · Biped/}).check();
    await page.getByLabel('Sign your work').fill('Test studio');
    await page.getByLabel('Source and rights holder').fill('Workshop sample');
    // The export is explicit and must omit all reference media and local paths.
    const zip=button('Export local ZIP');
    await zip.click();
    await page.getByText('Confirm the files are cleared before exporting.').waitFor();
    await page.getByRole('checkbox',{name:/I have permission/}).check();
    const [download]=await Promise.all([page.waitForEvent('download'),zip.click()]);
    const {unzipSync}=await import('three/examples/jsm/libs/fflate.module.js');
    const files=unzipSync(fs.readFileSync(await download.path()));
    assert.deepEqual(Object.keys(files).sort(),['CREDITS.txt','manifest.json','model-1.glb','rig-2.json']);
    assert.deepEqual(Buffer.from(files['model-1.glb']),fs.readFileSync(path.join(samples,'rig.glb')));
    assert.equal(JSON.parse(Buffer.from(files['rig-2.json'])).joints.length,14);
    const manifest=JSON.parse(Buffer.from(files['manifest.json']));
    assert.equal(manifest.signature,'Test studio');
    assert.equal(manifest.components[0].sha256,require('node:crypto').createHash('sha256').update(files['model-1.glb']).digest('hex'));
    assert(!JSON.stringify(manifest).includes('art/device'));
    await button('Save private draft').click();
    await button('Export credits').waitFor();
    await page.getByText('Review credits').click();
    await page.getByText(/Private use only/).waitFor();
    await page.locator('article').getByText('Rig · Biped',{exact:true}).waitFor();
    await button('Models',rail).click();
    await canvas.waitFor();
    await pin.click();
    assert.equal(await projectDraft.inputValue(),draft);
    const checks=button('Project checks',rail),badge=checks.locator('.checks-badge');
    await badge.waitFor();
    assert.equal(await badge.textContent(),'1');
    await search.fill('Radio');
    await button('Collapse library').click();
    await checks.click();
    const sections=page.locator('gam-performance details');
    const section=title=>sections.filter({has:page.locator('summary',{hasText:title})});
    await section('Dense geometry').waitFor();
    assert.equal(await page.locator('gam-performance details[open]').count(),0);
    await shot('checks');
    const types=page.getByLabel('Finding type',{exact:true});
    const findingSearch=page.getByLabel('Search findings',{exact:true});
    const totalFor=label=>page.locator('gam-performance .totals button').filter({hasText:label});
    const checkTotal=async(label,n)=>{
      await totalFor(label).locator('strong').filter({hasText:new RegExp('^'+n+'$')}).waitFor();
    };
    await types.selectOption('other');
    await section('No direct link').waitFor({state:'detached'});
    await section('Dense geometry').waitFor();
    await checkTotal('High priority',1);
    await checkTotal('Medium priority',0);
    await types.selectOption('references');
    await section('Dense geometry').waitFor({state:'detached'});
    await section('No direct link').waitFor();
    await checkTotal('High priority',0);
    await findingSearch.fill('Transmitter 19');
    await checkTotal('Open findings',1);
    await checkTotal('Medium priority',1);
    assert.equal(await section('No direct link').getByText('Optimize',{exact:true}).count(),0);
    await types.selectOption('');
    await checkTotal('Open findings',2);
    await checkTotal('High priority',1);
    // Follow the selected issue even when a higher priority one exists on the same model.
    const modelChecks=page.getByRole('region',{name:'Model checks'});
    await section('No direct link').locator('summary').click();
    await button('Transmitter 19',section('No direct link')).click();
    await modelChecks.getByText(/Play the scene or trigger/).waitFor();
    await modelChecks.getByRole('button',{name:'Dense geometry',exact:true}).click();
    await modelChecks.getByText('High priority',{exact:true}).waitFor();
    assert(await page.locator('main h1').evaluate(el=>el.clientWidth>=100),'Leave room for the model name');
    await modelChecks.getByText(/501,000 triangles/).waitFor();
    await modelChecks.getByText(/Keep the original/).waitFor();
    await shot('model-checks');
    await button('Review with Copper',modelChecks).click();
    const copperReview=page.getByRole('dialog',{name:'Copper review'});
    await copperReview.getByText(/No direct references found/).waitFor();
    assert.equal(await button('Create smaller copy',copperReview).count(),0,'Rigged models need a prepared copy');
    await button('Choose GLB copy',copperReview).waitFor();
    await shot('review-no-copy');
    await page.keyboard.press('Escape');
    await copperReview.waitFor({state:'hidden'});
    await modelChecks.getByText(/501,000 triangles/).waitFor();
    await page.keyboard.press('Escape');
    await section('No direct link').locator('.recent').waitFor();
    // An explicit guide request follows the local switch, even through a conflicting filter.
    await totalFor('Medium priority').click();
    await button('Transmitter 19',section('No direct link')).click();
    await button('Dense geometry',modelChecks).click();
    await button('View guide',modelChecks).click();
    await page.locator('gam-performance .guide h3').filter({hasText:'501,000 triangles'}).waitFor();
    await button('All checks').click();
    assert.equal(await findingSearch.inputValue(),'Transmitter 19');
    await guidedReview(page,button,shot);
    assert.equal(await findingSearch.inputValue(),'Transmitter 19');
    await findingSearch.fill('');
    await section('Dense geometry').waitFor();
    await section('Dense geometry').locator('summary').click();
    await section('No direct link').locator('summary').click();
    const opened=page.locator('gam-performance details[open]');
    await opened.filter({hasText:'No direct link'}).waitFor();
    assert.equal(await opened.count(),1);
    await opened.locator('gam-model-thumb img.ready').first().waitFor();
    assert(await opened.locator('gam-model-thumb img').count()<models.length,'Only load thumbnails near the visible rows');
    assert.equal(await opened.locator('.thumb.scene gam-icon').count(),1);
    const locate=button('Transmitter 18',opened);
    await locate.scrollIntoViewIfNeeded();
    const scrollTop=()=>page.locator('gam-performance .desk').evaluate(el=>el.scrollTop);
    const before=await scrollTop();
    assert(before>0);
    await locate.click();
    await canvas.waitFor();
    await checks.click();
    await locate.waitFor();
    assert(Math.abs(await scrollTop()-before)<3,'Return from the editor keeps Checks scroll position');
    await section('No direct link').getByLabel('Priority for Transmitter 18',{exact:true}).selectOption('Critical');
    await badge.filter({hasText:/^2$/}).waitFor();
    await opened.locator('summary').filter({hasText:'Critical'}).waitFor();
    await button('Mark reviewed',section('Critical')).click();
    await badge.filter({hasText:/^1$/}).waitFor();
    await findingSearch.fill('Transmitter 18');
    await checkTotal('Open findings',0);
    await button('Show reviewed · 1').click();
    await checkTotal('Reviewed findings',1);
    await checkTotal('Critical priority',1);
    await section('Critical').locator('summary').click();
    await button('Transmitter 18',section('Critical')).click();
    await modelChecks.getByText('Reviewed',{exact:true}).waitFor();
    await button('Back to Checks').click();
    await button('Models',rail).click();
    await canvas.waitFor();
    assert.equal(await modelChecks.count(),0,'A reviewed issue is not a new warning in Models');
    await checks.click();
    await totalFor('Critical priority').click();
    await section('Critical').waitFor();
    await button('Show open · 0').waitFor();
    await findingSearch.fill('Transmitter 19');
    await checkTotal('Reviewed findings',0);
    await button('Show open · 2').click();
    await checkTotal('Open findings',2);
    await section('Dense geometry').waitFor();
    await findingSearch.fill('');
    await project.selectOption('slate');
    await badge.waitFor({state:'hidden'});
    await project.selectOption('cinder');
    await badge.filter({hasText:/^1$/}).waitFor();
    await section('Dense geometry').locator('summary').click();
    await button('Transmitter 19',section('Dense geometry')).click();
    await canvas.waitFor();
    await page.waitForFunction(()=>{
      const list=document.querySelector('aside.library .assets');
      const row=list.querySelector('.asset.chosen');
      if(!row||list.scrollTop<=0)return false;
      const frame=list.getBoundingClientRect(),item=row.getBoundingClientRect();
      return item.top>=frame.top&&item.bottom<=frame.bottom;
    });
    assert.equal(await search.inputValue(),'');
    assert.equal((await list.locator('.chosen b').textContent()).trim(),'Transmitter 19');
    const title=page.locator('main .bar h1');
    assert.equal((await title.textContent()).trim(),'Transmitter 19');
    assert(await title.evaluate(el=>el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1),'Model title clipped on return path');
    await button('Back to Checks').waitFor();
    await shot('checks-selection');
    await button('Free fly').click();
    await canvas.press('Escape');
    await button('Free fly').waitFor();
    assert.equal(await button('Environments',rail).count(),0);
    await button('Maps',page.locator('aside.library')).click();
    await list.locator('.chosen b').filter({hasText:'Radio'}).waitFor();
    assert.equal(await rows.count(),1);
    await button('Free fly').waitFor();
    await page.getByLabel('Asset category').selectOption('Scenery');
    await page.getByRole('button',{name:'Checks for Scenery'}).waitFor();
    await page.getByLabel('Asset category').selectOption('');
    await page.getByRole('button',{name:'Checks for Maps'}).waitFor();
    await page.getByLabel('Filter by category').selectOption('');
    await list.locator('.chosen b').filter({hasText:'Transmitter 19'}).waitFor();
    await accountCheck(page,button,shot);
    await page.keyboard.press('Escape');
    await project.selectOption({label:'Team adventure'});
    await button('Play & edit game').click();
    await page.getByRole('button',{name:'Rover',exact:true,pressed:true}).waitFor();
    const downloading=page.waitForEvent('download');
    await button('Download Godot ZIP').click();
    const file=await downloading;
    assert.equal(file.suggestedFilename(),'Team_adventure-Godot.zip');
    await button('Close game preview').click();
    await button('Concept art').click();
    await page.waitForFunction(()=>document.querySelector('pd-concepts canvas')?.width===640);
    const gallery=page.locator('pd-concepts dialog');
    await gallery.locator('img').first().waitFor();
    assert.equal(await gallery.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
    await shot('gallery');
    if(process.env.PROOF&&viewport.width===1440){
      await gallery.screenshot({path:path.join(process.env.PROOF,'desktop.png')});
      await gallery.locator('canvas').screenshot({path:path.join(process.env.PROOF,'mesh.png')});
    }
    const [mesh]=await Promise.all([page.waitForEvent('download'),button('Download GLB').click()]);
    const buffer=fs.readFileSync(await mesh.path());
    assert.equal(buffer.toString('ascii',0,4),'glTF');
    const painted=JSON.parse(buffer.toString('utf8',20,20+buffer.readUInt32LE(12))).images?.length;
    if(process.env.PROOF){
      const original=fs.readFileSync(path.join(process.env.PROOF,'Rescue.glb'));
      if(painted)await compareMaterials(buffer,original);
      else assert.ok(buffer.equals(original));
    }
    await button('Weathered metal · Off').click();
    const [decorated]=await Promise.all([page.waitForEvent('download'),button('Download GLB').click()]);
    const textured=fs.readFileSync(await decorated.path());
    if(painted){
      const scene=JSON.parse(textured.toString('utf8',20,20+textured.readUInt32LE(12)));
      assert.ok(scene.materials.some(m=>m.pbrMetallicRoughness.metallicRoughnessTexture));
    }else assert.ok(textured.length>buffer.length);
    if(process.env.PROOF){
      fs.writeFileSync(path.join(process.env.PROOF,'Desktop.glb'),textured);
      await compareMaterials(textured,fs.readFileSync(path.join(process.env.PROOF,'Weathered.glb')));
    }
    await button('Weathered metal · On').click();
    assert.equal(await page.getByLabel('Review rounds').inputValue(),'1');
    await button('Review & refine · 6 Agent + 10 Render max').click();
    await button('Inspect alternate').waitFor({timeout:24000});
    assert.equal(await page.evaluate(()=>window.modelReviewJobs.length),2);
    await gallery.getByText('Keep the preferred version').waitFor();
    await button('Inspect alternate').click();
    await gallery.getByText('Previous mesh preferred',{exact:true}).waitFor();
    await button('Close concept art').click();
    assert.deepEqual(errors,[]);
    console.log('PASS',viewport,'Models, layouts, Copper keyboard input, project isolation, Studio, Community, Checks, free fly, account privacy and Usage');
  }catch(e){
    if(errors.length)console.error(errors);
    await shot('failure');
    throw e;
  }finally{await context.close();}
}

async function smoke(){
  for(const file of [path.join(web,'index.html'),path.join(samples,'rig.glb'),path.join(samples,'rig.png')])
    assert(fs.existsSync(file),'Package the app or set WEB and SAMPLES first. Missing '+file);
  console.log('Screenshots',screenshots);
  const browser=await chromium.launch({headless:true,executablePath:process.env.PW_CHROMIUM,
    args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  try{for(const compact of [false,true])await exercise(browser,compact);}
  finally{await browser.close();}
}
smoke().catch(e=>{console.error(e);process.exitCode=1;});
