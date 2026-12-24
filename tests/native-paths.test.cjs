const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

test('native project lookup is limited to registered roots with no path fallback',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'private studio '));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const id='1234567890abcdef';
  const file=path.join(home,'projects.json');
  fs.writeFileSync(file,JSON.stringify({[id]:'/test/Sample Game'}));
  const inspect=()=>execFileSync(process.execPath,['-e',`
    const p=require('./dist/api/paths');
    const assert=require('node:assert/strict');
    assert.equal(p.gameRoot('${id}'),'/test/Sample Game');
    assert.deepEqual(p.nativeProjects(),['${id}']);
    assert.equal(p.jobs,require('node:path').join(process.env.PD_NATIVE_HOME,'jobs'));
    for(const name of ['../etc','__proto__','1234567890abcdee'])assert.throws(()=>p.gameRoot(name));
  `],{env:{PD_NATIVE_HOME:home},stdio:'pipe'});
  inspect();
  fs.writeFileSync(file,JSON.stringify({[id]:'../relative'}));
  assert.throws(inspect);
});
test('a native Godot recommendation identifies the Apple GPU',()=>{
 const {selection}=require('../dist/api/lod');
 assert.match(selection({adapter:'Apple M2 Pro',rows:[]}).recommendation,/native GPU/);
});
