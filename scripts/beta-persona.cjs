'use strict';
// A private screen and input device for a single blind mission. No developer
// commands, URLs, AI provider, clipboard, uploads, live sign-in or Stripe.
const fs=require('node:fs'),net=require('node:net'),path=require('node:path');
const assert=require('node:assert/strict');
const {createHash,randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {execFileSync}=require('node:child_process');
const [name,op,...args]=process.argv.slice(2);
process.umask(0o077);
process.chdir(path.resolve(__dirname,'..'));
assert(/^[a-z][a-z0-9-]{1,18}$/.test(name||''),'Use a short anonymous actor tag.');
const folder=path.resolve('.local/personas',name);
const socket=path.join(folder,'input.sock');
const image='amazon/dynamodb-local@sha256:6ada631ec7aa5fc83446855eb17233e3dad184fec47477e8140c6c569cfe0c86';
const docker=(...a)=>execFileSync('docker',a,{encoding:'utf8'}).trim();
const digest=x=>createHash('sha256').update(x).digest('hex');

// Seed a return with the same service and in-memory provider as P03–P04.
// The worker gets only the screen. No network client or Stripe profile.
async function billingReturn(state,log){
  const sim=require('../preview/beta-plans-fixture.cjs').fixture();
  sim.enabled=true;
  const choice={op:'billing',action:'choose',plan:'Creator',cycle:'annual'};
  assert.equal((await sim.billing(choice)).status,200);
  const original=sim.sessions[0];
  if(state==='settling')original.status='complete';
  return {
    actors:[{id:sim.account().memberId}],
    start:state==='settling'?original.form.success_url:original.form.cancel_url,
    ready(){
      // Settle offscreen only after Studio has shown the initial pending state.
      if(state==='settling')sim.subscribe('Creator',{cycle:'annual'});
    },
    provider(url){
      if(url!==sim.sessions.at(-1)?.url)return false;
      log({mockHandoff:true,sameSession:original===sim.sessions.at(-1)});
      return true;
    },
    async request(actor,r){
      if(r.op==='account'||r.op==='join')return {status:200,json:sim.account()};
      if(r.op==='workspace')return {status:200,json:{workspace:true,projects:[]}};
      if(r.op==='billing'){
        const result=await sim.billing(r);
        log({action:r.action,plan:r.plan,cycle:r.cycle,sessions:sim.sessions.length,active:sim.plan});
        return result;
      }
      return {status:503,json:{error:'Unavailable in this rehearsal.'}};
    },
    async cleanup(){log({sessions:sim.sessions.length,finalPlan:sim.plan,usage:sim.account().usage});}
  };
}

async function start(engine='chromium',size='1280x800',state='welcome'){
  assert(['chromium','firefox','webkit'].includes(engine));
  const billing=['canceled','settling'].includes(state);
  assert(billing||['welcome','empty','return','full','login','denied'].includes(state));
  const [width,height]=size.split('x').map(Number);
  assert(width>=320&&width<=1920&&height>=500&&height<=1400);
  fs.mkdirSync(path.dirname(folder),{recursive:true});
  fs.mkdirSync(folder);
  const html=fs.readFileSync(process.env.PD_BETA_HTML||'dist/pilot/index.html','utf8');
  const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const origin=pilot.origin,studio=origin+'/studio';
  assert.equal(origin,'https://propdragon.app');
  const log=data=>fs.appendFileSync(path.join(folder,'events.jsonl'),JSON.stringify({at:new Date().toISOString(),...data})+'\n');
  const container=!billing&&docker('run','--rm','-d','-p','127.0.0.1::8000',image,'-jar','DynamoDBLocal.jar','-inMemory','-sharedDb');
  let browser,env,server,timer,stopped=false;
  async function close(){
    if(stopped)return;
    stopped=true;
    clearTimeout(timer);
    server?.close();
    try{await browser?.close();}
    finally{try{await env?.cleanup();}finally{if(container)docker('stop','-t','1',container);}}
    log({stopped:true});
  }
  const reset=()=>{clearTimeout(timer);timer=setTimeout(close,15*60*1000);};
  process.once('SIGTERM',close);process.once('SIGINT',close);
  try{
    if(billing)env=await billingReturn(state,log);
    else{
      const port=docker('port',container,'8000/tcp').match(/^127\.0\.0\.1:(\d+)$/)[1];
      process.env.PD_DYNAMO_PORT=port;
      for(let i=0;i<40;i++){
        try{await (await fetch('http://127.0.0.1:'+port,{redirect:'error',signal:AbortSignal.timeout(1200)})).text();break;}
        catch(e){if(i===39)throw e;await delay(500);}
      }
      env=await require('../preview/beta-sandbox.cjs').sandbox(origin,false);
    }
    const actor=env.actors[state==='denied'?2:0];
    browser=await require('playwright')[engine].launch(engine==='chromium'?{
      executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader','--host-resolver-rules=MAP * ~NOTFOUND']}:{});
    const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',permissions:[],acceptDownloads:true});
    log({engine,version:browser.version(),width,height,state,artifact:digest(html)});
    const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type',
      'access-control-allow-methods':'POST,OPTIONS'};
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    let frame=0,downloads=0,busy=false,connected=true;
    const pending=new Set();
    page.on('pageerror',e=>log({error:e.name}));
    page.on('download',d=>{
      const seq=++downloads;
      const job=(async()=>{
        const file='download-'+seq+'.bin';
        await d.saveAs(path.join(folder,file));
        const bytes=fs.readFileSync(path.join(folder,file));
        log({file,bytes:bytes.length,sha256:digest(bytes)});
      })().catch(()=>log({downloadFailed:seq}));
      pending.add(job);job.finally(()=>pending.delete(job));
    });
    await context.routeWebSocket('**/*',ws=>ws.close());
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      const send=(json,status=200)=>route.fulfill({headers,json,status});
      const redirect=dest=>route.fulfill({contentType:'text/html',body:'<meta http-equiv="refresh" content="0;url='+dest+'">'});
      if(url.protocol==='blob:'&&url.origin===origin)return route.continue();
      if(req.method()==='OPTIONS')return send({});
      if(!connected)return route.abort();
      if(billing&&env.provider(req.url()))return route.fulfill({contentType:'text/html',body:'<h1>End of simulated handoff</h1><p>No payment or data was sent.</p>'});
      if(url.origin===origin&&url.pathname==='/studio')return route.fulfill({contentType:'text/html',body:html});
      if(url.origin===pilot.domain){
        if(url.pathname==='/logout')return redirect(studio);
        if(url.pathname==='/oauth2/authorize')return redirect(studio+'?code=fixture&amp;state='+encodeURIComponent(url.searchParams.get('state')));
        if(url.pathname==='/oauth2/token')return send({id_token:actor.id,expires_in:3600});
      }
      if(req.url()===pilot.starter+'/starter'&&req.headers().authorization==='Bearer '+actor.id){
        const r=req.postDataJSON();
        if(!['account','workspace','library','gallery','history','community','projectSync','artwork','kits','saveProject','saveCreator','billing','join','creation','reference'].includes(r.op)){
          log({stub:r.op});return send({error:'Unavailable in this offline rehearsal.'},503);
        }
        try{const result=await env.request(actor,r);log({operation:r.op,status:result.status});return send(result.json,result.status);}
        catch{log({fixtureFailure:r.op});return send({},503);}
      }
      log({blocked:req.resourceType()});return route.abort();
    });
    await page.goto(billing?env.start:studio);
    const button=s=>page.getByRole('button',{name:s,exact:true});
    if(state==='return'||state==='full'){
      const join=await env.request(actor,{op:'join'});assert.equal(join.status,200);
      const data={name:'Mango Ridge',description:'A tiny adventure',genre:'Platform',platform:'Desktop',directions:'',
        foundation:{v:1,mode:'platform',theme:'snow',seed:3015,fits:0,speed:5,count:5,seconds:60}};
      const res=await env.request(actor,{op:'saveProject',key:'pd-'+randomUUID(),rev:'',data});
      assert.equal(res.status,200);
      if(state==='full'){
        const next=await env.request(actor,{op:'saveProject',key:'pd-'+randomUUID(),rev:'',data:{...data,name:'Mango Grove'}});
        assert.equal(next.status,200);
        assert.equal(next.json.projects.length,next.json.limit);
      }
    }
    if(state!=='login'&&state!=='denied'){
      await button('Continue with email').click();
      if(billing){
        await page.locator('pd-membership [role=status]').filter({hasText:state==='settling'?/Do not pay again/:/resume the same checkout/}).waitFor();
        env.ready();
      }else if(state==='return'||state==='full')await button('Open project').waitFor();
      else if(state==='welcome')await button('Take the tour').waitFor();
      else await button('Skip tour').click();
    }
    async function action([verb,...values]){
      const [x,y,n]=values.map(Number);
      const point=()=>assert(x>=0&&x<width&&y>=0&&y<height);
      switch(verb){
        case 'view':break;
        case 'click':point();await page.mouse.click(x,y);break;
        case 'move':point();await page.mouse.move(x,y);break;
        case 'scroll':point();assert(Math.abs(n)<=1500);await page.mouse.move(x,y);await page.mouse.wheel(0,n);break;
        case 'type':assert(values.join(' ').length<=200);await page.keyboard.insertText(values.join(' '));break;
        case 'key':assert(/^(Shift\+Tab|Tab|Enter|Escape|Space|Arrow(Up|Down|Right|Left)|Backspace|Home|End|PageDown|PageUp|[a-z])$/.test(values[0]));
          await page.keyboard.press(values[0]);break;
        case 'reload':await page.reload();break;
        case 'offline':case 'online':connected=verb==='online';await context.setOffline(!connected);break;
        default:throw Error('Unsupported input');
      }
      await delay(400);
      const file=path.join(folder,String(++frame).padStart(3,'0')+'.png');
      await page.screenshot({path:file,timeout:5000});
      log({verb,frame,downloads,...(verb==='key'?{key:values[0]}:{})});
      return {file,downloads};
    }
    server=net.createServer({allowHalfOpen:true},s=>{
      let input='';
      s.on('error',()=>{});
      s.on('data',chunk=>{input+=chunk;if(input.length>1000)s.destroy();});
      s.on('end',async()=>{
        if(busy)return s.end('Busy');
        busy=true;reset();
        try{
          const cmd=JSON.parse(input);
          if(cmd[0]==='stop'){
            await Promise.all([...pending]);
            const a=await env.request(actor,{op:'workspace'});
            log({finalProjects:a.json?.projects?.map(p=>({name:p.name,recipe:p.foundation})),downloads});
            await close();s.end('Stopped');
          }else s.end(JSON.stringify(await action(cmd)));
        }catch{ s.end('Input failed. Check the screen.'); }finally{busy=false;}
      });
    });
    await new Promise((resolve,reject)=>server.once('error',reject).listen(socket,resolve));
    reset();console.log('Prepared',name,engine,size,state);
  }catch(e){await close();throw e;}
}
if(op==='start')start(...args).catch(e=>{console.error(e.name,e.code||'',e.stack?.split('\n').find(l=>l.includes('beta-persona.cjs:')));process.exitCode=1;});
else{
  const s=net.connect(socket,()=>s.end(JSON.stringify([op,...args])));
  s.on('data',data=>console.log(data.toString()));
  s.on('error',e=>{console.error('No prepared window:',e.code);process.exitCode=1;});
}
