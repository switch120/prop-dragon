const test=require('node:test');
const assert=require('node:assert/strict');
const {propPrice,estimate,quickPrice,artPrice,meshPrice,checkPrice}=require('../ui/credit-estimate.ts');
const balance=(agent,render,bonus=0)=>({agent:{remaining:agent},bonus:{remaining:bonus},render:{remaining:render}});

test('planning starts at the chosen step and includes every judgment in the maximum',()=>{
  assert.deepEqual(propPrice('new',0),{agent:6,render:15});
  assert.deepEqual(propPrice('new',2),{agent:18,render:35});
  assert.deepEqual(propPrice('approved',0),meshPrice);
  assert.deepEqual(propPrice('approved',1),{agent:10,render:20});
  assert.deepEqual(propPrice('approved',2),{agent:16,render:30});
  assert.deepEqual(propPrice('mesh',2),{agent:12,render:20});
  assert.deepEqual(propPrice('mesh',1),{agent:6,render:10});
  assert.deepEqual(quickPrice,{agent:4,render:5});
  assert.deepEqual(artPrice,{agent:2,render:5});
  assert.deepEqual(checkPrice,{agent:2,render:0});
});
test('estimate spends the bonus first and never counts local equivalents or test packs',()=>{
  const exact=estimate(balance(2,10,2),meshPrice);
  assert(!exact.short);
  assert.match(exact.text,/0 Agent · 0 Render left.*2 bonus/);
  assert.equal(estimate({...balance(2,9,1),extra:{test:{render:500}},equivalent:{agent:30}},meshPrice).text,'Need 1 Agent and 1 Render more.');
  assert.equal(estimate(balance(10,9),meshPrice).text,'Need 1 Render more.');
  assert.equal(estimate(balance(0,0),checkPrice).text,'Need 2 Agent more.');
  assert.equal(estimate(balance(0,0,2),checkPrice).short,false);
  assert.match(estimate(undefined,artPrice).text,/unavailable/);
});

test('quick receipt uses the settled step and returned balance including bonus, never an estimated debit',()=>{
  const {modelReceipt}=require('../ui/credit-estimate.ts');
  assert.equal(modelReceipt(balance(56,45),{agent:4,render:5}),'Used 4 Agent + 5 Render · 56 Agent · 45 Render left');
  assert.equal(modelReceipt(balance(3,0,7),{agent:2,render:1}),'Used 2 Agent + 1 Render · 10 Agent · 0 Render left');
  for(const missing of [undefined,{agent:-1,render:0},{agent:0}]){
    assert.equal(modelReceipt(balance(0,0),missing),'Check Usage for cost · 0 Agent · 0 Render left');
  }
});
