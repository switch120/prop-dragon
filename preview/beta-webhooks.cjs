'use strict';
// The release runner supplies a temporary, loopback-only DynamoDB. Forward only
// paid invoices for this run through the local Starter bundle. Never log CLI
// output, HTTP payloads, signatures, secret or identifiers.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const http=require('node:http');
const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {sandbox}=require('./beta-sandbox.cjs');
assert.deepEqual(process.argv.slice(2),['--stripe-test']);
assert(process.env.PD_DYNAMO_PORT);
let stage='setup';

async function check(){
  const env=await sandbox('https://propdragon.app',true);
  const [maker,neighbor]=env.actors;
  const path='/stripe-test/'+randomUUID(),receipts=new Map();
  let secret,listener,error;
  const server=http.createServer({requestTimeout:5000},async(req,res)=>{
    if(req.method!=='POST'||req.url!==path||!secret)return res.writeHead(404).end();
    try{
      let body='';
      req.setEncoding('utf8');
      for await(const part of req){
        body+=part;
        if(Buffer.byteLength(body)>500000)return res.writeHead(413).end();
      }
      const data=JSON.parse(body),customer=env.checkout()?.customer;
      if(data.livemode===false&&data.type==='invoice.paid'&&customer&&data.data.object.customer===customer){
        const signature=req.headers['stripe-signature'];
        const replay=()=>env.deliver(body,signature,secret);
        assert.equal(await replay(),200);
        receipts.set(data.id,replay);
      }
      res.writeHead(200).end();
    }catch{error=true;res.writeHead(400).end();}
  });
  async function waitUntil(ready){
    for(let i=0;i<300;i++){
      assert(!error&&listener.exitCode===null&&listener.signalCode===null);
      if(ready())return;
      await delay(100);
    }
    throw Error('Timed out');
  }
  async function expectPlan(n,plan){
    await waitUntil(()=>receipts.size===n);
    // No billing status read or browser return can cause a grant here.
    assert.equal((await env.member(maker)).plan.S,plan);
    const account=await env.request(maker,{op:'account'}),meter=await env.meter();
    assert.equal(account.status,200);
    assert.equal(account.json.plan,plan);
    assert.equal(meter.plan,plan);
    for(const key of ['agent','render','bonus','monthlyReset'])assert.deepEqual(meter[key],account.json.usage[key]);
    assert.equal((await env.member(neighbor)).plan.S,'Community');
    console.log('Signed sandbox invoice.paid updated',plan,'without a browser return. Both usage services agree.');
    return meter;
  }
  try{
    stage='start test listener';
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    listener=spawn('stripe',['listen','--skip-update','--project-name','prop-dragon-sandbox',
      '--events','invoice.paid','--color','off','--forward-to','http://127.0.0.1:'+server.address().port+path],
      {env:{HOME:process.env.HOME,PATH:process.env.PATH},stdio:['ignore','pipe','pipe']});
    listener.on('error',()=>{error=true;});
    for(const stream of [listener.stdout,listener.stderr]){
      let tail='';
      stream.on('data',chunk=>{
        if(secret)return;
        tail=(tail+chunk).slice(-2048);
        secret=tail.match(/\bwhsec_[a-zA-Z0-9]+(?=\s|[.\r\n])/i)?.[0];
        if(secret)tail='';
      });
    }
    await waitUntil(()=>secret);
    stage='prepare isolated customer';
    for(const a of [maker,neighbor])assert.equal((await env.request(a,{op:'join'})).status,200);
    const choose=plan=>env.request(maker,{op:'billing',action:'choose',plan,cycle:'monthly'});
    assert.equal((await choose('Creator')).status,200);
    assert.equal((await env.member(maker)).plan.S,'Community');
    stage='pay Creator and receive notification';
    await env.payByTestApi();
    await expectPlan(1,'Creator');
    stage='pay upgrade and receive notification';
    assert.equal((await choose('Workshop')).status,200);
    await env.upgradeByTestApi();
    const issued=await expectPlan(2,'Workshop');
    stage='duplicate and late deliveries';
    for(const replay of [...receipts.values()].reverse()){
      assert.equal(await replay(),200);
      assert.deepEqual(await env.meter(),issued);
    }
    assert(!error);
    console.log('PASS newest then older signed invoice replay. No second grant or cross-account change.');
  }finally{
    listener?.kill();
    server.close();
    server.closeAllConnections();
    await env.cleanup();
  }
}
check().catch(e=>{
  const line=e.stack?.split('\n').find(l=>l.includes('beta-webhooks.cjs:'))?.match(/beta-webhooks.cjs:\d+/)?.[0];
  console.error('Failed during',stage,e.name,line||'');
  process.exitCode=1;
});
