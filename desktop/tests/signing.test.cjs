'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
test('local packaging accepts only the pinned valid Apple Development identity',async()=>{
  const {validatedIdentity}=await import('../signing.mjs');
  const hash='A'.repeat(40),valid='  1) '+hash+' "Apple Development: Test (TEAM)"';
  assert.equal(validatedIdentity(hash.toLowerCase()+'\n',valid),hash);
  for(const invalid of ['-', '', hash.slice(1),'B'.repeat(40), hash+' err'])
    assert.throws(()=>validatedIdentity(invalid,valid));
  assert.throws(()=>validatedIdentity(hash,''));
  assert.throws(()=>validatedIdentity(hash,valid.replace('Apple Development','Developer ID Application')));
});
