// Self-hosted Studio with a private loopback ledger and no member bridge.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {join}=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  try{
    const page=await browser.newPage({viewport:{width:1230,height:800}});
    page.setDefaultTimeout(5000);
    const base='http://127.0.0.1:19150',external=[],errors=[];
    let reads=0;
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      const {origin,pathname}=new URL(r.request().url());
      if(origin!==base){external.push(origin);return r.abort();}
      if(!pathname.startsWith('/api/'))return r.fulfill({path:join('dist/web/browser',pathname==='/'?'index.html':pathname)});
      if(pathname==='/api/metrics'){
        if(++reads>1)return r.fulfill({status:503,json:{}});
        return r.fulfill({json:{month:'2026-12',asOf:'2026-12-21T00:00:00Z',summary:{cost:.023125,held:.04125,calls:4,renders:1},
          providers:[{provider:'OpenAI',calls:3,cost:.023125,held:.04125,input:4234,output:88},
            {provider:'Codex',calls:1,held:0,cost:0,input:0,output:0}]}});
      }
      return r.fulfill({json:pathname.endsWith('/report')?{assets:[]}:[]});
    });
    await page.goto(base);
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Usage').click();
    const dialog=page.getByRole('dialog',{name:'Usage'});
    await dialog.getByText('$0.023125',{exact:true}).waitFor();
    assert.match(await dialog.innerText(),/\$0\.04125/);
    assert.match(await dialog.getByRole('row').filter({hasText:'Codex'}).innerText(),/—/);
    assert.equal(await dialog.getByText('Cloud metrics').count(),0);
    await dialog.getByRole('button',{name:'Refresh'}).click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await dialog.locator('table').count(),0);
    assert.equal(reads,2);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    reads=0;
    await page.addInitScript(()=>{
      const member={id:'fixture',status:'active',role:'global-admin',email:'owner@example.test',plan:'Studio'};
      const usage={plan:'Studio',owner:true,monthlyReset:'2027-01-01',weeklyReset:'2026-12-28',agent:{issued:400,remaining:350},
        render:{issued:50,remaining:44},bonus:{issued:20,remaining:10},applied:10,equivalent:{agent:0,render:0,breakdown:{}}};
      window.dragon={progress:()=>()=>{},settings:()=>()=>{},member:async()=>({value:member}),
        status:async()=>({value:{native:true,reports:{},version:'test'}}),usage:async()=>({value:usage})};
    });
    await page.reload();
    await button('Account menu').click();
    await page.getByRole('link',{name:/Beta invites/}).waitFor();
    assert.equal(await page.getByRole('link',{name:/Cloud metrics/}).getAttribute('href'),'https://propdragon.aethercode.com/studio#cloud-metrics');
    await page.keyboard.press('Escape');
    await page.locator('.rail .usage-link').click();
    await page.getByText('50 used of 400 monthly').waitFor();
    await button('AI metrics').click();
    await page.getByRole('dialog',{name:'AI metrics'}).getByText('$0.023125',{exact:true}).waitFor();
    assert.equal(reads,1);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
    console.log('PASS · connected Desktop fixture, owner web shortcuts and local AI metrics under Usage');
    console.log('PASS · self-hosted costs, held charges, unmetered provider, failure cleanup and no outbound calls');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
