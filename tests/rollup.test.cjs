const {test} = require('node:test');
const assert = require('node:assert/strict');
const {report} = require('../dist/api/rollup.js');

const now = new Date('2028-02-20T18:00:00.000Z');
const day = n => '2028-02-'+String(n).padStart(2,'0')+'T12:12:12.000Z';
const call = (extras={}) => ({
  stage:'plan', location:'cloud', model:'planner', pass:0, retry:false, at:day(15), durationMs:12,
  status:'success', input:30, cached:10, output:20, reasoning:5, bytes:0, cost:.1,
  reserved:.35, held:0, inputRate:2, cachedRate:1, outputRate:10, ...extras,
});
const render = (extras={}) => call({location:'local', stage:'baseline', model:'Blender',
  input:0, cached:0, output:0, reasoning:0, bytes:4200, cost:0, reserved:0, durationMs:2300,
  inputRate:0, cachedRate:0, outputRate:0, ...extras});
const job = (extras={}) => ({
  id:'a1', project:'a', projectName:'Alpha', asset:'shared', assetName:'Crate',
  at:day(15), phase:'done', passes:1, candidates:1, approved:1, rejected:0, events:[call()], ...extras,
});
const run = (rows, scope=null, balance=0, offset=0) => report(rows,'2028-02',scope,now,1,balance,offset);

test('a project sees only its own work and the aggregate shared allowance', () => {
  const rows = [
    job({events:[call(),call({cost:.2, model:'reviewer', stage:'review', pass:1})]}),
    job({id:'sensitive',project:'b',projectName:'Bravo',assetName:'Radio',phase:'working',
      candidates:0,approved:0,events:[call({status:'running',model:'private',held:.35,cost:0})]}),
  ];
  const global = run(rows,null,.70);
  const project = run(rows,'a',.70);
  assert.equal(global.assets.length,2,'asset ids collide across projects');
  assert.equal(global.projects.length,2);
  assert.equal(global.summary.cost,.3);
  assert.equal(global.summary.running,1);
  assert.deepEqual(project.budget,global.budget);
  assert.deepEqual(project.budget,{limit:1,spent:.35,held:.35,prior:.05,remaining:.3});
  assert.equal(project.summary.held,0);
  assert.equal(project.summary.calls,2);
  assert.equal(project.projects.length,1);
  assert.equal(project.summary.approved,1);
  assert.equal(project.tasks[0].cost,.3);
  assert.equal(project.daily[14].cost,.3);
  assert.doesNotMatch(JSON.stringify(project),/Bravo|Radio|sensitive|private/);
  const missing = run(rows,'missing',.70);
  assert.deepEqual(missing.projects,[]);
  assert.deepEqual(missing.tasks,[]);
  assert.equal(missing.summary.average,null);
  assert.equal(missing.forecast.monthEnd,null);
});

test('each revision is counted once across render and review even over midnight', () => {
  const rows = [job({passes:2, events:[
    render(),call(),
    render({stage:'edit',pass:1}),
    call({stage:'review',pass:1,model:'reviewer'}),
    render({stage:'edit',pass:2,retry:true}),
    call({stage:'review',pass:2,model:'reviewer',retry:true,at:day(16)}),
  ]})];
  const full = run(rows);
  const {summary,models,stages,daily} = full;
  assert.deepEqual(summary,{
    tasks:1,completed:1,failed:0,cancelled:0,running:0,candidates:1,approved:1,rejected:0,average:.3,
    cost:.3,held:0,localMs:6900,cloudMs:36,input:90,cached:30,output:60,reasoning:15,
    calls:3,renders:3,bytes:12600,failures:0,retries:1,
  });
  assert.equal(full.tasks[0].retries,1);
  assert.equal(daily[14].retries,1);
  assert.equal(daily[15].retries,0);
  assert.deepEqual(models.map(m=>[m.model,m.calls,m.retries]),[['reviewer',2,1],['planner',1,0]]);
  assert.equal(stages.find(s=>s.stage==='edit').retries,1);
  assert.equal(stages.find(s=>s.stage==='review').cost,.2);
});

test('unsuccessful tasks contribute to cost per completion, blocked calls never consume a model', () => {
  const rows = [
    job({approved:0,rejected:1}),
    job({id:'two',phase:'failed',approved:0,candidates:0,events:[
      call({status:'failed',cost:.08}),
      call({status:'interrupted',cost:0,held:.35}),
      call({status:'blocked',model:'blocked',cost:0,retry:true}),
    ]}),
    job({id:'three',phase:'cancelled',approved:0,candidates:0,
      events:[render({status:'cancelled',bytes:0})]}),
  ];
  const {summary,budget,models,assets} = run(rows,null,1.04);
  assert.equal(summary.average,.18);
  assert.equal(assets[0].average,.18);
  assert.equal(summary.failed,1);
  assert.equal(summary.cancelled,1);
  assert.equal(summary.rejected,1);
  assert.equal(summary.failures,2);
  assert.equal(summary.calls,3);
  assert.equal(summary.retries,0);
  assert.deepEqual(models.map(m=>m.model),['planner']);
  assert.equal(budget.remaining,0);
  assert.equal(budget.held,.35);
  assert.equal(budget.prior,.51);
  assert.equal(budget.spent,.69);
});

test('forecast adds only future days, includes idle dates and never extrapolates the prior balance', () => {
  const rows = [job({events:[call({at:day(18),cost:.06}),call({at:day(20),cost:.09})]})];
  const global = run(rows,null,.17);
  const scoped = run(rows,'a',.17);
  assert.equal(global.daily.length,29);
  assert.equal(global.daily[28].date,'2028-02-29');
  assert.deepEqual(global.forecast,{days:29,sampleDays:2,confidence:'low',dailyRate:.05,monthEnd:.62});
  assert.equal(scoped.forecast.monthEnd,.60);
  const lastDay = report(rows,'2028-02',null,new Date(day(29)),1,.17,0);
  assert.equal(lastDay.forecast.monthEnd,.17);
  const history = report(rows,'2028-02',null,new Date('2028-03-01T00:00Z'),1,.17,0);
  assert.deepEqual(history.forecast,{days:29,sampleDays:2,confidence:'none',dailyRate:null,monthEnd:null});
  for (const [days,confidence] of [[4,'medium'],[14,'high']]) {
    const result = run([job({events:Array.from({length:days},(_,i)=>call({at:day(i+1)}))})]);
    assert.equal(result.forecast.confidence,confidence);
  }
});

test('no charge forecast for legacy runs, local work, or held funds alone', () => {
  const rows = [job({events:[]}), job({id:'held',phase:'working',events:[
    render(),call({status:'running',cost:0,held:.35}),
  ]})];
  const result = run(rows,null,.37);
  assert.equal(result.summary.tasks,2);
  assert.equal(result.summary.cost,0);
  assert.equal(result.summary.average,null);
  assert.equal(result.budget.prior,.02);
  assert.equal(result.forecast.monthEnd,null);
  assert.equal(result.forecast.confidence,'none');
});

test('pre-ledger completions stay visible without diluting measured unit costs', () => {
  const rows = [job({events:[]}), job({id:'new',events:[call({cost:.25})]})];
  const result = run(rows,null,.31);
  assert.equal(result.summary.completed,2);
  assert.equal(result.summary.average,.25);
  assert.equal(result.projects[0].average,.25);
  assert.equal(result.assets[0].average,.25);
  assert.equal(result.budget.prior,.06);
});

test('the month of an event determines its usage across a task spanning midnight UTC', () => {
  const prior = '2028-01-31T23:59:58.000Z';
  const rows = [job({at:prior,events:[call({at:prior}),call({at:day(1),cost:.32})]})];
  const result = run(rows);
  assert.equal(result.summary.tasks,1);
  assert.equal(result.tasks[0].events.length,1);
  assert.equal(result.tasks[0].cost,.32);
  assert.equal(result.daily[0].cost,.32);
  assert.equal(rows[0].events.length,2,'input remains untouched');
});

test('pagination preserves exact full aggregates and stable newest-first task order', () => {
  const rows = Array.from({length:51},(_,i) => job({id:String(i).padStart(2,'0'), at:day(Math.floor(i/3)+1),
    events:[call({at:day(Math.floor(i/3)+1),cost:.000001})]}));
  const first = run(rows,null,.000051);
  const second = run(rows,null,.000051,25);
  const last = run(rows,null,.000051,50);
  assert.equal(first.summary.cost,.000051);
  assert.equal(first.budget.remaining,.999949);
  assert.equal(first.budget.prior,0);
  assert.equal(first.summary.tasks,51);
  assert.equal(first.tasks.length,25);
  assert.equal(second.tasks.length,25);
  assert.equal(last.tasks.length,1);
  assert.deepEqual(second.summary,first.summary);
  assert.deepEqual(last.assets,first.assets);
  assert.deepEqual([...first.tasks,...second.tasks,...last.tasks].map(t=>t.id),rows.map(r=>r.id).reverse());
});
