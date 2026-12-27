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

test('private beta packages require a separate pinned Developer ID Application identity',async()=>{
  const {validatedIdentity,signingMode}=await import('../signing.mjs');
  const hash='A'.repeat(40),valid='  1) '+hash+' "Developer ID Application: Studio (TEAM)"';
  assert.equal(signingMode([]),'development');
  assert.equal(signingMode(['--local']),'local');
  assert.equal(signingMode(['--developer-id']),'distribution');
  for(const args of [['--local','--developer-id'],['--developerid'],['--developer-id','--local']])
    assert.throws(()=>signingMode(args));
  assert.equal(validatedIdentity(hash,valid,'distribution'),hash);
  for(const list of ['',valid.replace('Application','Installer'),valid.replace('Developer ID Application','Apple Development'),valid.replace(hash,'B'.repeat(40))])
    assert.throws(()=>validatedIdentity(hash,list,'distribution'));
});

test('beta verification fails closed for development, untimestamped or wrong bundles',async()=>{
  const {checkDistribution}=await import('../signing.mjs');
  const details=['Identifier=com.aethercode.prop-dragon','CodeDirectory v=20500 size=454 flags=0x10000(runtime) hashes=3+7 location=embedded',
    'Authority=Developer ID Application: Example (TEAM)','Timestamp=Dec 26, 2026 at 1:00:00 PM'].join('\n');
  checkDistribution(details);
  for(const bad of [details.replace('Developer ID Application','Apple Development'),details.replace('Timestamp','Signed Time'),
    details.replace('prop-dragon','prop-dragon.local'),details.replace('runtime','none')])
    assert.throws(()=>checkDistribution(bad));
});
