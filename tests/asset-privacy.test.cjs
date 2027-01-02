'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(require.resolve('../ui/asset-privacy.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const api={};
new Function('exports',code)(api);
const {projectLocation,studioLocation}=api;
test('Project location distinguishes a catalog record from a file backup',()=>{
  const record={entry:{},version:1},file={entry:{file:{}},version:1};
  assert.equal(projectLocation(record,true),'Catalog only in Cloud');
  assert.equal(projectLocation({...record,deviceFile:{}},true),'File on this device · Catalog in Cloud');
  assert.equal(projectLocation({...record,deviceFile:{}},false),'Private · On this device');
  assert.equal(projectLocation(record,false),'Private · Local catalog');
  assert.equal(projectLocation(file,true),'Private Cloud · Synced');
  assert.equal(projectLocation({...file,version:0},true),'On this device');
  assert.equal(projectLocation(file,false),'Private · On this device');
});
test('Conflicts and unsent edits override the previous Cloud version',()=>{
  const changed={entry:{file:{}},version:1,pending:{}};
  assert.match(projectLocation(changed,true),/Sync pending/);
  assert.match(projectLocation({...changed,paused:true},true),/paused/);
  assert.match(projectLocation({...changed,paused:true,conflict:{}},true),/Conflict/);
});
test('A local Studio take, a project import and a model attachment have different storage',()=>{
  assert.equal(studioLocation({id:'take'}),'This device only');
  assert.equal(studioLocation({id:'project-sound'}),'Studio copy · On this device');
  assert.match(studioLocation({id:'take',cloudAttachment:true}),/model history/);
});
