'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const script=ts.transpileModule(readFileSync(join(__dirname,'../ui/game-save.ts'),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText;
const data={name:'Cloud Canyon',genre:'Adventure',description:'Canyon',platform:'',directions:'Move',
  foundation:{v:2,mode:'adventure',theme:'desert',seed:31,count:5,speed:5,seconds:45,fits:0,swaps:{pilot:'a'.repeat(64)}}};
const saved={key:'pd-1',rev:'new',...data};
function fixture(projects,opts={}){
  const calls=[],api={};
  const memberRequest=async request=>{
    calls.push(request.op);
    if(request.op==='saveProject'){
      if(opts.success)return {projects};
      throw Error(opts.error||'Failed to fetch');
    }
    if(opts.offline)throw Error('Offline');
    return {projects};
  };
  new Function('exports','require',script)(api,()=>({memberRequest}));
  const run=(rev='',brief=data)=>api.saveCloudGame('pd-1',rev,brief,()=>calls.length!==opts.switchAt);
  return {run,calls};
}
test('acknowledged game saves use one request and never replay a lost response',async()=>{
  const normal=fixture([saved],{success:true});
  await normal.run();
  assert.deepEqual(normal.calls,['saveProject']);
  for(const rev of ['','earlier']){
    const stored={...saved,foundation:Object.fromEntries(Object.entries(data.foundation).reverse())};
    const {run,calls}=fixture([stored],rev?{error:'Project changed. Reopen settings.'}:{});
    assert.equal((await run(rev)).projects[0].rev,'new');
    assert.deepEqual(calls,['saveProject','workspace']);
  }
});
test('a different design, personal artwork, or metadata must not replace this draft',async()=>{
  for(const change of [{name:'Other'},{platform:'Mac'},{directions:'Changed'},{description:'New'},
    {foundation:undefined},{foundation:{...data.foundation,seed:34}},{foundation:{...data.foundation,swaps:{pilot:'b'.repeat(64)}}}]){
    const {run,calls}=fixture([{...saved,...change}]);
    await assert.rejects(run('earlier'),/Project changed.*Godot ZIP.*compare/);
    assert.deepEqual(calls,['saveProject','workspace']);
  }
});
test('a reservation is confirmed only before artwork is attached',async()=>{
  const {foundation,...brief}=data;
  assert.equal((await fixture([{...brief,key:'pd-1',rev:'reserved'}]).run('',brief)).projects[0].rev,'reserved');
  await assert.rejects(fixture([saved]).run('',brief),/Project changed/);
});
test('a lost read, different project, or unchanged revision cannot confirm a save',async()=>{
  for(const f of [fixture([]),fixture([{...saved,key:'pd-2'}]),fixture([saved],{offline:true})]){
    await assert.rejects(f.run(),/couldn’t confirm.*preview open/);
    assert.deepEqual(f.calls,['saveProject','workspace']);
  }
  await assert.rejects(fixture([saved]).run('new'),/couldn’t confirm/);
  await assert.rejects(fixture([]).run('gone'),/Project changed/);
});
test('ignore obsolete responses, never read across accounts or obscure a plan limit',async()=>{
  for(const switchAt of [0,1,2]){
    const f=fixture([saved],{switchAt});
    await assert.rejects(f.run(),/workspace changed/);
    assert.equal(f.calls.length,switchAt);
  }
  const limit=fixture([saved],{error:'Project limit reached.'});
  await assert.rejects(limit.run(),/Project limit/);
  assert.deepEqual(limit.calls,['saveProject']);
});
