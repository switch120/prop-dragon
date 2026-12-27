const test=require('node:test');
const assert=require('node:assert/strict');
const {planRefresh}=require('../ui/plan-refresh.ts');

function setup(t){
  t.mock.timers.enable({apis:['Date','setTimeout']});
  const state={plan:'Community',reads:0,status:''};
  const sync=planRefresh(()=>state.reads++,()=>state.plan,text=>state.status=text);
  return {state,...sync,tick:ms=>t.mock.timers.tick(ms)};
}

test('ordinary focus is throttled and unchanged heartbeat is free',t=>{
  const {state,notice,received,tick}=setup(t);
  notice('focus');
  received('Community');
  notice('focus');
  notice({plan:'Community'});
  tick(90000);
  assert.equal(state.reads,1);
  notice({plan:'Creator'});
  assert.equal(state.reads,2);
  assert.equal(state.status,'');
  assert.equal(state.plan,'Community');
});

test('return checks immediately, retries a stale result and stops on confirmation',t=>{
  const {state,notice,received,tick}=setup(t);
  notice('focus');
  notice('plans');
  received('Community');
  notice('blur');
  notice('focus');
  notice('focus');
  assert.equal(state.reads,2);
  received('Community');
  tick(1999);
  assert.equal(state.reads,2);
  tick(1);
  assert.equal(state.reads,3);
  received('Creator');
  assert.match(state.status,/Creator is active/);
  tick(120000);
  assert.equal(state.reads,3);
  assert.equal(state.status,'');
});

test('browsing or canceling never claims a payment and stops after bounded checks',t=>{
  const {state,notice,received,tick}=setup(t);
  notice('plans');
  notice('focus');
  for(const interval of [2000,6000,15000,35000]){
    received('Community');
    tick(interval);
  }
  received('Community');
  assert.match(state.status,/same email/);
  assert.doesNotMatch(state.status,/is active/);
  tick(600000);
  assert.equal(state.reads,5);
  assert.equal(state.status,'');
  notice({plan:'Creator'});
  assert.equal(state.reads,6);
});

test('rapid app switches leave a trailing read and do not spend unrun retries',t=>{
  const {state,notice,received,tick}=setup(t);
  notice('plans');
  notice('focus');
  received('Community');
  for(let i=0;i<6;i++){
    notice('blur');
    tick(100);
    notice('focus');
  }
  assert.equal(state.reads,1);
  tick(1900);
  assert.equal(state.reads,2);
  received('Community');
  tick(2000);
  assert.equal(state.reads,3);
  received('Creator');
  assert.match(state.status,/Creator is active/);
});

test('failed reads preserve the plan, pause on blur and recover on reconnect',t=>{
  const {state,notice,received,tick}=setup(t);
  notice('plans');
  notice('focus');
  received(undefined);
  notice('blur');
  notice('online');
  notice({plan:'Creator'});
  tick(20000);
  assert.equal(state.reads,1);
  notice('focus');
  received(undefined);
  notice('online');
  assert.equal(state.reads,3);
  received('Creator');
  assert.match(state.status,/Creator is active/);
  tick(20000);
  assert.equal(state.reads,3);
  assert.equal(state.status,'');
});

test('closing a signed-in renderer cancels retries, including late completions',t=>{
  const {state,notice,received,dispose,tick}=setup(t);
  notice('plans');
  notice('focus');
  received('Community');
  dispose();
  received('Creator');
  tick(60000);
  assert.equal(state.reads,1);
  assert.doesNotMatch(state.status,/Creator/);
});
