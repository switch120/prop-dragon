'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const fs=require('node:fs');

test('local packaging includes the Copper companion without account files',()=>{
  const files=require('../local-files.cjs');
  assert.equal(files.length,new Set(files).size);
  for(const file of files){
    assert.match(file,/^(?:perch\/)?[a-z-]+\.(?:cjs|js|html|css|webp|svg)$/);
    assert(fs.statSync(join(__dirname,'..',file)).isFile(),file);
  }
  for(const required of ['main.cjs','preload.cjs','companion.cjs','perch/preload.cjs','perch/index.html',
    'perch/perch.js','perch/perch.css','perch/idle.webp','perch/still.webp','perch/curious.webp','perch/rest.webp']){
    assert(files.includes(required),required);
  }
  for(const connected of ['auth.cjs','live.cjs','browser-login.cjs','session-store.cjs','installation.cjs','identity.json']){
    assert(!files.includes(connected),connected);
  }
});
