'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {getEventListeners}=require('node:events');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const {computed,signal}=require('@angular/core');
const foundation=require('../ui/foundation.ts');
const game={title:'Kindlefall',recipe:{...foundation.initial,mode:'survival',scenario:'kindle',count:4}};
const {outputText}=ts.transpileModule(readFileSync(join(__dirname,'../ui/foundation-panel.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}
});

// Exercise the panel's actual signals and event handler without starting the renderer.
function fixture(browser=true){
  const win=new EventTarget(),mod={},full=signal(false);
  const noop=()=>{},query=Object.assign(noop,{required:noop});
  let effect,cleanup;
  new Function('exports','require','window',outputText)(mod,name=>{
    if(name==='@angular/core')return {signal,computed,input:query,output:noop,viewChild:query,
      Component:noop,HostListener:noop,afterRenderEffect:noop,effect:fn=>{effect=fn;}};
    if(name==='./foundation')return foundation;
    return {};
  },win);
  const panel=new mod.FoundationPanel();
  const bench={desktop:{browser,api:browser?undefined:{}},full,connected:()=>true};
  panel.bench=()=>bench;
  panel.names=()=>[];panel.saved={emit:noop};panel.canvas=noop;panel.inventory=noop;
  panel.dialog=()=>({nativeElement:{showModal:noop,close:()=>panel.close()}});
  panel.forkGame(game);
  function expectGuard(active){
    cleanup?.();cleanup=undefined;
    effect(fn=>{cleanup=fn;});
    assert.equal(getEventListeners(win,'beforeunload').length,Number(active));
    const event=new Event('beforeunload',{cancelable:true});
    Object.defineProperty(event,'returnValue',{value:'',writable:true});
    win.dispatchEvent(event);
    assert.equal(event.defaultPrevented,active);
    assert.equal(event.returnValue,active?true:'');
  }
  return {panel,expectGuard,full};
}

test('Web only warns on exit for edited drafts, including name and prompt changes',()=>{
  const {panel,expectGuard}=fixture();
  expectGuard(false);
  panel.prompt.set('Private request');
  expectGuard(true);
  panel.prompt.set('   ');
  expectGuard(false);
  panel.name.set('New name');
  expectGuard(true);
  panel.name.set(game.title+' remix');
  expectGuard(false);
  panel.update({count:3});
  expectGuard(true);
  panel.replaceRecipe(panel.previous());
  expectGuard(false);
  panel.update({speed:7});
  let confirmed=false;
  panel.requestClose({showModal:()=>{confirmed=true;}});
  assert.ok(confirmed);
  expectGuard(true);
  panel.close();
  expectGuard(false);
});

test('full slots block new cloud forks, while saved projects and local forks remain editable',async()=>{
  const {panel,expectGuard,full}=fixture();
  let saves=0;
  panel.bench().saveBrief=async(key,rev,data)=>{saves++;return {...data,key,rev:'saved'};};
  panel.update({count:3});
  assert.equal(panel.cloudSlotsFull(),false);
  full.set(true);
  assert.equal(panel.cloudSlotsFull(),true);
  panel.save();
  assert.equal(saves,0);
  expectGuard(true);
  full.set(false);
  panel.save();
  expectGuard(true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(saves,1);
  assert.equal(panel.error(),'');
  full.set(true);
  assert.equal(panel.cloudSlotsFull(),false);
  expectGuard(false);
  panel.replaceRecipe(game.recipe);
  expectGuard(true);

  const desktop=fixture(false);
  desktop.full.set(true);
  desktop.panel.update({count:3});
  assert.equal(desktop.panel.cloudSlotsFull(),false);
  desktop.expectGuard(false);
});

test('only successfully applied requests stop warning about their text, even after saving or undoing',async()=>{
  const {panel,expectGuard}=fixture();
  panel.bench().saveBrief=async(key,rev,data)=>({...data,key,rev:'saved'});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  panel.prompt.set('3 log bundles');
  panel.ask(false);await tick();
  assert.equal(panel.recipe().count,3);
  expectGuard(true);
  panel.replaceRecipe(panel.previous());
  expectGuard(false);
  panel.ask(false);await tick();
  panel.save();await tick();
  expectGuard(false);
  panel.prompt.set('Try something unsupported');
  expectGuard(true);
  panel.ask(false);await tick();
  assert.ok(panel.error());
  expectGuard(true);
  let confirmed=false;
  panel.requestClose({showModal:()=>{confirmed=true;}});
  assert.ok(confirmed);
  panel.prompt.set('  3 log bundles  ');
  expectGuard(false);
  panel.prompt.set('5 log bundles');
  panel.update({speed:6});
  panel.save();await tick();
  assert.equal(panel.dirty(),false);
  expectGuard(true);
  panel.prompt.set('');
  expectGuard(false);
  panel.close();panel.forkGame(game);
  panel.prompt.set('3 log bundles');
  expectGuard(true);
});

test('local progress follows a saved Lantern fork across renames and is not shared with another fork',async()=>{
  const {panel}=fixture();
  panel.bench().saveBrief=async(key,rev,data)=>({...data,key,rev:'saved'});
  const trail={title:'Lantern Trail',recipe:{...foundation.initial,v:3,scenario:'trail'}};
  panel.close();panel.forkGame(trail);
  const key=panel.playKey();
  assert.match(key,/^pd-[0-9a-f-]{36}$/);
  panel.name.set('Old Ferry');
  panel.save();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.record().key,key);
  const saved=panel.record();
  panel.close();panel.forkGame(trail);
  assert.notEqual(panel.playKey(),key);
  panel.close();panel.show('Renamed Ferry',saved);
  assert.equal(panel.playKey(),key);
});
