'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {decisionKey,readDecision,projectDecisions}=require('../ui/comparison-decisions.ts');
const scope='pd.feedback.v1.["Ada","Station"]';
const pair={source:'a'.repeat(64),digest:'b'.repeat(64)};
const choice={choice:'Prefer B',note:'Check the vents.'};
function storage(entries){
  const map=new Map(entries);
  return {length:map.size,key:i=>Array.from(map.keys())[i],getItem:k=>map.get(k)};
}
test('same bytes under a new name retain the original A3 storage key',()=>{
  const original=JSON.stringify(['optimization/1',scope,pair.source,null,pair.digest]);
  assert.equal(decisionKey(scope,{...pair,file:'renamed.glb'}),original);
  for(const field of ['source','packed','digest']){
    assert.notEqual(decisionKey(scope,{...pair,[field]:'f'.repeat(64)}),original);
  }
  const [saved]=projectDecisions(storage([[original,JSON.stringify(choice)]]),scope,2048);
  assert.equal(saved.note,choice.note);
  assert.equal(saved.choice,'Prefer B');
});
test('history excludes other projects, members, sizes and malformed records',()=>{
  const record=JSON.stringify({...choice,bytes:2048});
  const rows=storage([
    [decisionKey(scope,pair),record],
    [decisionKey(scope.replace('Ada','Ben'),pair),record],
    [decisionKey(scope.replace('Station','Pier'),pair),record],
    [decisionKey(scope,{...pair,digest:'broken'}),record],
    [decisionKey(scope,{...pair,digest:'d'.repeat(64)}),'bad'],
    [decisionKey(scope,{...pair,digest:'e'.repeat(64)}),JSON.stringify({...choice,bytes:128})]
  ]);
  assert.deepEqual(projectDecisions(rows,scope,2048).map(x=>x.digest),[pair.digest]);
  for(const invalid of ['null','{}','x',JSON.stringify({...choice,choice:'approve'}),JSON.stringify({...choice,note:'x'.repeat(3001)})])
    assert.equal(readDecision(invalid),undefined);
});
