const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const source=readFileSync(join(__dirname,'../ui/metrics-simulator.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
const api={};
new Function('exports',js.outputText)(api);
const {simulate,projectBasis}=api;
const sample={ai:4,hours:3};
const plan={price:40,allowance:10,percent:3,flat:.3,hosting:2,multiplier:1,cloud:false,hourly:2,overhead:1.5};

test('measured local work incurs no worker cost and unused allowance is not charged',()=>{
  const result=simulate(sample,plan);
  assert.equal(result.demand,4);
  assert.equal(result.billedHours,0);
  assert.equal(result.unused,6);
  assert.equal(result.excess,0);
  assert.equal(result.fees,1.5);
  assert.equal(result.capped.amount,32.5);
  assert.equal(result.capped.margin,81.25);
  assert.deepEqual(result.capped,result.full);
});

test('projected basis omits unattributed usage and scales runtime in proportion to API demand',()=>{
  assert.deepEqual(projectBasis(sample,15,3),{ai:12,hours:9});
  assert.deepEqual(projectBasis(sample,12,0),{ai:12,hours:9});
  assert.equal(projectBasis(sample,null,0),null);
  assert.equal(projectBasis({ai:0,hours:2},4,0),null);
});

test('overhead and task volume both increase worker hours, excess costs produce no revenue',()=>{
  const result=simulate(sample,{...plan,cloud:true,multiplier:2});
  assert.equal(result.ai,8);
  assert.equal(result.billedHours,9);
  assert.equal(result.compute,18);
  assert.equal(result.demand,26);
  assert.equal(result.excess,16);
  assert.equal(result.unused,0);
  assert.equal(result.capped.amount,26.5);
  assert.equal(result.full.amount,10.5);
  assert.equal(result.capped.amount-result.full.amount,result.excess);
});

test('a free account has no processing fee, no included spend and no margin denominator',()=>{
  const result=simulate(sample,{...plan,price:0,allowance:0,hosting:0});
  assert.equal(result.capped.covered,0);
  assert.equal(result.fees,0);
  assert.equal(result.capped.amount,0);
  assert.equal(result.capped.margin,null);
  assert.equal(result.full.margin,null);
  assert.equal(result.full.amount,-4);
});

test('zero demand has no usage charge and a negative contribution stays visible',()=>{
  const result=simulate(sample,{...plan,multiplier:0,cloud:true,hosting:45});
  assert.equal(result.demand,0);
  assert.equal(result.capped.amount,-6.5);
  assert.ok(result.full.margin<0);
});

test('invalid inputs withhold the result until corrected',()=>{
  for(const change of [{percent:101},{flat:NaN},{price:-1},{multiplier:Infinity},
      {allowance:-1},{cloud:true,hourly:-1},{cloud:true,overhead:.5}])
    assert.equal(simulate(sample,{...plan,...change}),null);
  assert.equal(simulate({...sample,hours:NaN},plan),null);
});
