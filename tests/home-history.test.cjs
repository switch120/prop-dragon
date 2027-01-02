'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {visits,rememberVisit,recentId,rankWork,hasReview,recentCreation}=require('../ui/home-history.ts');
function storage(){
  const db=new Map();
  return {get length(){return db.size;},key:i=>[...db.keys()][i],getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)};
}
test('Home resolves recents against the current member, project and live list only',()=>{
  const store=storage(),a=recentId('file','x','a'),b=recentId('file','x','b');
  rememberVisit('Robin',a,store);
  assert.deepEqual(visits('Casey',store),[]);
  assert.deepEqual(visits('',store),[]);
  assert.notEqual(a,b);
  const original=[{id:b,at:10},{id:a,at:1}];
  assert.equal(rankWork(original,visits('Robin',store))[0].id,a);
  assert.equal(original[0].id,b);
  assert.deepEqual(rankWork([original[0]],visits('Robin',store)),[original[0]]);
  assert.deepEqual(Object.keys(visits('Robin',store)[0]).sort(),['at','id']);
});
test('Home keeps a bounded list, replaces duplicates and tolerates unavailable storage',()=>{
  const store=storage();
  for(let i=0;i<50;i++)rememberVisit('A',recentId('project',String(i)),store);
  const id=recentId('project','35');
  rememberVisit('A',id,store);
  const list=visits('A',store);
  assert.equal(list.length,24);
  assert.equal(list[0].id,id);
  assert.equal(list.filter(v=>v.id===id).length,1);
  store.setItem(store.key(0),'corrupt');
  assert.deepEqual(visits('A',store),[]);
  const denied={getItem(){throw Error();},setItem(){throw Error();}};
  assert.doesNotThrow(()=>rememberVisit('A',id,denied));
  assert.deepEqual(visits('A',denied),[]);
});
test('Review discovery stays inside one exact scope and never reads private decisions',()=>{
  const store=storage(),scope='pd.feedback.v1.["A","game"]';
  store.setItem(JSON.stringify(['optimization/1',scope,'source','copy','digest']),'private text');
  store.getItem=()=>assert.fail('unexpected private note read');
  assert.equal(hasReview(scope,store),true);
  assert.equal(hasReview(scope+'2',store),false);
  assert.equal(hasReview('pd.feedback.v1.["B","game"]',store),false);
  assert.equal(hasReview('',store),false);
});

test('Home finds a scoped model across restart and ignores unrelated files or removed projects',()=>{
  const store=storage();
  rememberVisit('A',recentId('creation','original','orchard'),store);
  rememberVisit('A',recentId('edit','violet','orchard'),store);
  rememberVisit('A',recentId('creation','orphan','removed'),store);
  rememberVisit('A',recentId('file','other','orchard'),store);
  const projects=new Set(['orchard']);
  assert.deepEqual(recentCreation(visits('A',store),projects),{project:'orchard',key:'violet'});
  assert.equal(recentCreation(visits('B',store),projects),undefined);
  assert.equal(recentCreation(visits('A',store),new Set()),undefined);
});
