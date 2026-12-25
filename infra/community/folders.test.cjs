'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {limits,keys,reserve}=require('./folders.cjs');
const {randomUUID}=require('node:crypto');
const member={id:randomUUID(),plan:'Community',status:'active'};
const project={id:randomUUID(),owner:member.id},second={...project,id:randomUUID()};
const ledger={account:'STORAGE#'+member.id,stored:0,month:'2026-12',revision:0,upload:0,download:0,operations:0};
const now=Date.UTC(2026,11,31),january=Date.UTC(2027,0,1),cap=limits('Community');
test('one private namespace per owned project and one quota across all projects',()=>{
  const first=keys(member,project);
  assert.deepEqual(keys(member,{...project,folder:'another'}),first);
  assert.notEqual(first.prefix,keys(member,second).prefix);
  let row=ledger;
  for(let i=0;i<4;i++)row=reserve(member,project,row,'upload',cap.maxFile,now).next;
  assert.equal(row.stored,cap.storage);
  assert.equal(row.revision,4);
  assert.throws(()=>reserve(member,second,row,'upload',1,january),/Allowance/);
  assert.doesNotThrow(()=>reserve({...member,plan:'Creator'},second,row,'upload',1,january));
});
test('monthly transfer and operation budgets roll over independently of retained storage',()=>{
  const row={...ledger,stored:2*cap.storage,download:cap.download,operations:1};
  assert.throws(()=>reserve(member,project,row,'download',1,now),/Allowance/);
  assert.throws(()=>reserve(member,project,{...ledger,operations:cap.operations},'download',1,now),/Allowance/);
  assert.throws(()=>reserve(member,project,{...ledger,upload:cap.upload},'upload',1,now),/Allowance/);
  const {next}=reserve(member,project,row,'download',21,january);
  assert.equal(next.stored,row.stored);
  assert.equal(next.download,21);
  assert.equal(next.operations,1);
});
test('membership and byte validation fail closed',()=>{
  for(const actor of [{...member,status:'suspended'},{...member,id:randomUUID()},{...member,plan:'constructor'}])
    assert.throws(()=>keys(actor,project));
  for(const bytes of [0,NaN,-1,.1,cap.maxFile+1])assert.throws(()=>reserve(member,project,ledger,'upload',bytes,now));
  assert.throws(()=>reserve(member,project,{...ledger,account:'other'},'download',1,now));
  assert.throws(()=>keys(member,{...project,id:'../'}));
});
