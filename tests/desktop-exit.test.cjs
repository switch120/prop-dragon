'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
function methods(file,name){
  const src=fs.readFileSync(path.join(__dirname,'../ui/'+file+'.ts'),'utf8');
  const {outputText}=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}});
  const mod={};
  new Function('exports','require',outputText)(mod,key=>key==='@angular/core'?require(key):{});
  return mod[name].prototype;
}
test('sign-out checks foreground and queued models, giving unsafe writes priority',()=>{
  const {exitRisk}=methods('model-sync','CreationSync');
  const job=(x={})=>Object.fromEntries(Object.entries({draft:'none',unsafe:false,dirty:false,busy:false,applying:false,filesPending:false,conflict:false,...x}).map(([key,v])=>[key,()=>v]));
  const risk=(x,q=[])=>exitRisk.call({jobs:()=>new Map([['model',job(x)]]),queued:q.map(job)});
  assert.equal(risk({}),undefined);
  assert.equal(risk({dirty:true,draft:'saved'}),'waiting');
  assert.equal(risk({},[{dirty:true,draft:'saved'}]),'waiting');
  assert.equal(risk({dirty:true,draft:'saved'},[{dirty:true,unsafe:true,draft:'failed'}]),'model');
  assert.equal(risk({filesPending:true}),'model');
  assert.equal(risk({unsafe:true}),'unknown');
  assert.equal(risk({conflict:true}),'conflict');
  assert.equal(risk({busy:true}),'unknown');
});
test('both exit actions keep edits available for review and fall back if state is unavailable',async()=>{
  const {confirmExit}=methods('desktop','Desktop');
  for(const action of ['signOut','stop']){
    let seen,reviewed=0;
    const mock={hasAccount:true,api:{[action]:async v=>{seen=v;return {value:false}}},
      exitReview:()=>({flags:['profile'],review:()=>reviewed++})};
    await confirmExit.call(mock,action);
    assert.deepEqual(seen,['profile']);assert.equal(reviewed,1);
    mock.exitReview=()=>{throw Error('unavailable')};
    await confirmExit.call(mock,action);assert.equal(seen,undefined);assert.equal(reviewed,1);
  }
});
test('a successful sound save clears only that exact draft and editing it warns again',()=>{
  const {markSaved,hasUnsaved}=methods('add-sound','AddSound');
  const sound={},draft={name:'Take'},other={name:'Another take'};
  let drafts=[draft,other];
  const mock={rendered:new WeakMap([[sound,draft]]),saved:new WeakSet(),drafts:()=>drafts};
  markSaved.call(mock,sound);assert(hasUnsaved.call(mock));
  drafts=[draft];assert(!hasUnsaved.call(mock));
  drafts=[{...draft,name:'Updated'}];assert(hasUnsaved.call(mock));
});
