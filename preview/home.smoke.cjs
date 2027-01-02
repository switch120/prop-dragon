'use strict';
// Local, synthetic UI controls only. Never contact a service or reuse a member profile.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const {join}=require('node:path');
async function check(){
  const html=readFileSync(process.env.PD_BETA_HTML||'dist/pilot/index.html','utf8');
  const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const {glb,fitted}=require('../infra/starter/model.cjs');
  const lantern=fitted('lantern','{"body":"CA773A","trim":"005354","accent":"FCE598","height":1.1}');
  const engine=process.env.PD_BROWSER||'chromium';
  const browser=await require('playwright')[engine].launch(engine==='chromium'?{args:['--enable-unsafe-swiftshader']}:{});
  const origin=pilot.origin,studio=origin+'/studio';
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
  const member={memberId:randomUUID(),plan:'Community',folders:false,hasModel:true,
    usage:{agent:{remaining:56},bonus:{remaining:0},render:{remaining:45},monthlyReset:'2027-01-01'}};
  const project={name:'Sky Orchard',key:'pd-'+randomUUID(),rev:randomUUID(),genre:'',description:'',platform:'',directions:'',
    foundation:{v:2,mode:'adventure',theme:'desert',speed:5,count:8,seconds:45,seed:47294,fits:0}};
  const other={...project,key:'pd-'+randomUUID(),rev:randomUUID(),name:'Frost Orchard',foundation:{...project.foundation,theme:'snow'}};
  const model={project:project.key,kind:'model',title:'Copper lantern',key:Date.now()+'#'+randomUUID(),version:2};
  const draft={id:randomUUID(),local:false,updated:Date.now(),source:{key:project.key,rev:project.rev},
    name:project.name,recipe:{...project.foundation,count:5}};
  const errors=[],requests=[];
  let projects=[project,other],models=[model],page,failLibrary=false;
  try{
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:940}});
    await context.routeWebSocket('**/*',ws=>ws.close());
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      const send=(json,status=200)=>route.fulfill({headers,json,status});
      if(url.protocol==='blob:'&&url.origin===origin)return route.continue();
      if(req.method()==='OPTIONS')return send({});
      if(url.origin===origin&&url.pathname==='/studio')return route.fulfill({contentType:'text/html',body:html});
      if(url.origin===pilot.domain&&url.pathname==='/oauth2/authorize'){
        const state=encodeURIComponent(url.searchParams.get('state'));
        return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+studio+'?code=test&amp;state='+state+'">'});
      }
      if(url.href===pilot.domain+'/oauth2/token')return send({id_token:'test',expires_in:3600});
      if(url.href===pilot.starter+'/starter'&&req.headers().authorization==='Bearer test'){
        const r=req.postDataJSON();
        requests.push(r.op);
        if(['account','join'].includes(r.op))return send(member);
        if(r.op==='workspace')return send({workspace:true,limit:2,creationSync:1,billingMode:'off',projects,creator:{displayName:'Alex',avatar:''}});
        if(r.op==='library'&&r.project===other.key)return send({workspace:true,items:[]});
        if(r.op==='library'&&r.project===project.key)return send(failLibrary?{workspace:true}:{workspace:true,
          items:[...models,{...model,key:'other',project:other.key,title:'Other project only'}]});
        if(r.op==='gallery'&&r.key===project.key)return send({workspace:true,items:[]});
        if(r.op==='creation'&&r.project===project.key&&r.key===model.key)return send({
          workspace:true,key:model.key,revision:{version:2,parts:lantern.parts},name:'Copper lantern.glb',bytes:glb(lantern).toString('base64')});
        if(r.op==='history'&&r.key===model.key)return send({workspace:true,rows:[]});
        if(r.op==='kits')return send({workspace:true,kits:[]});
        errors.push('Unexpected operation '+r.op);
      }else errors.push('Unexpected request '+url.pathname);
      return route.abort();
    });
    page=await context.newPage();
    page.setDefaultTimeout(9500);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,300));});
    page.on('console',msg=>{if(msg.type()==='error'){errors.push(msg.text().slice(0,260));console.error(errors.at(-1));}});
    const button=name=>page.getByRole('button',{name,exact:true});
    const home=page.locator('pd-studio-home');
    const shot=async name=>{
      if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,engine+'-'+name+'.png')});
    };
    async function login(){
      await page.goto(studio);
      await button('Continue with email').click();
      await home.waitFor();
    }
    await page.goto(studio);
    await page.evaluate(({owner,project,draft})=>{
      localStorage.setItem('pd.last-game.'+owner,project.key);
      localStorage.setItem('pd:game-preview:1:'+encodeURIComponent(owner)+':'+draft.id,JSON.stringify(draft));
    },{owner:member.memberId,project,draft});
    await login();
    const resume=button('Continue Sky Orchard');
    await resume.waitFor();
    await home.locator('.last-landscape img.pilot').waitFor();
    await home.getByText('Copper lantern',{exact:true}).waitFor();
    assert.match(await home.innerText(),/8 → 5/);
    assert.match(await home.innerText(),/v2/);
    assert.doesNotMatch(await home.innerText(),/Other project only/);
    for(const [width,height] of [[1440,940],[1050,710],[390,844],[320,568]]){
      await page.setViewportSize({width,height});
      await shot('home-'+width);
      const size=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
      assert(size[0]<=size[1],JSON.stringify(size));
      const box=await resume.boundingBox();
      assert(box.y+box.height<=height,JSON.stringify({width,box}));
    }
    await page.setViewportSize({width:1440,height:940});
    assert(!requests.includes('creation'),'Home fetched a model before it was opened');
    await home.getByText('Copper lantern',{exact:true}).click();
    await page.locator('.bar h1').filter({hasText:'Copper lantern'}).waitFor();
    assert.equal(requests.filter(x=>x==='creation').length,1);
    await button('Home').click();
    await home.locator('.draft').click();
    const panel=page.locator('pd-foundation dialog[open]');
    await panel.waitFor();
    assert.match(await panel.innerText(),/Sky Orchard/);
    const chooseOther=async()=>{
      await button('Open another project').click();
      await page.getByRole('dialog',{name:'Open another project'}).getByRole('button',{name:/Frost Orchard/}).click();
    };
    await chooseOther();
    await button('Keep editing').click();
    await panel.getByRole('heading',{name:'Sky Orchard',exact:true}).waitFor();
    await button('Close game preview').click();
    await page.getByRole('dialog',{name:'Keep this draft?'}).getByRole('button',{name:'Set aside and try another'}).click();
    await home.waitFor();
    await button('Open model tools').click();
    await home.waitFor({state:'hidden'});
    await button('Home').press('Enter');
    await resume.waitFor();
    await resume.press('Enter');
    await panel.waitFor();
    for(const width of [1280,390,320]){
      await page.setViewportSize({width,height:800});
      await shot('editor-'+width);
      assert(await panel.locator('.top').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    await page.setViewportSize({width:1440,height:940});
    await chooseOther();
    await panel.getByRole('heading',{name:'Frost Orchard',exact:true}).waitFor();
    await button('Open another project').click();
    await page.getByRole('dialog',{name:'Open another project'}).getByRole('button',{name:/Sky Orchard/}).click();
    await panel.getByRole('heading',{name:'Sky Orchard',exact:true}).waitFor();
    assert(!requests.includes('kits'),'Switching projects must not load kit settings');
    await button('Close game preview').click();
    await home.waitFor();
    await button('All projects').click();
    await page.locator('.project-list[open]').waitFor();
    await button('Close project list').click();
    failLibrary=true;
    await login();
    await home.getByText(/Couldn’t load My Creations/).waitFor();
    await resume.waitFor();
    failLibrary=false;
    await home.getByRole('button',{name:'Retry',exact:true}).click();
    await home.getByText('Copper lantern',{exact:true}).waitFor();
    await context.setOffline(true);
    await home.getByText(/Cloud information may be out of date/).waitFor();
    await home.locator('.draft').waitFor();
    assert.doesNotMatch(await home.innerText(),/Copper lantern/);
    await context.setOffline(false);
    await home.getByText('Copper lantern',{exact:true}).waitFor();
    member.memberId=randomUUID();member.hasModel=false;projects=[];models=[];
    await login();
    await button('Skip tour').click();
    await shot('empty');
    assert.doesNotMatch(await home.innerText(),/Sky Orchard|Copper lantern|Resume edited draft/);
    await home.getByText('Start a game',{exact:true}).click();
    await panel.waitFor();
    assert.deepEqual(errors,[]);
    console.log(engine,'Home passed',requests);
  }catch(e){
    if(page){console.error((await page.locator('body').innerText()).slice(0,760));console.error(requests,errors);}
    throw e;
  }finally{await browser.close();}
}
check().catch(e=>{console.error(e);process.exitCode=1;});
