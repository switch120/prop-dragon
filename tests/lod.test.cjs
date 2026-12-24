const {test}=require('node:test');
const assert=require('node:assert/strict');
const {offer,verifyReport}=require('../dist/api/lod');
const {route,providers}=require('../dist/api/providers');
const {Artist,reconcile,discuss,verdict}=require('../dist/api/artist');
const timing=(n=100)=>({ms:12,p95:12,samples:Array(24).fill(12),primitives:n,draws:1});
function sample(){
  const job={id:'job',phase:'done',optimization:true,version:'v1',baseline:{triangles:1000},
    attempts:[100,50,20].map((triangles,i)=>({profile:{triangles},index:i+1,accepted:true,safe:true,review:{decision:'ready'},digest:'hash'}))};
  const asset={version:'v1',lodHints:[{path:'view.gd',bias:16,shared:true}]};
  const value={frames:24,bias:16,renderer:'gl_compatibility',width:1280,height:720,godot:'4.7',adapter:'CPU',
    rows:['Detail','Balanced','Distance'].map((level,i)=>({level,widths:[1,3,9][i],current:timing(),automatic:timing(),copper:timing(job.attempts[i].profile.triangles)}))};
  return {asset,job,value};
}
test('LOD proposal needs three ordered, passing current meshes but never grants approval',()=>{
  const {asset,job}=sample();
  assert.deepEqual(offer(job,asset),{bias:16,hints:asset.lodHints});
  assert.equal(job.attempts[0].decision,undefined);
  assert.equal(offer(job,{...asset,version:'v2'}),undefined);
  for(const patch of [{safe:false},{decision:'rejected'},{review:{decision:'stop'}},{profile:{triangles:100}},{index:1}]){
    const changed=structuredClone(job);
    Object.assign(changed.attempts[1],patch);
    assert.equal(offer(changed,asset),undefined);
  }
  job.attempts.pop();
  assert.equal(offer(job,asset),undefined);
});
test('Godot reports pin actual primitive counts, order, sample size, median and tail',()=>{
  const {job,value}=sample();
  assert.deepEqual(verifyReport(value,job,16),value);
  for(const edit of [v=>v.bias=8,v=>v.rows.reverse(),v=>v.rows[1].copper.primitives=49,
    v=>v.rows[0].current.samples.pop(),v=>v.rows[1].automatic.p95=10,v=>v.rows[2].copper.ms=10]){
    const changed=structuredClone(value);edit(changed);
    assert.throws(()=>verifyReport(changed,job,16));
  }
});
test('routing selects supported tasks and efforts, with no silent paid fallback',()=>{
  assert.equal(route('discuss',{COPPER_MODE:'economy'}).name,'codex');
  assert.equal(route('review',{COPPER_MODE:'economy'}).name,'openai');
  assert.equal(route('performance',{}).effort,'high');
  assert.equal(route('performance',{COPPER_DISCUSS_PROVIDER:'codex'}).name,'codex');
  assert.equal(route('labels',{}).effort,'low');
  assert.equal(route('plan',{}).effort,'high');
  assert.equal(route('review',{COPPER_REVIEW_EFFORT:'medium'}).effort,'medium');
  assert.throws(()=>route('discuss',{COPPER_DISCUSS_PROVIDER:'unknown'}));
  assert.throws(()=>route('review',{COPPER_REVIEW_EFFORT:'maybe'}));
});
const opinion=d=>({decision:d,critique:d,revision:{title:'',edits:[]}});
test('independent opinions cannot vote down a veto or a request to revise',()=>{
  assert.equal(reconcile(['ready','revise','ready'].map(opinion)).decision,'revise');
  assert.equal(reconcile(['ready','stop','ready'].map(opinion)).decision,'stop');
});
test('independent council calls see the same evidence, are metered separately and preserve dissent',async t=>{
  const prior=process.env.COPPER_MODE;
  process.env.COPPER_MODE='council';
  t.after(()=>{if(prior)process.env.COPPER_MODE=prior;else delete process.env.COPPER_MODE;});
  const calls=[],ledger=[];
  t.mock.method(providers.openai,'available',async()=>true);
  t.mock.method(providers.openai,'ask',async req=>{calls.push(req);return {output:opinion(calls.length===2?'stop':'ready')};});
  const artist=new Artist({begin:async(...args)=>{ledger.push(args);return async()=>{};}});
  const result=await artist.ask(verdict,{request:'compare'},[],new AbortController().signal,{});
  assert.equal(result.decision,'stop');
  assert.equal(ledger.length,3);
  assert.equal(new Set(calls.map(c=>c.prompt)).size,1);
  assert.equal(new Set(calls.map(c=>c.instructions)).size,3);
});
test('an unavailable subscription never dispatches paid calls',async t=>{
  const prior=process.env.COPPER_DISCUSS_PROVIDER;
  process.env.COPPER_DISCUSS_PROVIDER='codex';
  t.after(()=>{if(prior)process.env.COPPER_DISCUSS_PROVIDER=prior;else delete process.env.COPPER_DISCUSS_PROVIDER;});
  t.mock.method(providers.codex,'available',async()=>false);
  const paid=t.mock.method(providers.openai,'ask',async()=>{throw Error()});
  await assert.rejects(new Artist({}).ask(discuss,{},[],new AbortController().signal,{}),/No provider fallback/);
  assert.equal(paid.mock.callCount(),0);
});

test('hosted routing and prices fail closed, standalone stays unmetered in customer credits',()=>{
  const {creditPolicy,reserveAmount}=require('../dist/api/hosted-credits');
  assert.equal(creditPolicy({}),null);
  assert.throws(()=>creditPolicy({COPPER_DEPLOYMENT:'hosted'}));
  const env={COPPER_DEPLOYMENT:'hosted',COPPER_CREDIT_ACCOUNT:'account',COPPER_MONTHLY_CREDITS:'50',
    COPPER_CREDITS_PER_USD:'100',COPPER_RENDER_CREDITS:'1',COPPER_BENCHMARK_CREDITS:'4'};
  const policy=creditPolicy(env);
  assert.equal(reserveAmount(policy,'review',1234),123400);
  assert.equal(reserveAmount(policy,'benchmark',0),4000000);
  assert.throws(()=>creditPolicy({...env,COPPER_MODE:'economy'}));
  assert.throws(()=>route('discuss',{...env,COPPER_DISCUSS_PROVIDER:'codex'}));
  assert.throws(()=>creditPolicy({...env,COPPER_RENDER_CREDITS:'0'}));
});
test('Astra high reasoning has a matching output allowance and reservation',()=>{
  const {reservation,maxTokens}=require('../dist/api/usage');
  assert.equal(maxTokens('gpt-6.3-astra'),8192);
  assert.equal(reservation('gpt-6.3-astra'),583680);
});

test('LOD recommendations pick the fastest measured strategy at each distance, preferring auto in a tie',()=>{
  const {selection}=require('../dist/api/lod');
  const {value}=sample();
  value.rows[0].copper.ms=6;
  value.rows[2].current.ms=10;
  const result=selection(value);
  assert.deepEqual(result.rows.map(r=>r.pick),['Detail','Godot auto (1×)','Baseline (16×)']);
  assert.match(result.recommendation,/50.0% less frame time/);
  assert.match(result.recommendation,/software rendering/);
});
test('automatic run measures once, preserves budget scope and only asks for advice after validation',async t=>{
  const {Copper}=require('../dist/api/copper');
  const {createHash}=require('node:crypto');
  const {job,asset,value}=sample();
  const source=Buffer.from('original');
  Object.assign(job,{phase:'working',project:'sample',asset:'mesh',digest:createHash('sha256').update(source).digest('hex')});
  for(const draft of job.attempts){draft.idea={title:'level'};draft.review.critique='Good';}
  const order=[];
  const copper=Object.assign(Object.create(Copper.prototype),{
    asset:()=>asset,source:async()=>source,persist:async()=>{},
    meter:{begin:async(scope,stage)=>{order.push(stage);assert.equal(scope.id,job.id);return async outcome=>order.push(outcome);}},
    artist:{ask:async(schema,context,folders,signal,scope)=>{
      assert.equal(schema,discuss);assert.equal(scope.id,job.id);assert.equal(context.topic,'Optimize');
      assert.equal(context.godot.baselineBias,16);assert.equal(context.reviews.length,3);
      assert.equal(context.godot.rows.length,3);assert.deepEqual(folders,[]);
      order.push('advice');return {reply:'Try the automatic settings.'};
    }}
  });
  t.mock.method(require('../dist/api/lod'),'measure',async (item,bias)=>{assert.equal(bias,16);order.push('measure');return value;});
  const signal=new AbortController().signal;
  await copper.optimizeLod(job,signal);
  assert.deepEqual(order,['benchmark','measure','success','advice']);
  assert.equal(job.lod.status,'done');assert.match(job.lod.analysis,/automatic/);
  assert.ok(job.attempts.every(t=>!t.decision));
  const altered=structuredClone(job);altered.digest='changed';
  await assert.rejects(copper.optimizeLod(altered,signal),/original changed/);
  altered.attempts[0].accepted=false;
  await copper.optimizeLod(altered,signal);
  assert.match(altered.step,/skipped/);
  assert.equal(order.length,4);
  copper.artist.ask=async()=>{throw Error('offline');};
  await copper.optimizeLod(job,signal);
  assert.equal(job.lod.status,'done');assert.equal(job.lod.analysis,undefined);
  assert.match(job.lod.message,/recommendation/);assert.ok(job.lod.recommendation);
});
