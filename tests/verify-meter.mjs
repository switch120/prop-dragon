// Run only via scripts/check-projects.py, after the ten disposable games have been indexed.
// This process exercises reservations directly. It never dispatches provider requests.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

import {readFileSync} from 'node:fs';
const {PD_NATIVE_HOME:home,PD_SESSION:session,PD_PORT:port,PGHOST:socket}=process.env;
if (process.env.GAM_DISPOSABLE_TEST!=='yes'||!/^\/private\/tmp\/pd-test-[\w-]+\/native$/.test(home)||
    !/^\/private\/tmp\/pd-db-[\w-]+$/.test(socket)||readFileSync(home+'/socket','utf8')!==socket||
    !session||!/^\d+$/.test(port)) throw Error('Use the disposable ten-game profile.');
const base = 'http://127.0.0.1:'+port;
const fetch = (url,options={})=>globalThis.fetch(url,{...options,redirect:'error',
  headers:{...options.headers,'X-Desktop-Session':session}});
const get = async path => {
  const response = await fetch(base+'/api/' + path);
  assert.equal(response.status, 200, path);
  return response.json();
};
const projects = await get('projects');
const games = projects.filter(p => p.id !== 'workshop').sort((a,b) => a.name.localeCompare(b.name));
assert.ok(projects.length === 11 && games.length === 10 &&
  games.every((p,i) => p.name === 'Game ' + i && !p.failed), 'Expected ten synthetic mounts and Workshop');
const [a,b] = games.map(p => p.id);
const model = 'gpt-6.2-sol';
// $0.088 per dispatch permits one call under each $0.10 cap or two under $0.20.
// These overrides affect this test process only. The running API keeps its own limits.
Object.assign(process.env, {
  COPPER_MONTHLY_USD:'0.20', COPPER_TASK_USD:'0.10',
  COPPER_PROJECT_LIMITS:JSON.stringify({[a]:.10}),
  COPPER_PLAN_MODEL:model, COPPER_REVIEW_MODEL:model,
});
const {Meter, reservation} = await import('./dist/api/usage.js');
const {Pool} = await import('pg');
assert.equal(reservation(model), 88000);
const db = new Pool({max:5, connectionTimeoutMillis:5000});
const meter = new Meter(db);
const amount = async () => Number((await db.query('SELECT coalesce(sum(amount),0) AS n FROM copper_budget')).rows[0].n);
const task = async (project,name,phase='failed') => {
  const scope = {id:randomUUID(), project, asset:'shared', pass:0, retry:false};
  const job = {phase, assetName:name, prompt:'PRIVATE_SYNTHETIC_PROMPT',
    attempts:phase === 'done' ? [{accepted:true,decision:'approved'}] : []};
  await db.query('INSERT INTO copper_runs(id,project,asset,job) VALUES ($1,$2,$3,$4::jsonb)',
    [scope.id,project,scope.asset,JSON.stringify(job)]);
  return scope;
};
async function race(scopes,reason) {
  const results = await Promise.allSettled(scopes.map(scope => meter.begin(scope,'plan',model)));
  const blocked = results.filter(item => item.status === 'rejected');
  assert.equal(blocked.length,1);
  assert.match(blocked[0].reason.message,reason);
  return results.flatMap((item,i) => item.status === 'fulfilled' ? [{scope:scopes[i],finish:item.value}] : []);
}

try {
  const empty = await db.query(`SELECT NOT EXISTS (SELECT 1 FROM copper_runs)
    AND NOT EXISTS (SELECT 1 FROM copper_usage) AND NOT EXISTS (SELECT 1 FROM copper_budget) AS ok`);
  assert.equal(empty.rows[0].ok,true,'Refusing to modify a used installation');
  const first = await task(a,'Alpha','done');
  const second = await task(a,'Alpha');
  const third = await task(b,'Bravo');
  await assert.rejects(meter.begin({...first,project:b},'plan',model),/Unable to link/);
  assert.equal(await amount(),0,'foreign scope must roll back the entire reservation');

  const [one] = await race([first,second],/Project spending limit/);
  assert.equal(await amount(),88000);
  const usage = {input:1000,cached:200,output:100,reasoning:20};
  // 800 × 2 + 200 × 0.1 + 100 × 10 = 2,620 microdollars.
  await Promise.all([one.finish('success',{usage}),one.finish('success',{usage})]);
  assert.equal(await amount(),2620,'a duplicate completion must not release funds twice');
  const retry = {...one.scope,pass:2,retry:true};
  await (await meter.begin(retry,'edit'))('success',{bytes:1234});
  await (await meter.begin(retry,'review',model))('success',{usage});
  const pilot=await get('metrics/usage');
  assert.equal(pilot.days.length,1);
  assert.deepEqual(pilot.days[0].slice(1),[0,0,4,3,0,5,0],'only successful, unique stages debit a pool');
  const receipt=randomUUID();
  for(let i=0;i<2;i++){
    const resp=await fetch(base+'/api/metrics/render',{method:'POST',headers:{
      'X-Copper-Action':'studio','Content-Type':'application/json'},body:JSON.stringify({event:receipt})});
    assert.equal(resp.status,201);
  }
  const updated=await get('metrics/usage');
  assert.equal(updated.days[0].at(-1),5);
  assert.equal(updated.device,pilot.device);
  console.log('PASS · Usage reports successful stages and deduplicates native render receipts');
  const estimate = await meter.estimate(a);
  assert.equal(estimate.estimate.samples,1);
  assert.equal(estimate.estimate.review,.00262);
  assert.equal((await meter.estimate(b)).estimate.samples,0);

  const [two] = await race([third,third],/Task spending limit/);
  await two.finish('failed',{usage});
  assert.equal(await amount(),7860,'failed work with token evidence is still charged');

  const scopes = await Promise.all([task('workshop','Beacon'),task(a,'Alpha'),task(b,'Bravo')]);
  const [held,free] = await race(scopes,/Monthly spending limit/);
  assert.equal(await amount(),183860);
  const active = await get('metrics');
  assert.equal(active.budget.held,.176);
  await held.finish('failed');
  await free.finish('failed',{unbilled:true});
  assert.equal(await amount(),95860,'unknown usage keeps its hold and confirmed unbilled work releases it');

  const all = await get('metrics');
  assert.equal(all.budget.spent,.00786);
  assert.equal(all.budget.held,.088);
  assert.equal(all.budget.prior,0);
  assert.equal(all.summary.calls,5);
  assert.equal(all.summary.retries,1);
  assert.equal(all.summary.failures,3);
  assert.equal(all.summary.bytes,1234);
  assert.equal(all.summary.cached,600);
  assert.equal(all.summary.reasoning,60);
  assert.equal(all.summary.approved,1);
  assert.equal(all.assets.length,3,'identical asset ids in different projects stay distinct');
  assert.equal(all.tasks.flatMap(t=>t.events).filter(e=>e.status==='blocked').length,3);
  assert.doesNotMatch(JSON.stringify(all),/PRIVATE_SYNTHETIC_PROMPT/);
  for (const [project,cost,count,excluded] of [
    [a,.00524,3,/Bravo|Beacon/], [b,.00262,2,/Alpha|Beacon/], ['workshop',0,1,/Alpha|Bravo/],
  ]) {
    const scoped = await get('metrics?project='+project);
    assert.deepEqual(scoped.budget,all.budget);
    assert.equal(scoped.summary.cost,cost);
    assert.equal(scoped.tasks.length,count);
    assert.ok(scoped.tasks.every(t=>t.project===project));
    assert.doesNotMatch(JSON.stringify(scoped),excluded);
  }
  await (await meter.begin(first,'discuss','codex-test',{provider:'codex',billing:'subscription',effort:'medium'}))('success',{usage});
  const after=await get('metrics');
  assert.deepEqual(after.budget,all.budget);
  const plan=after.providers.find(p=>p.provider==='codex');
  assert.equal(plan.cost,0);
  assert.equal(plan.input,1000);
  assert.equal(plan.calls,1);
  assert.equal(after.providers.find(p=>p.provider==='openai').calls,5);
  const {LibraryController}=await import('./dist/api/library.js');
  const specimen={id:'fixture',name:'Breaker',path:'demo/breaker.glb',kind:'model',version:'v1',uses:[]};
  const library=new LibraryController({get:()=>({revision:'r',name:'Test',assets:[specimen]}),failures:new Set()});
  try{
    const review=randomUUID();
    await db.query('INSERT INTO copper_runs(id,project,asset,job) VALUES($1,$2,$3,$4)',[review,a,specimen.id,
      {assetName:'Breaker',prompt:'Compare',fromThread:true,phase:'done',step:'Ready',version:'v1',
        lod:{status:'done',at:new Date().toISOString(),result:{bias:16,rows:[]}}}]);
    let prior;
    library.artist.ask=async(_schema,context)=>{
      prior=context.previous;
      assert.equal(context.godot.baselineBias,16);
      return {reply:'Breaker is ready to compare.'};
    };
    const answer=await library.talk(a,{question:'What about Breaker?'});
    assert.deepEqual(answer.links,['fixture']);
    assert.equal(answer.run,review);
    assert.equal(prior[0].reply,'Ready');
    const turns=(await get('copper/library/'+a+'/thread')).turns;
    assert.equal(turns.length,2);assert.equal(turns[0].id,review);assert.equal(turns[1].run,review);
    assert.equal((await get('copper/library/'+b+'/thread')).turns.length,0);
    assert.equal((await get('copper/library/'+a+'/thread?before='+turns[1].id)).turns.length,1);
    const notices=await get('copper/library/activity/inbox');
    assert.ok(notices.some(n=>n.thread&&n.id===turns[1].id));
    assert.ok(notices.some(n=>n.review&&n.id===review));
    assert.doesNotMatch(JSON.stringify(notices),/PRIVATE_SYNTHETIC_PROMPT/);
    console.log('PASS · Project conversation history, benchmark links, scoped alerts and pagination with a simulated reply');
  }finally{await library.onApplicationShutdown();}
  console.log('PASS · Subscription usage tracked independently of API budgets');
  console.log('PASS · Concurrent account, project and task caps, usage reconciliation and scoped metrics');
} finally {
  await db.end();
}
