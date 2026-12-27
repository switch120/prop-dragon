'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {valid,submit,deliver,validDsn}=require('./reports.cjs');
const {triage,sample,render,recent}=require('../../scripts/triage-reports.cjs');
const dsn='https://'+'1'.repeat(32)+'@o123.ingest.us.sentry.io/456';
const report={op:'reportBug',id:randomUUID(),message:'Export failed',blocked:false,area:null};
test('report is bounded, destination is fixed, redirects and unsuccessful delivery fail closed',async()=>{
  assert(valid({...report,area:'Project',version:'0.30.11'}));
  for(const area of ['Models','Community','Project checks','Environments'])
    assert(valid({...report,area,version:'0.30.14'}));
  assert(!valid({...report,area:'My private model',version:'0.30.14'}));
  assert(!valid({...report,version:'0.30.11'}));
  assert(!valid({...report,area:'Project',version:'bad'}));
  assert(valid(report));assert(validDsn(dsn));
  for(const message of ['123456','password=fox','https://example.test','/Users/artist/foo','a'.repeat(1501),'a@b.c','bearer abc']){
    assert(!valid({...report,message}));
  }
  let calls=0;
  for(const wrong of [dsn+'?q=3',dsn.replace('https','http'),dsn.replace('.io/','.io.example.org/'),dsn+'/extra'])
    await assert.rejects(deliver(wrong,{},()=>{calls++;}));
  assert.equal(calls,0);
  await assert.rejects(deliver(dsn,{},async()=>new Response(null,{status:429})));
  await assert.rejects(deliver(dsn,{},async()=>new Response(null,{headers:{'x-sentry-rate-limits':'120:feedback:organization'}})));
});
test('unconfirmed delivery keeps its lease, retries the same receipt and only queues confirmed reports',async()=>{
  let row,available=false;
  const attempts=[];
  const send=async(url,request)=>{
    attempts.push(JSON.parse(request.body.split('\n')[0]).event_id);
    return {ok:available};
  };
  const call=()=>submit(report,{id:'one'},{check:{}},false,{
    send,catalog:pk=>({pk}),read:async key=>key.pk.endsWith('CONFIG')?{dsn:{S:dsn}}:row,
    transaction:async ops=>{
      if(ops.length===3)row=ops[2].Put.Item;
      else row.sent={BOOL:true};
    },respond:code=>code,fail:code=>code
  });
  assert.equal(await call(),503);assert(!row.sent);
  const legacy=JSON.stringify([report.message,report.blocked,report.area]);
  assert.equal(row.fingerprint.S,require('node:crypto').createHash('sha256').update(legacy).digest('hex'));
  assert.equal(await call(),409);assert.equal(attempts.length,1);
  row.until.N='0';available=true;
  assert.equal(await call(),200);assert.equal(await call(),200);
  assert.equal(attempts.length,2);assert.equal(attempts[0],attempts[1]);
});
test('triage filters expired and unconfirmed records, groups across clients and escapes untrusted text',()=>{
  const now=Date.now(),first={sent:{BOOL:true},pilotExpiresAt:{N:String(now/1000+3600)},payload:{S:JSON.stringify(sample[0])}};
  assert.deepEqual(recent([first,{...first,sent:undefined},{...first,pilotExpiresAt:{N:'0'}},
    {...first,payload:{S:JSON.stringify({...sample[0],time:now-14*86400000})}}],now),[sample[0]]);
  const result=triage(sample,()=>[[1,0],[],[],[0,1],[],[1,0],[1,0],[0,1],[]]);
  assert.deepEqual(result.map(g=>[g.theme,g.priority,g.members.length]),[['Export',1,2],['Preview',3,1],['Unclassified',3,1]]);
  const html=render(result,true);
  assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));
});
