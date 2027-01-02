// Offline Google callback and starter responses. Block every other request.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const {glb,fitted}=require('../infra/starter/model.cjs');
const assert=require('node:assert/strict');
async function run(){
  const html=readFileSync('dist/pilot/index.html','utf8');
  const {pilot:p}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  let projects=[],denied=true,accountOffline=false;
  const wildlife=require('../shared/wildlife.json'),bird=wildlife.find(a=>a.id==='grove-azure-kingfisher');
  const original=process.env.PD_WILDLIFE_FIXTURE?readFileSync(process.env.PD_WILDLIFE_FIXTURE):null;
  const downloads={month:new Date().toISOString().slice(0,7),remaining:5,limit:5,received:[]};
  const items=[],dir=process.env.PROOF;
  const art=dir?readFileSync(dir+'/concept.jpg').toString('base64'):JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]).thumb.split(',').pop();
  const spec=dir?JSON.parse(readFileSync(dir+'/sculpture.json')):{title:'Fin',surfaces:[{name:'Fin',axis:'y',profile:3,color:'55aeef',metal:.1,rough:.4,sections:[[0,0,0,.15,.22,0],[0,.4,0,.3,.3,10],[.3,.72,0,.01,.01,0]]}]};
  const studio=p.origin+'/studio',errors=[],ops=[];
  const lantern=fitted('lantern','{"body":"CA773A","trim":"005354","accent":"FCE598","height":1.1}');
  const bytes=glb(lantern),revision={version:1,parts:lantern.parts};
  let quickKey='';
  const fixture=process.env.MESHY_FIXTURE?readFileSync(process.env.MESHY_FIXTURE):null;
  let connected=false,builds=0,attempts=0;
  const maxSteps=[],steps=[],meshyActions=[];
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1400,height:920}});
  page.setDefaultTimeout(8500);
  page.on('pageerror',e=>errors.push(e.message));
  const member={memberId:'sample',communityMode:process.env.PD_FULL_CATALOG?'full':process.env.PD_CATALOG_ONLY?'catalog':'starters',folders:false,plan:'Community',hasModel:false,optedIn:false,
    usage:{agent:{issued:60,remaining:60},bonus:{issued:0,remaining:0},render:{issued:50,remaining:50},monthlyReset:'2027-01-01'}};
  const button=name=>page.getByRole('button',{name,exact:true});
  const headers={'access-control-allow-origin':p.origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
  try{
    await page.route('**/*',async route=>{
      const r=route.request(),url=new URL(r.url());
      const send=json=>route.fulfill({headers,json});
      if(url.origin===p.origin&&url.pathname==='/studio')return route.fulfill({contentType:'text/html',body:html});
      if(r.method()==='OPTIONS')return send({});
      if(fixture&&url.origin===p.origin&&url.pathname==='/meshy.html')
        return route.fulfill({contentType:'text/html',body:readFileSync('dist/pilot/meshy.html')});
      if(fixture&&url.href===p.starter+'/meshy-return'){
        assert.deepEqual(r.postDataJSON(),{state:'sample',code:'example',iss:null});
        return send({received:true});
      }
      if(url.href.startsWith(p.domain+'/oauth2/authorize?')){
        assert.equal(url.searchParams.get('redirect_uri'),studio);
        assert.equal(url.searchParams.get('code_challenge_method'),'S256');
        return route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+studio+'?code=sample&amp;state='+url.searchParams.get('state')+'">'});
      }
      if(url.href===p.domain+'/oauth2/token'){
        assert.equal(new URLSearchParams(r.postData()).get('redirect_uri'),studio);
        return send({id_token:'sample',expires_in:3000});
      }
      if(url.href===p.starter+'/starter'){
        assert.equal(r.headers().authorization,'Bearer sample');
        const data=r.postDataJSON();
        if(denied){
          assert.equal(data.op,'join');
          return route.fulfill({headers,status:403,json:{error:'invitation_required'}});
        }
        if(data.op==='community'&&data.action==='browse')return send({workspace:true,items:[],profiles:[],me:'',downloads});
        if(data.op==='community'&&process.env.PD_FIELD_ROOT&&['resource','wildlife'].includes(data.action)){
          const row=require('../shared/field.json').find(r=>r.id===data.id||r.parts.some(p=>p.version===data.version));
          if(row){
            const game=row.game==='Broadcast Zed'?'broadcast-zed':'koala-game';
            const bytes=readFileSync(require('node:path').join(process.env.PD_FIELD_ROOT,game,row.file));
            const offset=row.parts.findIndex(x=>x.version===data.version)*3800000;
            return send({workspace:true,id:row.id,version:data.version,terms:data.consent,bytes:
              (offset<0?bytes:bytes.subarray(offset,offset+3800000)).toString('base64')});
          }
        }
        if(data.op==='community'&&data.action==='wildlife'){
          assert.deepEqual(data,{op:'community',action:'wildlife',id:bird.id,version:bird.version,consent:'community-beta-1'});
          if(!original)return send({workspace:true,id:bird.id,version:bird.version,terms:data.consent,bytes:'AAAA'});
          downloads.received=[bird.id+'#'+bird.version];downloads.remaining=4;
          return send({workspace:true,id:bird.id,version:bird.version,terms:data.consent,at:Date.now(),bytes:original.toString('base64')});
        }
        ops.push(data.op);
        if(data.op==='account'){
          if(accountOffline)return route.fulfill({headers,status:503,json:{error:'unavailable'}});
          return send({...member,email:'visitor@example.test'});
        }
        if(data.op==='billing'){
          assert.deepEqual(data,{op:'billing',action:'status'});
          return send({workspace:true,enabled:false});
        }
        if(data.op==='meshy')meshyActions.push(data.action);
        if(['model','chat'].includes(data.op))assert.equal(data.provider,'propdragon-v1');
        if(data.op==='chat')assert.equal(data.kind,ops.filter(o=>o==='chat').length===1?'custom':'deep');
        if(data.op==='workspace')return send({workspace:true,projects});
        if(data.op==='saveProject'){
          if(data.data.foundation)assert.equal(data.data.foundation.fits,1);else assert.equal(data.data.name,"Radio station");
          projects=[{...data.data,key:data.key,rev:'v1'}];return send({workspace:true,projects});
        }
        if(data.op==='tune'){
          assert.deepEqual(Object.keys(data).sort(),['id','op','recipe','request']);
          member.usage.agent.remaining-=2;
          return send({workspace:true,usage:member.usage,recipe:{...data.recipe,fits:1,theme:'desert'}});
        }
        if(data.op==='meshy'&&fixture){
          const reply=value=>send({workspace:true,...value});
          const task='fixture',state='a'.repeat(43);
          if(data.action==='state')return reply({connected});
          if(data.action==='begin')return reply({state,url:'https://www.meshy.ai/oauth/authorize?state='+state});
          if(data.action==='finish'){connected=true;return reply({connected});}
          if(data.action==='disconnect'){connected=false;return reply({connected,revoked:true});}
          assert.ok(connected&&items.some(i=>i.approved&&i.id===data.id));
          if(data.action==='quote')return reply({credits:20,connection:state,balance:80,downloads:'Unlimited',tier:'Pro',email:'artist@example.test'});
          if(data.action==='build'){
            assert.equal(data.credits,20);assert.equal(data.connection,state);builds++;
            return reply({job:{task,status:'PENDING'}});
          }
          if(data.action==='status')return reply({job:{task,status:'SUCCEEDED',progress:100}});
          if(data.action==='download')return reply({ready:true});
          if(data.action==='chunk'){
            const size=2*1024*1024;
            return reply({size:fixture.length,bytes:fixture.subarray(data.part*size,(data.part+1)*size).toString('base64')});
          }
          throw Error('Unexpected plugin request');
        }
        if(data.op==='gallery')return send({workspace:true,items});
        if(data.op==='generateArt'){
          assert.equal(data.key,projects[0].key);
          steps.push(data.type);
          if(data.maximum)maxSteps.push(data.type);
          if(data.type==='mesh')assert.ok(items.find(i=>i.id===data.sources[0])?.approved);
          if(data.type==='review')assert.ok(data.render.startsWith('data:image/jpeg;base64,'));
          const item={id:data.id,prompt:data.prompt||items[0].prompt,sources:data.sources,type:data.type,status:'ready',created:Date.now()};
          if(['refine','judge'].includes(data.type)){
            assert.ok(data.render.startsWith('data:image/jpeg;base64,/9j/')&&data.render.length<190000);
            const source=items.find(x=>x.id===data.sources[0]);
            assert.equal(source.type,'mesh');
            if(data.type==='refine'){
              if(source.parent)assert.equal(data.feedback,items[0].id);
              assert.equal(data.weathered,items.filter(x=>x.type==='mesh'&&!x.parent).length===1);
              Object.assign(item,{type:'mesh',parent:source.id,weathered:data.weathered,sources:source.sources});
            }else {
              assert.ok(data.reverse.startsWith('data:image/jpeg;base64,/9j/')&&data.reverse.length<190000);
              Object.assign(item,{type:'review',paired:true,winner:'revision'});
            }
          }
          items.unshift(item);return send({workspace:true,item:{...item,maximum:data.maximum,status:'queued'}});
        }
        if(data.op==='approveArt'){
          const item=items.find(i=>i.id===data.id);item.approved=true;
          return send({workspace:true,item});
        }
        if(data.op==='artwork'){
          const item=items.find(i=>i.id===data.id);
          const pass=items.find(i=>i.id===item.parent)?.parent?2:1;
          if(item.parent&&dir&&require('node:fs').existsSync(dir+'/pass'+pass+'.json'))return send({workspace:true,item,result:JSON.parse(readFileSync(dir+'/pass'+pass+'.json'))});
          if(item.paired)return send({workspace:true,item,result:{winner:'revision',reason:'The new silhouette is closer.'}});
          return send({workspace:true,item,...(item.type==='image'?{image:art}:{result:item.type==='mesh'?spec:'Shape reviewed'})});
        }
        if(data.op==='deleteProject'){
          assert.equal(data.key,projects[0].key);projects=[];items.length=0;
          return send({workspace:true,projects});
        }
        if(data.op==='updates')member.optedIn=data.enabled;
        if(data.op==='chat')return send({...member,answer:'Drag the GLB into the Godot project.'});
        if(data.op==='model'){
          if(!attempts++)return route.fulfill({headers,status:422,json:{error:'Copper could not finish this request. No credits spent.',noCharge:true}});
          member.usage.agent.remaining=56;member.usage.render.remaining=45;
          member.hasModel=true;quickKey=Date.now()+'#'+data.id;
          return send({...member,spent:{agent:4,render:5},key:quickKey,revision,name:'Copper lantern.glb',bytes:bytes.toString('base64')});
        }
        if(data.op==='library')return send({workspace:true,items:[{key:quickKey,title:'Copper lantern',kind:'lantern'}]});
        if(data.op==='history')return send({workspace:true,rows:[revision]});
        if(data.op==='creation'){
          assert.equal(data.key,quickKey);
          return send({workspace:true,key:quickKey,revision,name:'Copper lantern.glb',bytes:bytes.toString('base64')});
        }
        return send(member);
      }
      errors.push(url.pathname);return route.abort();
    });
    if(fixture){
      await page.goto(p.origin+'/meshy.html?state=sample&code=example&unused=x');
      await page.getByText(/Return to the Meshy panel/).waitFor();
      assert.equal(page.url(),p.origin+'/meshy.html');
    }
    for(const entry of [studio,studio+'?updates=1']){
      await page.goto(entry);
      await button('Continue with Google').click();
      await page.getByText(/This beta is invite-only/).waitFor();
      assert.equal(await page.locator('gam-metrics').count(),0);
    }
    denied=false;
    await page.goto(studio+'#beta-invites');
    assert.equal(ops.length,0);
    await button('Continue with Google').click();
    if(process.env.PD_TOUR_CHECK){
      const tour=page.locator('pd-tour dialog[open]');
      await button('Take the tour').waitFor();
      await page.setViewportSize({width:568,height:320});
      assert.ok(await page.getByRole('button',{name:/^Browse \d+ starter games/}).evaluate(el=>{
        const box=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(box.x+box.width/2,box.bottom-2));
      }),'Browse games visible on first visit in compact landscape');
      await page.setViewportSize({width:1400,height:920});
      assert.ok(await button('Take the tour').evaluate(el=>el===document.activeElement));
      await page.keyboard.press('Enter');
      await tour.getByText('Start with a playable game').waitFor();
      await page.keyboard.press('Enter');
      await tour.getByText('Play a starter game').waitFor();
      await tour.getByText(/Open Community, then Games/).waitFor();
      await page.keyboard.press('Enter');
      await tour.getByText('Make a prop together').waitFor();
      await page.keyboard.press('Tab');
      assert(await button('Skip tour').evaluate(el=>el===document.activeElement));
      await page.keyboard.press('Shift+Tab');
      assert(await button('Next →').evaluate(el=>el===document.activeElement));
      await button('Back').click();
      await button('Skip tour').click();
      await page.locator("pd-studio-home [role=status]").filter({hasText:/Replay the tour anytime/}).waitFor();
      await button("Open model tools").click();
      const reminder=page.locator('.tour-return');
      await reminder.getByText(/Account → App settings → General/).waitFor();
      await page.locator('main h1').filter({hasText:'Beacon · Sample'}).waitFor();
      await page.locator('main .single-clip').filter({hasText:'Wave'}).waitFor();
      assert.equal(await page.locator('select[aria-label="Animation"]').count(),0);
      await button('Replay from start').press('Enter');
      await tour.getByText('1 / 8').waitFor();
      await reminder.waitFor({state:'detached'});
      await button('Skip tour').click();
      await button('Dismiss tour reminder').press('Enter');
      await page.waitForSelector('.skip-usage:focus');
      await reminder.waitFor({state:'detached'});
      const preferences=page.getByRole('button',{name:/^Email preferences/});
      const consent=page.getByLabel(/Email me Prop Dragon/);
      for(const enabled of [false,true]){
        member.optedIn=enabled;
        await button('Account menu').click();
        await preferences.getByText(enabled?'On':'Off',{exact:true}).waitFor();
        await preferences.getByText('visitor@example.test').waitFor();
        await preferences.press('Enter');
        await consent.waitFor();
        assert.equal(await consent.isChecked(),enabled);
        await page.getByText('Promotional emails are '+(enabled?'on':'off')+'.').waitFor();
        await button('Close Copper Cloud').click();
      }
      accountOffline=true;
      await button('Account menu').click();
      await preferences.getByText('Unavailable').waitFor();
      await preferences.click();
      await page.getByText(/couldn’t check your email preferences/).waitFor();
      assert.equal(await consent.count(),0);
      accountOffline=false;member.optedIn=false;
      await button('Try again').click();
      await consent.waitFor();
      assert.equal(await consent.isChecked(),false);
      await button('Close Copper Cloud').click();
      assert(!ops.includes('updates'),'Reading the status must never change consent');
      await button('Account menu').click();
      await page.getByRole('button',{name:/^App settings/}).click();
      await button('Replay tour').click();
      await tour.waitFor();
      await page.keyboard.press('Escape');
      await tour.waitFor({state:'hidden'});
      await page.waitForSelector('.skip-usage:focus');
      const labels=['New project','Community','Copper Cloud','Concept art','Models','My Creations','Usage','Account menu'];
      for(const [width,height] of [[320,650],[390,844],[844,390],[1400,920]]){
        await page.setViewportSize({width,height});
        await button('Account menu').click();
        await page.getByRole('button',{name:/^App settings/}).click();
        await button('Replay tour').click();
        await tour.waitFor();
        for(const [i,label] of labels.entries()){
          await tour.getByText((i+1)+' / '+labels.length).waitFor();
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
          const card=await tour.locator('section').boundingBox();
          const ring=await tour.locator('.ring').boundingBox();
          const target=await page.locator('.workspace button[aria-label="'+label+'"]').boundingBox();
          assert.ok(card.x>=0&&card.y>=0&&card.x+card.width<=width&&card.y+card.height<=height,label+' at '+width);
          assert.ok(Math.abs(ring.x-target.x+4)<1&&Math.abs(ring.y-target.y+4)<1,label);
          if(i===1)await page.screenshot({path:process.env.PD_TOUR_CHECK+(width===1400?'/tour.png':'/tour-'+width+'.png')});
          if(i===labels.length-1)await button('Finish').press('Enter');
          else await button('Next →').click();
        }
        await tour.waitFor({state:'hidden'});
        await page.waitForSelector('.workspace button[aria-label="New project"]:focus');
        await reminder.waitFor({state:'detached'});
      }
      await page.reload();
      await button('Continue with Google').click();
      await button('New project').click();
      // The permanent Home tour action remains visible until Angular opens the modal.
      await page.getByRole('dialog',{name:'New project',exact:true}).waitFor();
      assert.equal(await button('Take the tour').count(),0);
      assert.ok(await page.getByRole('textbox',{name:'Project name'}).evaluate(el=>el===document.activeElement));
      const starters=page.getByRole('button',{name:/^Browse \d+ starter games/});
      const startGame=page.getByRole('button',{name:/^Start a game/});
      const starterCount=Number((await starters.innerText()).match(/\d+/)[0]);
      const modeCount=Number((await startGame.innerText()).match(/(\d+) game types/)[1]);
      await startGame.press('Enter');
      const preview=page.locator('pd-foundation dialog[open]');
      await preview.waitFor();
      const gameType=preview.getByLabel('Game type');
      await gameType.waitFor();
      assert.equal(await gameType.locator('option').count(),modeCount);
      await page.keyboard.press('Escape');
      await preview.waitFor({state:'hidden'});
      await page.keyboard.press('Tab');
      assert.ok(await button('Skip to Community games').evaluate(el=>el===document.activeElement));
      await page.keyboard.press('Enter');
      const games=page.locator('pd-community .game-title h2:focus');
      await games.waitFor();
      assert.equal(await page.locator('pd-community .shelf button').count(),starterCount);
      await button('Model catalog').click();
      await button('New project').click();
      await starters.click();
      await games.waitFor();
      assert.equal(await page.locator('pd-community .shelf button').count(),starterCount);
      await button('New project').click();
      await button('Explore Studio').click();
      assert.deepEqual(errors,[]);
      console.log('Copper tour, skip, keyboard, replay, bounds, completion and return visit passed.');
      return;
    }
    await button('Make a prop with Copper').click();
    await page.getByText('Make your first prop').waitFor();
    assert.equal(page.url(),studio);
    assert.equal(await page.locator('gam-metrics,pd-invitations').count(),0);
    assert.equal(await page.locator('#profile-menu').getByText(/AI metrics|Beta invites/).count(),0);
    assert.equal(await page.locator('#profile-menu').getByText('Cloud metrics').count(),0);
    await button('Email updates').click();
    const consent=page.getByLabel(/Email me Prop Dragon/);
    assert.equal(await consent.isChecked(),false);
    await consent.click();
    await page.getByText(/Weekly readers need to confirm by email/).waitFor();
    assert.equal(await consent.isChecked(),true);
    await button('Make a prop').click();
    const free=page.waitForEvent('download');
    await page.getByText(/Included starter · download the GLB here/).waitFor();
    await button('Download Camp lantern · 0 credits').click();
    const starter=await free;
    assert.equal(starter.suggestedFilename(),'pd-v1-prop-lantern.glb');
    await page.locator('pd-reuse-match [role="status"]').filter({hasText:'Download started · '+starter.suggestedFilename()}).waitFor();
    assert.equal(readFileSync(await starter.path()).toString('ascii',0,4),'glTF');
    assert.ok(!ops.includes('model'));
    assert(await button('Create model · 4 Agent + 5 Render').isDisabled());
    await button('Explore Studio').click();
    await button('New project').click();
    await page.getByRole('textbox',{name:'Project name',exact:true}).fill('Radio station');
    await button('Create project').click();
    await button('Copper Cloud').click();
    const prompt=page.getByLabel('Describe your prop'),brief=await prompt.inputValue();
    await button('Create model · 4 Agent + 5 Render').click();
    const retry=button('Try again · 4 Agent + 5 Render');
    await retry.waitFor();
    assert.equal(await prompt.inputValue(),brief);
    const failure=page.locator('pd-starter [role="alert"]');
    assert.match(await failure.innerText(),/No credits spent/);
    assert.match(await failure.innerText(),/Retry as written/);
    await page.waitForFunction(()=>{
      const box=document.querySelector('pd-starter dialog').getBoundingClientRect();
      const step=document.querySelector('pd-starter .step-result').getBoundingClientRect();
      return step.top>=box.top&&step.bottom<=box.bottom;
    });
    await retry.click();
    const receipt=page.getByRole('region',{name:'Model receipt'});
    await receipt.waitFor();
    assert.match(await receipt.innerText(),/Saved in My Creations/);
    assert.match(await receipt.innerText(),/Used 4 Agent \+ 5 Render · 56 Agent · 45 Render left/);
    assert.equal(attempts,2);
    const [download]=await Promise.all([page.waitForEvent('download'),button('Download GLB · v1').click()]);
    assert.equal(download.suggestedFilename(),'Copper lantern-v1.glb');
    assert.deepEqual(readFileSync(await download.path()),bytes);
    member.usage.agent.remaining=56;
    member.usage.render.remaining=45;
    await button('Copper Cloud').click();
    await page.getByText('56 Agent · 45 Render remaining').waitFor();
    await page.getByText('After completion · 52 Agent · 40 Render left.').waitFor();
    // A Desktop chat can settle while this dialog is open.
    member.usage.agent.remaining=54;
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.getByText('54 Agent · 45 Render remaining').waitFor();
    await page.getByText('After completion · 50 Agent · 40 Render left.').waitFor();
    await button('Refresh balance').click();
    await button('Refresh balance').waitFor();
    assert.ok(ops.filter(op=>op==='account').length>=3);
    await page.getByRole('dialog').getByRole('button',{name:'Ask Copper',exact:true}).click();
    await page.getByLabel('Question for Copper').fill('How do I load this into Godot?');
    await button('Ask Copper · 2 Agent').click();
    await page.getByText(/Drag the GLB/).waitFor();
    await require('./copper-avatar.cjs')(page.locator('pd-starter .answer .copper-by'));
    await button('Astra · In depth').click();
    await button('Ask Astra · 4 Agent').click();
    await button('Make a prop').click();
    await button('Explore Studio').click();
    await button('My Creations').click();
    await button('Open Copper lantern').click();
    await button('Copper Cloud').click();
    await button('Email updates').click();
    await consent.click();
    await page.getByText(/You’re unsubscribed/).waitFor();
    assert.equal(await consent.isChecked(),false);
    await button('Make a prop').click();
    await button('Start with reference art').click();
    await button('Close concept art').click();
    await button('Project settings').click();
    await button('Delete project…').click();
    await page.getByLabel('Type Radio station to confirm').fill('Radio station');
    await button('Delete permanently').click();
    await button('Delete permanently').waitFor({state:'hidden'});
    await page.setViewportSize({width:390,height:844});
    await page.locator('.rail .usage-link').click();
    await page.getByText('6 used of 60 monthly').waitFor();
    await button('Refresh usage').click();
    assert.ok((await page.locator('.rail').boundingBox()).height<=112);
    assert.equal(await page.locator('.usage').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/regular.png'});
    await button('Close settings').click();
    assert.ok(!ops.includes('cloudMetrics')&&!ops.includes('betaInvite'));
    await page.setViewportSize({width:1400,height:920});
    if(fixture){
      await button('Account menu').click();
      await button(/App settings/).click();
      await page.locator('pd-settings pd-meshy .toggle').click();
      await button('Connect Meshy').waitFor();
      await button('Close settings').click();
    }
    // With no active game, the model card, untouched browser control and ZIP must agree.
    await button('Community').click();
    await button('Model catalog').click();
    const searchModels=page.getByRole('searchbox',{name:'Search Community'});
    await searchModels.fill('Rescue helicopter');
    await button('Open Rescue helicopter').click();
    const foundationSelect=page.locator('pd-exchange').getByRole('combobox',{name:'Godot foundation'});
    for(const [mode,label] of [['shooter','Countdown shooter'],['rpg','Top-down RPG']]){
      if(mode==='rpg')await foundationSelect.selectOption(mode);
      assert.equal(await foundationSelect.inputValue(),mode);
      assert.equal(await foundationSelect.locator('option:checked').innerText(),label);
      const [file]=await Promise.all([page.waitForEvent('download'),button('Download Godot project').click()]);
      assert.equal(file.suggestedFilename(),'Rescue-helicopter-'+mode+'.zip');
      const files=require('three/examples/jsm/libs/fflate.module.js').unzipSync(readFileSync(await file.path()));
      assert.equal(JSON.parse(Buffer.from(files['foundation.json'])).recipe.mode,mode);
      assert.ok(Buffer.from(files['project.godot']).includes('config/description="'+label));
    }
    await button('Discover').click();
    await searchModels.fill('Sentry');
    await button('Download Sentry').waitFor();
    await button('Open Umbra Station').click();
    await page.getByText('Assets from Umbra Station',{exact:true}).waitFor();
    await button('Models').click();
    await button('New project').click();
    await button(/Start a game/).click();
    const panel=page.locator('pd-foundation');
    await panel.locator('input[placeholder="Name your game"]').fill('Team adventure');
    await panel.locator('textarea').fill('A rover in the desert');
    await button('Copper AI · 2 Agent credits').click();
    await page.getByRole('button',{name:'Rover',exact:true,pressed:true}).waitFor();
    assert.equal(projects.length,0);
    await button('Save game').click();
    await button('Download Godot ZIP').waitFor();
    assert.equal(projects[0].foundation.theme,'desert');
    await button('Close game preview').click();
    await button('Concept art').click();
    const dialog=page.locator('pd-concepts dialog');
    await dialog.locator('textarea').fill('An alpine rescue robot with brass trim and teal armor');
    await button('Generate art · 2 Agent + 5 Render').click();
    await button('Close concept art').click();
    await button('Concept art').click();
    await button('Approve for 3D · Free').waitFor();
    await dialog.locator('textarea').fill('Keep the fins and add copper boots for a cinematic close-up');
    await button('New version · 2 Agent + 5 Render').click();
    await button('Open concept 2').waitFor();
    await button('Compare & blend').click();
    await dialog.locator('.stage img').nth(1).waitFor();
    await button('Remove').click();
    assert.equal(await dialog.locator('pd-meshy').count(),0);
    await button('Approve for 3D · Free').click();
    const singleBuild=button('Build with Copper · 4 Agent + 10 Render');
    const balance=member.usage.render.remaining;
    member.usage.render.remaining=9;
    await dialog.getByRole('button',{name:'Refresh',exact:true}).click();
    await dialog.getByText('Need 1 Render more.',{exact:true}).waitFor();
    assert(await singleBuild.isDisabled());
    member.usage.render.remaining=balance;
    await dialog.getByRole('button',{name:'Refresh balance',exact:true}).click();
    await dialog.getByText('Need 1 Render more.',{exact:true}).waitFor({state:'hidden'});
    assert(await singleBuild.isEnabled());
    const advice=dialog.getByRole('region',{name:'Copper build advice'});
    await advice.getByText(/consider a separate Meshy build/).waitFor();
    // Only the fixture opened the plugin in Settings, before opening Concepts.
    assert.deepEqual(meshyActions,fixture?['state']:[]);
    assert.equal(await dialog.locator('details.quality').evaluate(d=>d.open),false);
    if(process.env.ADVICE_SHOT){
      for(const width of [1400,390]){
        await page.setViewportSize({width,height:920});
        await advice.scrollIntoViewIfNeeded();
        assert(await dialog.locator('aside').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
        await page.screenshot({path:process.env.ADVICE_SHOT+'-'+width+'.png'});
      }
      await page.setViewportSize({width:1400,height:920});
    }
    if(fixture){
      const plugin=page.locator('pd-meshy');
      await plugin.locator('.toggle').click();
      await button('Connect Meshy').click();
      await page.getByRole('link',{name:/Continue to Meshy/}).waitFor();
      await button('Review build · 20 Meshy credits').click();
      assert.equal(builds,0);
      if(dir)await plugin.screenshot({path:dir+'/confirm.png'});
      await button('Cancel').click();
      await page.setViewportSize({width:390,height:844});
      await button('Review build · 20 Meshy credits').click();
      assert.ok(await plugin.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.setViewportSize({width:1400,height:920});
      await button('Confirm · 20 Meshy credits').click();
      await button('Import into Models').waitFor({timeout:15000});
      if(dir)await dialog.screenshot({path:dir+'/ready.png'});
      await button('Import into Models').click();
      await page.getByRole('heading',{name:/Meshy-fixture.glb/}).first().waitFor({timeout:18000});
      assert.equal(builds,1);assert.deepEqual(errors,[]);
      if(dir)await page.screenshot({path:dir+'/imported.png'});
      console.log('Meshy plugin passed with a local GLB and simulated OAuth, confirmation, task and transfer.');
      return;
    }
    await button('Build with Copper · 4 Agent + 10 Render').click();
    await button('Compare with Copper · 2 Agent').waitFor();
    await dialog.locator('pd-meshy .toggle').waitFor();
    assert.equal(ops.includes('meshy'),false);
    await page.waitForFunction(()=>document.querySelector('pd-concepts canvas')?.width===640);
    await page.waitForTimeout(650);
    if(dir)await dialog.screenshot({path:dir+'/gallery.png'});
    const [glbFile]=await Promise.all([page.waitForEvent('download'),button('Download GLB').click()]);
    const model=readFileSync(await glbFile.path());
    assert.equal(model.toString('ascii',0,4),'glTF');
    if(dir)require('node:fs').writeFileSync(dir+'/Rescue.glb',model);
    if(dir&&process.env.GEOMETRY_PROOF){
      const geo=mode=>button({original:'Original detail',optimized:'Optimize only',joined:'Optimize and join'}[mode]);
      assert.equal(await geo('joined').getAttribute('aria-pressed'),'true');
      const counts={};
      const inspect=(mode,bytes)=>{
        const scene=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
        counts[mode]=scene.meshes.reduce((n,m)=>n+m.primitives.reduce((sum,p)=>sum+scene.accessors[p.indices].count/3,0),0);
        assert.equal(scene.nodes.some(n=>n.name==='Joined body'),mode==='joined');
        assert.equal(scene.nodes.filter(n=>n.extras?.eye).length,2);
      };
      inspect('joined',model);
      for(const mode of ['original','optimized','joined']){
        await geo(mode).click();
        await page.waitForFunction(()=>document.querySelector('pd-concepts canvas')?.width===640);
        const [copy]=await Promise.all([page.waitForEvent('download'),button('Download GLB').click()]);
        const bytes=readFileSync(await copy.path());
        inspect(mode,bytes);
        if(mode==='joined')await require('../tests/compare-glb.cjs').compareMaterials(bytes,model,true);
      }
      assert(counts.joined<counts.original&&counts.optimized<counts.original);
      console.log('Gallery modes and exact re-export',counts);
      assert.deepEqual(errors,[]);return;
    }
    await button('Weathered metal · Off').click();
    const [detailed]=await Promise.all([page.waitForEvent('download'),button('Download GLB').click()]);
    const textured=readFileSync(await detailed.path());
    const gltf=JSON.parse(textured.toString('utf8',20,20+textured.readUInt32LE(12)));
    assert.ok(gltf.images.every(i=>i.bufferView!==undefined&&!i.uri));
    assert.ok(gltf.materials.some(m=>m.normalTexture&&m.pbrMetallicRoughness.metallicRoughnessTexture));
    if(dir)require('node:fs').writeFileSync(dir+'/Weathered.glb',textured);
    await button('Weathered metal · On').click();
    const [restored]=await Promise.all([page.waitForEvent('download'),button('Download GLB').click()]);
    const reopened=readFileSync(await restored.path());
    if(spec.surfaces.some(s=>s.finish==='fur'||s.marks?.length)){
      await require('../tests/compare-glb.cjs').compareMaterials(reopened,model,true);
    }else assert.ok(reopened.equals(model));
    await button('Compare with Copper · 2 Agent').click();
    await dialog.getByText('Shape reviewed').waitFor();
    await button('Weathered metal · Off').click();
    assert.equal(await page.getByLabel('Review rounds').inputValue(),'1');
    await page.getByLabel('Review rounds').selectOption('2');
    await button('Review & refine · 12 Agent + 20 Render max').click();
    await button('Mesh 3').waitFor({timeout:35000});
    await button('Mesh 3').click({timeout:18000});
    await dialog.getByText('Revision preferred',{exact:true}).waitFor();
    if(dir)await dialog.screenshot({path:dir+'/review.png'});
    await button('Mesh 1').click();
    await button('Weathered metal · Off').waitFor();
    await button('Mesh 3').click();
    await button('Weathered metal · On').waitFor();
    await button('Back to approved art').click();
    await advice.getByText('Reopen a saved mesh first').waitFor();
    await dialog.getByText('Build with visual review',{exact:true}).click();
    assert.equal(await page.getByLabel('Review rounds').inputValue(),'1');
    await dialog.locator('details.quality summary').click();
    await button('Build once with Max · 4 Agent + 10 Render').waitFor();
    assert.deepEqual(maxSteps,[]);
    await button('Build & refine · 10 Agent + 20 Render max').click();
    await button('Mesh 5').waitFor({timeout:28000});
    assert.deepEqual(maxSteps,[]);
    await dialog.getByText('Revision preferred',{exact:true}).waitFor();
    await button('Weathered metal · Off').waitFor();
    await button('Back to approved art').click();
    await dialog.locator('details.quality summary').click();
    if(process.env.EFFORT_SHOT)await dialog.locator('.quality').screenshot({path:process.env.EFFORT_SHOT});
    await button('Build once with Max · 4 Agent + 10 Render').click();
    await page.getByRole('progressbar',{name:'Waiting for Copper'}).waitFor();
    if(process.env.PROGRESS_SHOT)await dialog.locator('.note').filter({hasText:'Astra Max'}).screenshot({path:process.env.PROGRESS_SHOT});
    await button('Mesh 6').waitFor();
    assert.equal(await dialog.locator('details.quality').evaluate(d=>d.open),false);
    await button('Compare with Copper · 2 Agent').click();
    await dialog.getByText('Shape reviewed').waitFor();
    assert.deepEqual(maxSteps,['mesh']);
    await button('Inspect in Models').click();
    await page.getByRole('heading',{name:/\.glb$/}).first().waitFor();
    await button('Community').click();
    await button('Model catalog').click();
    const exchange=page.locator('pd-exchange');
    await exchange.getByText(/Foundation collection · 60 models/).waitFor();
    // Sterling is a standalone Community card outside the Foundation grid.
    assert.equal(await exchange.locator('.grid > article').count(),60);
    assert.equal(await exchange.locator('article').count(),61);
    await exchange.getByRole('button',{name:'Download Sterling GLB',exact:true}).waitFor();
    if(member.communityMode==='starters')for(const name of ['Share a model','Wildlife','Game assets','Create profile'])assert.equal(await button(name).count(),0);
    if(process.env.PD_REVIEW_FIXTURE){
      await button('Feedback queue').click();
      await page.getByRole('button',{name:/^Optimizations/}).click();
      const queue=page.locator('pd-optimization-queue');
      await queue.locator('input[type=file]').setInputFiles(process.env.PD_REVIEW_FIXTURE);
      await queue.getByRole('button',{name:'Compare A/B'}).first().click();
      await page.setViewportSize({width:1050,height:710});
      await queue.getByLabel('Optimization feedback').fill('Compare at gameplay distance');
      await queue.locator('.decision .reminder').filter({hasText:/Original.*(?:MB|KB|bytes).*Candidate.*(?:MB|KB|bytes)/}).waitFor();
      await queue.locator('.decision a').waitFor({timeout:30000});
      const decision=queue.locator('.decision');
      assert(await decision.evaluate(el=>{
        const box=el.getBoundingClientRect(),scroll=el.previousElementSibling.getBoundingClientRect();
        const last=el.querySelector('a').getBoundingClientRect();
        return scroll.bottom<=box.top+1&&box.bottom<=innerHeight&&el.contains(
          document.elementFromPoint(last.left+last.width/2,last.top+last.height/2));
      }),'Both previews and the decision row need separate space');
      await queue.getByRole('button',{name:'Prefer B'}).click({timeout:30000});
      await page.setViewportSize({width:1400,height:920});
      await queue.getByText(/Saved on this device/).waitFor();
      await queue.getByRole('button',{name:'Keep flagged'}).click();
      await page.keyboard.press('Escape');
      await queue.getByRole('button',{name:'Compare A/B'}).first().waitFor();
      await button('Community').click();
      await button('Model catalog').click();
    }
    if(member.communityMode==='catalog'){
      for(const name of ['Share a model','Create profile','Following','Saved','Creators'])assert.equal(await exchange.getByRole('button',{name,exact:true}).count(),0);
    }
    if(member.communityMode!=='starters'){
    await button('Game assets').click();
    const field=page.locator('pd-field-library');
    await field.locator('article').first().waitFor();
    assert.equal(await field.locator('article').count(),103);
    if(member.communityMode==='catalog'){
      await field.getByText(/Clearance pending/).waitFor();
      await button('Godot scenes · 18').click();
      await field.getByText('Manor hearth').waitFor();
      assert.equal(await field.locator('article').count(),18);
      await button('All assets · 103').click();
    }
    if(process.env.PD_FIELD_ROOT){
      const grab=async control=>{
        const file=page.waitForEvent('download');
        await control.click();
        return require('three/examples/jsm/libs/fflate.module.js').unzipSync(readFileSync(await (await file).path()));
      };
      await button('Sounds · 85').click();
      await button('Play Ambience fan').click();
      await button('Stop Ambience fan').waitFor();
      await page.waitForFunction(()=>document.querySelector('pd-field-library .wave .played'));
      await button('Stop Ambience fan').click();
      await button('Textures · 10').click();
      await button('Inspect Slab relief').click();
      const archive=await grab(button('Download original + credits'));
      assert.equal(archive['slab_relief.png'].length,4986556);
      assert.equal(JSON.parse(Buffer.from(archive['PROVENANCE.json'])).assets[0].original,'slab_relief.png');
      await field.getByRole('button',{name:'Game assets',exact:true}).click();
      await button('Models · 8').click();
      await button('Inspect Short-beaked echidna').click();
      await button('Get a copy').click();
      await field.getByLabel('Animation clip').selectOption({label:'walk'});
      const rig=await grab(button('Get Godot project'));
      assert.ok(rig['assets/echidna.glb']&&rig['CREDITS.txt']&&rig['project.godot']);
      await field.getByRole('button',{name:'Game assets',exact:true}).click();
      await button('Godot scenes · 18').click();
      const project=await grab(field.getByRole('button',{name:'Get Godot project'}).first());
      assert.ok(project['radio.tscn']&&project['stage.gd']&&project['radio.gd']&&project['assets/mix-cable.wav']);
      if(process.env.WILDLIFE_SHOT)await page.screenshot({path:process.env.WILDLIFE_SHOT+'-scenes.png'});
    }
    await button('Wildlife').click();
    const nature=page.locator('pd-wildlife');
    await nature.getByText(/40 models · Aethercode/i).waitFor();
    await nature.getByLabel('Search wildlife').fill('kingfisher');
    await nature.getByText(/1 model · Aethercode/i).waitFor();
    if(process.env.WILDLIFE_SHOT)await page.screenshot({path:process.env.WILDLIFE_SHOT+'-gallery.png'});
    await button('View Azure kingfisher').click();
    await nature.getByText(/Uses one of 5/).waitFor();
    await button('Get a copy').click();
    if(original){
      await nature.getByLabel('Animation clip').selectOption({label:'flight'});
      await button('Rig overlay').click();
      await button('Play clip').click();
      await button('Pause').waitFor();
      if(process.env.WILDLIFE_SHOT)await page.screenshot({path:process.env.WILDLIFE_SHOT+'-rig.png'});
      const [file]=await Promise.all([page.waitForEvent('download'),button('Download GLB + credits').click()]);
      const entries=require('three/examples/jsm/libs/fflate.module.js').unzipSync(readFileSync(await file.path()));
      assert.deepEqual(Buffer.from(entries[bird.original]),original);
      const record=JSON.parse(Buffer.from(entries['PROVENANCE.json']));
      assert.equal(record.sha256,bird.version);
      assert.equal(record.sourceHash,bird.sourceHash);
      assert.deepEqual(record.clips,bird.clips);
      await button('Wildlife collection').click();
      await button('My copies').click();
      await button('View Azure kingfisher').click();
      await button('Reopen my copy').waitFor();
    }else{
      await nature.getByText(/does not match the published version/).waitFor();
      assert.equal(await button('Download GLB + credits').count(),0);
    }
    await button('Discover').click();
    }
    await button('Explore all 12').click();
    await exchange.getByText(/Foundation collection · 12 models/).waitFor();
    assert.equal(await exchange.locator('article').count(),12);
    await button('Open Outback buggy').click();
    await button('Turn right').click();
    await button('GLB + credits').waitFor();
    const modelZip=page.waitForEvent('download');
    await button('GLB + credits').click();
    const pack=require('three/examples/jsm/libs/fflate.module.js').unzipSync(readFileSync(await (await modelZip).path()));
    assert.ok(Buffer.from(pack['model.glb']).includes('Gumleaf Grove'));
    assert.equal(JSON.parse(Buffer.from(pack['COMMUNITY.json'])).design.pack,0);
    await button('My renders').click();
    {
      const reuseOps=ops.length;
      const panel=page.locator('pd-community');
      await panel.getByLabel('Orbit saved model').waitFor();
      assert.equal(await panel.locator('option').count(),items.filter(i=>i.type!=='review').length);
      if(process.env.REUSE_SHOT)await page.screenshot({path:process.env.REUSE_SHOT});
      await button('Try as foundation pilot').click();
      const game=page.locator('pd-foundation dialog[aria-labelledby="foundation-title"]');
      await game.locator('.score').filter({hasText:'Select Play preview'}).waitFor();
      assert.equal(await game.getByText('Save changes').count(),0);
      const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
      const copy=page.waitForEvent('download');
      await button('Download Godot ZIP').click();
      const files=unzipSync(readFileSync(await (await copy).path()));
      const manifest=JSON.parse(Buffer.from(files['foundation.json']));
      assert.equal(manifest.slots[0].model,spec.title);
      assert.equal(manifest.recipe.theme,'desert');
      assert.equal(manifest.assets.find(a=>a.path==='assets/pilot.glb').source.origin,'private-render');
      assert.ok(Buffer.from(files['assets/pilot.glb']).includes(spec.title));
      await button('Close game preview').click();
      await button('Prepare private draft').click();
      await page.getByLabel('Sign your work').fill('Studio');
      await page.getByLabel('Source and rights holder').fill('Private test');
      await page.getByRole('checkbox',{name:/I have permission/}).check();
      const archive=page.waitForEvent('download');
      await button('Export local ZIP').click();
      const pack=unzipSync(readFileSync(await (await archive).path()));
      const entry=JSON.parse(Buffer.from(pack['manifest.json'])).components[0];
      assert.equal(entry.review,'required');
      assert.equal(entry.sourceHash,manifest.assets.find(a=>a.path==='assets/pilot.glb').source.sourceHash);
      assert.deepEqual(Object.keys(pack).sort(),['CREDITS.txt','manifest.json','model-1.glb']);
      assert.ok(ops.slice(reuseOps).every(op=>['workspace','artwork','gallery','account'].includes(op)));
    }
    await button('Project settings').click();
    await button('Delete project…').click();
    assert.ok(await button('Delete permanently').isDisabled());
    await page.getByLabel('Type Team adventure to confirm').fill('Team adventure');
    await button('Delete permanently').click();
    await button('Delete permanently').waitFor({state:'hidden'});
    assert.equal(projects.length,0);
    await page.goto(studio+'?updates=1');
    await button('Continue with Google').click();
    await page.getByRole('heading',{name:'Email preferences'}).waitFor();
    assert.deepEqual(steps,['image','image','mesh','review','refine','judge','refine','judge',
      'mesh','refine','judge','mesh','review']);
    assert.deepEqual(ops.filter(op=>!['workspace','account','history','artwork','approveArt','generateArt','gallery'].includes(op)),['join','updates','saveProject','model','model','chat','chat','library','creation','updates','deleteProject','billing','tune','saveProject','deleteProject','join']);
    assert.deepEqual(errors,[]);
    console.log('New member callback, opt-in/out, GLB download, chat, recovery and mailing link passed.');
  }catch(e){if(dir)await page.screenshot({path:dir+'/failure.png'});console.error(await page.locator('dialog[open]').allInnerTexts(),ops,errors,(await page.locator('body').innerText()).slice(0,450));throw e;}
  finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
