'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {getEventListeners}=require('node:events');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const {computed,signal,untracked}=require('@angular/core');
const foundation=require('../ui/foundation.ts');
const pieces={};
new Function('exports','require',ts.transpileModule(readFileSync(join(__dirname,'../ui/game-pieces.ts'),'utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText)(pieces,()=>foundation);
const advice={};
const adviceCode=ts.transpileModule(readFileSync(join(__dirname,'../ui/foundation-guidance.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText;
new Function('exports','require',adviceCode)(advice,()=>foundation);
const game={title:'Kindlefall',recipe:{...foundation.initial,mode:'survival',scenario:'kindle',count:4}};
const {outputText}=ts.transpileModule(readFileSync(join(__dirname,'../ui/foundation-panel.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}
});
const trailCode=ts.transpileModule(readFileSync(join(__dirname,'../ui/trail-route.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText;

// Exercise the panel's actual signals and event handler without starting the renderer.
function fixture(browser=true,artwork={}){
  const win=new EventTarget(),mod={},full=signal(false),owner=signal('alice');
  const route={},storage=Object.create({
    get length(){return Object.keys(this).length;},key(i){return Object.keys(this)[i];},
    getItem(key){return this[key]??null;},setItem(key,value){this[key]=value;},removeItem(key){delete this[key];}
  });
  new Function('exports','require','localStorage',trailCode)(route,()=>foundation,storage);
  const comparison={};
  new Function('exports','require','localStorage',ts.transpileModule(readFileSync(join(__dirname,'../ui/game-change.ts'),'utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText)(comparison,()=>foundation,storage);
  const drafts={};
  new Function('exports','require','localStorage',ts.transpileModule(readFileSync(join(__dirname,'../ui/game-drafts.ts'),'utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText)(drafts,()=>foundation,storage);
  const noop=()=>{},query=Object.assign(noop,{required:noop});
  let effect,cleanup;
  new Function('exports','require','window',outputText)(mod,name=>{
    if(name==='@angular/core')return {signal,computed,untracked,input:query,output:noop,viewChild:query,
      Component:noop,HostListener:noop,afterRenderEffect:noop,effect:fn=>{effect=fn;}};
    if(name==='./foundation-guidance')return advice;
    if(name==='./foundation')return foundation;
    if(name==='./game-drafts')return drafts;
    if(name==='./game-change')return comparison;
    if(name==='./game-pieces')return pieces;
    if(name==='./piece-library')return artwork;
    if(name==='./piece-fit')return {prepareFits:async()=>({})};
    if(name==='./game-kits')return {gameKits:[game]};
    if(name==='./trail-route')return route;
    if(name==='./pilot')return {account:()=>({memberId:owner()})};
    return {};
  },win);
  const panel=new mod.FoundationPanel();
  const bench={desktop:{browser,api:browser?undefined:{}},full,projectListState:()=>'ready',connected:()=>true};
  panel.bench=()=>bench;
  panel.names=()=>[];panel.saved={emit:noop};panel.opened={emit:noop};panel.canvas=noop;panel.inventory=noop;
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
  return {panel,expectGuard,full,route,storage,comparison,drafts,owner};
}

test('the same scene survives style changes but a layout edit starts a new game',()=>{
  const {panel,expectGuard}=fixture();
  const scene=panel.scene();
  panel.update({pixel:true});
  assert.equal(panel.scene(),scene);
  assert.equal(panel.recipe().pixel,true);
  panel.replaceRecipe(panel.previous());
  assert.equal(panel.scene(),scene);
  panel.update({pixel:true});
  expectGuard(true);
  panel.update({pixel:false});
  expectGuard(false);
  panel.update({pixel:false});
  assert.equal(panel.previous().pixel,true);
  panel.update({seed:scene.seed+1});
  assert.notEqual(panel.scene(),scene);
});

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

test('a new Foundation preview cannot save over the free project even outside Community',()=>{
  const {panel,full}=fixture();
  let saves=0;
  panel.bench().saveBrief=()=>{saves++;};
  panel.show('Second game');
  full.set(true);
  assert.equal(panel.cloudSlotsFull(),true);
  panel.save();
  assert.equal(saves,0);
  panel.show('Local game',undefined,undefined,undefined,true);
  assert.equal(panel.cloudSlotsFull(),false);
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
  assert.match(panel.note().text,/No change/);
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
  const opened=[];
  panel.opened={emit:key=>opened.push(key)};
  panel.close();panel.show('Renamed Ferry',saved);
  assert.equal(panel.playKey(),key);
  assert.deepEqual(opened,[key]);
});

test('closing a Lantern draft discards unsaved progress and saving transfers just the current layout',async()=>{
  const {panel,route,storage}=fixture();
  panel.bench().saveBrief=async(key,rev,data)=>({...data,key,rev:'saved'});
  const trail={title:'Lantern Trail',recipe:{...foundation.initial,v:3,scenario:'trail'}};
  const play=()=>{
    const run=new route.TrailRun(panel.recipe());
    panel.trail().restore(run);
    return run;
  };
  panel.close();panel.forkGame(trail);
  const abandoned=play();abandoned.flags=1;panel.trail().checkpoint(abandoned);
  panel.close();
  assert.deepEqual(Object.keys(storage),[]);
  panel.forkGame(trail);
  const draft=play();draft.flags=2;panel.trail().checkpoint(draft);
  panel.update({seed:2});
  const edited=play();edited.flags=4;panel.trail().checkpoint(edited);
  assert.deepEqual(Object.keys(storage),[]);
  panel.save();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.error(),'');
  assert.equal(Object.keys(storage).filter(key=>key.startsWith('pd-trail-v3:')).length,1);
  const row=panel.record();
  panel.close();panel.show('Renamed',row);
  const resumed=play();assert.equal(resumed.flags,4);
  resumed.flags=5;panel.trail().checkpoint(resumed);
  panel.update({seed:3});
  const discarded=play();discarded.flags=1;panel.trail().checkpoint(discarded);
  panel.close();panel.show('Renamed',row);
  assert.equal(play().flags,5);
  assert.equal(Object.keys(storage).filter(key=>key.startsWith('pd-trail-v3:')).length,1);
});

test('project deletion clears all its Lantern layouts while keeping the shelf, other projects and other owners',()=>{
  const {route,storage}=fixture();
  const prefix='pd-trail-v3:';
  const key=(owner,project,seed)=>prefix+JSON.stringify([JSON.stringify([owner,project]),{seed}]);
  const keep=[prefix+JSON.stringify(['shelf:"alice"',{seed:1}]),key('alice','pd-10',1),key('bob','pd-1',1),'pd.local.projects'];
  for(const k of [...keep,key('alice','pd-1',1),key('alice','pd-1',2),key('alice','pd-2',1)])storage.setItem(k,'{}');
  route.purgeTrailCheckpoints('alice',['pd-1','pd-2']);
  assert.deepEqual(Object.keys(storage),keep);
});

test('a failed fork save keeps progress in memory and cannot disturb an existing Community checkpoint',async()=>{
  const {panel,route,storage}=fixture();
  const recipe={...foundation.initial,v:3,scenario:'trail'};
  const shelfKey='pd-trail-v3:'+JSON.stringify(['shelf:"alice"',route.trailState(recipe)]);
  storage.setItem(shelfKey,JSON.stringify({flags:6,crossed:true,tide:2}));
  panel.bench().saveBrief=async()=>{throw Error('Offline');};
  panel.close();panel.forkGame({title:'Lantern Trail',recipe});
  const draft=new route.TrailRun(recipe);
  panel.trail().restore(draft);
  assert.equal(draft.flags,0);
  draft.flags=3;panel.trail().checkpoint(draft);
  panel.save();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.error(),'Offline');
  const retry=new route.TrailRun(recipe);
  panel.trail().restore(retry);assert.equal(retry.flags,3);
  panel.close();
  assert.deepEqual(Object.keys(storage),[shelfKey]);
  const example=new route.TrailRun(recipe);
  new route.TrailProgress('alice',undefined,recipe).restore(example);
  assert.deepEqual(example.checkpoint(),{flags:6,crossed:true,tide:2});
});

test('asset comparisons are reversible, independent and keep the same choice stable',()=>{
  const {panel,expectGuard}=fixture();
  panel.show('');
  const before=panel.scene();
  assert.deepEqual(panel.choices().map(row=>row.map(a=>a.model)),[['Scout','Rover'],['Pine','Tower'],['Crystal','Relic']]);
  panel.selectAsset(0,false);
  assert.equal(panel.scene(),before);
  assert.equal(panel.previous(),null);
  expectGuard(false);
  panel.selectAsset(0,true);
  assert.notEqual(panel.scene(),before);
  assert.equal(panel.previous(),before);
  expectGuard(true);
  panel.selectAsset(1,true);
  panel.selectAsset(0,false);
  assert.deepEqual(panel.slots().map(a=>a.model),['Scout','Tower','Crystal']);
  panel.selectAsset(1,false);
  expectGuard(false);
  panel.tips.set(true);
  panel.forkGame(game);
  assert.equal(panel.tips(),false);
  assert(panel.choices().every(options=>options.length===1));
  panel.selectAsset(0,true);
  assert.equal(panel.recipe().fits,0);
  panel.show('Private',undefined,undefined,{spec:{title:'My pilot'}});
  panel.selectAsset(0,true);
  assert.equal(panel.recipe().fits,0);
  panel.selectAsset(2,true);
  assert.equal(panel.recipe().fits,4);
});

test('failed saves retain the chosen assets and warn before closing until a retry succeeds',async()=>{
  const {panel,expectGuard}=fixture();
  panel.show('Try again');
  panel.selectAsset(0,true);
  panel.bench().saveBrief=async()=>{throw Error('Saving interrupted')};
  panel.save();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.error(),'Saving interrupted');
  assert.equal(panel.record(),undefined);
  assert.equal(panel.slots()[0].model,'Rover');
  expectGuard(true);
  panel.bench().saveBrief=async(key,rev,data)=>({...data,key,rev:'saved'});
  panel.save();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.record().foundation.fits,1);
  assert.equal(panel.error(),'');
  expectGuard(false);
});

test('artwork transfer and game save failures explain what reached the project, including a stale revision',async()=>{
  const art={storePieces:async()=>{throw Error('Offline');}};
  const {panel,expectGuard}=fixture(true,art);
  panel.activeFiles=()=>null;
  panel.bench().syncAvailable=()=>true;
  let revision=0,attempts=0,failure='';
  panel.bench().saveBrief=async(key,rev,data)=>{
    attempts++;
    assert.equal(rev,revision?String(revision):'');
    if(failure)throw Error(failure);
    return {...data,key,rev:String(++revision)};
  };
  const save=async()=>{panel.save();await new Promise(resolve=>setImmediate(resolve));};
  const moth='a'.repeat(64),finch='b'.repeat(64);
  panel.show('Test flight');
  panel.pieceMap.set(new Map([[moth,{file:{name:'Moth.png'}}],[finch,{file:{name:'Finch.png'}}]]));
  panel.update({swaps:{pilot:moth}});
  await save();
  assert.equal(attempts,1); // reserved a private project only
  assert.match(panel.error(),/Artwork transfer incomplete/);
  assert.doesNotMatch(panel.error(),/already in/);
  expectGuard(true);
  art.storePieces=async()=>{};
  failure='Temporarily unavailable.';
  await save();
  assert.match(panel.error(),/Moth.png.*already in.*private project.*game design.*retry Save changes/i);
  assert.equal(panel.record().foundation,undefined);
  failure='';
  await save();
  assert.equal(panel.record().foundation.swaps.pilot,moth);
  panel.update({swaps:{pilot:finch}});
  failure='Temporarily unavailable.';
  await save();
  assert.match(panel.error(),/Finch.png.*already in.*private project.*Moth.png.*retry Save changes/i);
  assert.equal(panel.record().foundation.swaps.pilot,moth);
  assert.equal(panel.recipe().swaps.pilot,finch);
  expectGuard(true);
  failure='Project changed. Reopen settings.';
  await save();
  assert.match(panel.error(),/Finch.png.*already in.*Project changed.*Download Godot ZIP.*reopen/i);
  assert.doesNotMatch(panel.error(),/retry Save changes/i);
  assert.equal(panel.record().rev,'2');
  expectGuard(true);
});

test('partial requests preserve the current run and Undo until explicitly accepted',async()=>{
  const {panel}=fixture();
  const ask=async()=>{
    panel.editPrompt('Add a boss and 3 log bundles');
    panel.ask(false);
    await new Promise(resolve=>setImmediate(resolve));
  };
  panel.update({pixel:true});
  const before=panel.recipe(),old=panel.previous(),scene=panel.scene();
  await ask();
  assert.ok(panel.note().proposal);
  assert.equal(panel.recipe(),before);
  assert.equal(panel.previous(),old);
  assert.equal(panel.scene(),scene);
  assert.ok(panel.unappliedPrompt());
  panel.note.set(null);
  panel.confirmPartial();
  assert.equal(panel.recipe(),before);
  await ask();
  panel.editPrompt('Something else');
  panel.confirmPartial();
  assert.equal(panel.recipe(),before);
  await ask();
  panel.update({speed:7});
  panel.confirmPartial();
  assert.equal(panel.recipe().count,4);
  const last=panel.recipe();
  await ask();
  panel.confirmPartial();
  assert.deepEqual(panel.recipe(),{...last,count:3});
  assert.equal(panel.previous(),last);
  assert.equal(panel.reflection(),'');
  panel.tips.set(true);
  assert.match(panel.reflection(),/4 → 3 log bundles.*stay warm/);
  panel.replaceRecipe(last,false);
  assert.equal(panel.reflection(),'');
});

test('private swaps validate as scoped content references and stock fits restore just one role',()=>{
  const {validRecipe}=require('../infra/starter/workspace.cjs');
  const {valid,initial,localEdit}=foundation;
  const hash='a'.repeat(64),other='b'.repeat(64);
  const next=pieces.assign(pieces.assign(initial,'pilot',hash),'objective',other);
  assert.equal(initial.swaps,undefined);
  for(const check of [valid,validRecipe]){
    assert.ok(check(next));
    for(const swaps of [{},{pilot:'http://invalid'},{pilot:hash.toUpperCase()},{secret:hash},{pilot:{hash}}])
      assert.ok(!check({...next,swaps}));
    assert.ok(!check({...next,mode:'shooter'}));
  }
  const fitted=localEdit(next,'Fit Rover');
  assert.equal(fitted.fits,1);
  assert.deepEqual(fitted.swaps,{objective:other});
  assert.deepEqual(next.swaps,{pilot:hash,objective:other});
  assert.deepEqual(pieces.assign(fitted,'objective'),{...initial,fits:1});
  assert.ok(!pieces.compatible({...initial,mode:'shooter'},0,false));
  assert.ok(!pieces.compatible({...initial,mode:'platform'},1,true));
  assert.ok(pieces.compatible(game.recipe,0,false));
  assert.ok(!pieces.compatible(game.recipe,0,true));
});

test('free artwork requests resolve roles and names, leaving ambiguity and extra effects to the artist',()=>{
  const {initial}=foundation;
  const art={name:'Lantern-Moth.png',model:false},mesh={name:'Clay Fox',model:true};
  const pick=(s,items=[art,mesh])=>pieces.matchPiece(initial,s,items);
  assert.equal(pick('Use my Lantern Moth as the goal').index,2);
  assert.equal(pick('replace the player with my Clay Fox').choice,mesh);
  assert.equal(pick('Use my drawing as the hero').choice,art);
  assert.equal(pick('Use my newly created asset in a game',[art]).index,-1);
  assert.equal(pick('Use the asset I just created',[art]).choice,art);
  assert.equal(pick('Make my Lantern-Moth glow like a lantern'),undefined);
  assert.equal(pick('Give Lantern-Moth a soft golden glow around its wings.'),undefined);
  assert.equal(pick('Use my Lantern-Moth drawing as a glowing player.').index,0);
  assert.equal(pick('Use my Lantern-Moth drawing as a glowing player.').partial,true);
  assert.equal(pick('Use my Lantern Moth as hero',[art,{...art}]).choice,undefined);
  assert.equal(pick('Use my picture as hero and make it glow').partial,true);
  assert.equal(pick('Use my Lantern Moth picture as hero and make it glow').choice,art);
  assert.equal(pick('Use my Lantern Moth picture as hero').partial,false);
  assert.equal(pick('Use my asset as hero').choice,undefined);
  assert.equal(pick('Do not use my drawing as the player'),undefined);
  assert.equal(pick('Fit Rover'),undefined);
});

test('Swap artwork requests portable GLB bytes only on Desktop',async()=>{
  const lib={},requests=[];
  const memberRequest=async request=>{
    requests.push(request);
    if(request.op==='library')return {items:[{key:'original',title:'Lantern'}]};
    return {key:'original',name:'Lantern.glb',bytes:Buffer.from('glTF').toString('base64')};
  };
  new Function('exports','require',ts.transpileModule(readFileSync(join(__dirname,'../ui/piece-library.ts'),'utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText)(lib,name=>name==='./foundation'?foundation:{ProjectFiles:{},memberRequest});
  for(const desktop of [true,false]){
    const [source]=await lib.creations(desktop);
    const file=await source.load();
    assert.equal(file.name,'Lantern.glb');
    assert.equal(await file.text(),'glTF');
    assert.deepEqual(requests.pop(),desktop?{op:'creation',key:'original',portable:true}:{op:'creation',key:'original'});
    assert.deepEqual(requests.pop(),{op:'library'});
  }
});

test('opening the viewer with the inspector shares one read and keeps the welcome card local',async()=>{
  const lib={},hash='f'.repeat(64),recipe=pieces.assign(foundation.initial,'pilot',hash);
  let reads=0,downloads=0;
  class ProjectFiles{
    rows(){return new Map();}
    async cached(){}
    async browse(){reads++;return new Map([[hash,{}]]);}
    async file(){downloads++;return new File(['saved file'],'Lantern.glb');}
    close(){}
  }
  new Function('exports','require',ts.transpileModule(readFileSync(join(__dirname,'../ui/piece-library.ts'),'utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
  }).outputText)(lib,name=>name==='./foundation'?foundation:{ProjectFiles,prepare:async file=>file,fingerprint:async()=>hash});
  const row={key:'cloud-game',rev:'1'};
  const read=(owner='artist',card=false)=>lib.restorePieces(owner,row,recipe,card);
  assert.deepEqual(await read('artist',true),{});
  assert.equal(reads,0);
  const [first,second]=await Promise.all([read(),read()]);
  assert.equal(first,second);
  assert.equal(first.pilot.name,'Lantern');
  assert.equal(reads,1);
  assert.equal(downloads,1);
  await Promise.all([read(),read('another')]);
  assert.equal(reads,3);
  assert.equal(downloads,3);
});

test('local Copper never searches cloud storage or downloads a remote library match',async()=>{
  const {panel}=fixture();
  const request='Use my Lantern Moth as the goal';
  let opened=0,reads=0,downloads=0;
  panel.picker=()=>({nativeElement:{showModal:()=>opened++}});
  panel.loaded=true;
  panel.onlineSources=async()=>{reads++;};
  const remote={name:'Lantern-Moth',model:false,origin:'My Creations',remote:true,load:async()=>{downloads++;}};
  assert.equal(await panel.copperPiece(request,foundation.initial),true);
  assert.equal(opened,1);
  assert.match(panel.hint(),/on this device/);
  panel.sources.set([remote]);
  assert.equal(await panel.copperPiece(request,foundation.initial),true);
  assert.equal(opened,2);
  assert.match(panel.hint(),/download/);
  assert.equal(panel.target(),2);
  assert.equal(reads,0);
  assert.equal(downloads,0);
});

test('a local copy wins over the same remote digest without losing partial-change review',async()=>{
  const {panel}=fixture();
  panel.loaded=true;
  const hash='a'.repeat(64);
  const art={name:'Lantern-Moth',model:false,origin:'Cloud',hash,remote:true,load:async()=>assert.fail('unexpected download')};
  const file={name:'Lantern-Moth.png'};
  panel.sources.set([art]);
  panel.addSources([{...art,origin:'On this device',remote:false,load:async()=>file}]);
  assert.equal(panel.sources().length,1);
  const applied=[];
  panel.applyFile=async(...args)=>{applied.push(args);};
  const request='Use my Lantern-Moth drawing as a glowing player.';
  assert.equal(await panel.copperPiece(request,foundation.initial),true);
  assert.deepEqual(applied,[[file,0,request,true]]);
});

test('copy takes the current design to a unique project, leaves the source intact and observes cloud capacity',async()=>{
  const {panel,full,expectGuard}=fixture();
  const source={key:'pd-old',rev:'first',name:'Orchard',foundation:{...foundation.initial,seed:47294}};
  const calls=[];
  panel.names=()=>['Orchard','Orchard copy'];
  panel.bench().saveBrief=async(key,rev,data,local)=>{
    calls.push({key,rev,local});
    return {...data,key,rev:'rev-'+calls.length};
  };
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  panel.show(source.name,source);await new Promise(resolve=>setImmediate(resolve));
  panel.update({theme:'snow',count:8,pixel:true});
  const modal={showModal(){},close(){}};
  panel.startCopy(modal,{select(){}});
  assert.equal(panel.copyName(),'Orchard copy 2');
  for(const bad of ['   ',' ORCHARD ','orchard COPY','x'.repeat(65)]){
    panel.copyName.set(bad);panel.confirmCopy(modal);
  }
  panel.copyName.set(' Snow ');
  full.set(true);panel.confirmCopy(modal);await tick();
  assert.equal(calls.length,0);assert.equal(panel.record(),source);expectGuard(true);
  full.set(false);panel.confirmCopy(modal);panel.confirmCopy(modal);await tick();
  assert.equal(calls.length,1);assert.equal(calls[0].rev,'');assert.notEqual(calls[0].key,source.key);
  assert.deepEqual(panel.record().foundation,{...source.foundation,theme:'snow',count:8,pixel:true});
  assert.equal(panel.name(),'Snow');assert.equal(source.foundation.theme,'forest');expectGuard(false);
  assert.match(panel.lastEdit(),/Copy .*Pine valley → Frost peak.*Modern → 8-bit.*Objectives 5 → 8/);
  full.set(true);panel.update({theme:'dusk'});panel.save();await tick();
  assert.deepEqual(calls[1],{key:calls[0].key,rev:'rev-1',local:false});
  assert.match(panel.lastEdit(),/Last edit .*Frost peak → Violet dusk/);
});

test('a failed copy keeps the draft and a reserved artwork project can retry in its own slot',async()=>{
  const art={storePieces:async()=>{throw Error('Offline');}};
  const {panel,expectGuard,full}=fixture(true,art);
  const source={key:'pd-old',rev:'first',name:'Orchard',foundation:foundation.initial};
  panel.activeFiles=()=>null;
  panel.bench().syncAvailable=()=>true;
  panel.show(source.name,source);await new Promise(resolve=>setImmediate(resolve));
  panel.copyName.set('Snow');
  const copy=async()=>{panel.save(true);await new Promise(resolve=>setImmediate(resolve));};
  panel.update({theme:'snow'});
  panel.bench().saveBrief=async()=>{throw Error('Project limit reached');};
  await copy();
  assert.equal(panel.record(),source);assert.equal(panel.name(),'Orchard');expectGuard(true);
  const hash='a'.repeat(64);
  panel.pieceMap.set(new Map([[hash,{file:{name:'Moth.png'}}]]));
  panel.update({swaps:{pilot:hash}});
  const calls=[];
  panel.bench().saveBrief=async(key,rev,data)=>{
    calls.push([key,rev]);full.set(true);
    return {...data,key,rev:'new-'+calls.length};
  };
  await copy();
  assert.match(panel.error(),/transfer incomplete/);
  assert.equal(panel.name(),'Snow');assert.notEqual(panel.record().key,source.key);
  assert.equal(panel.record().foundation,undefined);expectGuard(true);
  let stored;
  art.storePieces=async(owner,key)=>{stored=key;};
  panel.save();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[[stored,''],[stored,'new-1']]);
  assert.equal(panel.record().foundation.swaps.pilot,hash);expectGuard(false);
});

test('last design comparison uses a real baseline and is isolated by owner, project and revision',async()=>{
  const {panel,comparison}=fixture();
  panel.bench().saveBrief=async(key,rev,data)=>({...data,key,rev:'saved'});
  panel.show('First');
  panel.update({theme:'desert',count:8});
  panel.save();await new Promise(resolve=>setImmediate(resolve));
  const row=panel.record();
  assert.match(panel.lastEdit(),/From starter .*Pine valley → Copper canyon.*Objectives 5 → 8/);
  assert.equal(comparison.savedComparison('alice',row),panel.lastEdit());
  assert.equal(comparison.savedComparison('bob',row),'');
  assert.equal(comparison.savedComparison('alice',{...row,rev:'other'}),'');
  assert.equal(comparison.savedComparison('alice',{...row,key:'other'}),'');
  comparison.clearComparisons('alice',[row.key]);
  assert.equal(comparison.savedComparison('alice',row),'');
});

test('a local copy uses no cloud slot and copies no trail checkpoint from the original',async()=>{
  const {panel,full,route}=fixture(false);
  const recipe={...foundation.initial,scenario:'trail',v:3,fits:7};
  panel.show('Trail',{name:'Trail',key:'pd-old',rev:'old',foundation:recipe,local:true});
  full.set(true);
  panel.bench().saveBrief=async(key,rev,data,local)=>{
    assert.equal(local,true);assert.equal(rev,'');assert.notEqual(key,'pd-old');
    return {...data,key,rev:'copy',local};
  };
  await new Promise(resolve=>setImmediate(resolve));
  const before=panel.trail(),run=new route.TrailRun(recipe);
  run.flags=3;before.checkpoint(run);
  panel.copyName.set('New trail');panel.save(true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.record().name,'New trail');
  assert.notEqual(panel.trail(),before);
  const next=new route.TrailRun(recipe);
  panel.trail().restore(next);assert.equal(next.flags,0);
  before.restore(next);assert.equal(next.flags,3);
});

test('retrying an unconfirmed game copy keeps its original key and protects the source',async()=>{
  const {panel,expectGuard}=fixture();
  const source={key:'pd-old',rev:'first',name:'Orchard',foundation:foundation.initial};
  panel.show(source.name,source);await new Promise(resolve=>setImmediate(resolve));
  const keys=[];
  panel.bench().saveBrief=async(key,rev,data)=>{
    keys.push(key);
    assert.equal(rev,'');
    if(keys.length===1)throw Error('We couldn’t confirm this save.');
    return {...data,key,rev:'saved'};
  };
  panel.copyName.set('Lake');
  panel.save(true);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(panel.record(),source);
  panel.save(true);await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(keys,[panel.record().key,panel.record().key]);
  assert.notEqual(keys[0],source.key);
  assert.equal(source.name,'Orchard');
  expectGuard(false);
});

test('switching types restores each layout without consuming Undo',()=>{
  const {panel}=fixture();
  panel.show('Valley');
  panel.update({count:8,seed:95927,theme:'dusk'});
  const first=panel.recipe();
  panel.changeMode('survival');
  panel.update({pixel:true});
  const second=panel.recipe();
  panel.changeMode('adventure');
  assert.deepEqual(panel.recipe(),first);
  assert.deepEqual(panel.previous(),second);
  panel.changeMode('survival');
  assert.deepEqual(panel.recipe(),second);
  panel.close();panel.show('Different game');
  panel.changeMode('survival');
  assert.deepEqual(panel.recipe(),game.recipe);
});

test('one member can set aside two independent designs and discard one without disturbing the other',()=>{
  const {panel,drafts,storage}=fixture();
  panel.show('A');panel.update({count:8});panel.park();
  const [a]=drafts.loadDrafts('alice');
  panel.show('B');panel.update({theme:'dusk'});panel.editPrompt('Private question');
  panel.checkpoint();
  assert.equal(panel.canPark(),false);
  assert.equal(JSON.stringify(storage).includes('Private question'),false);
  assert.equal(drafts.loadDrafts('alice').length,2);
  assert.equal(drafts.loadDrafts('bob').length,0);
  panel.close();panel.resumeDraft(a.id);
  assert.equal(panel.recipe().count,8);
  assert.equal(panel.name(),'A');
  assert.equal(panel.unsaved(),true);
  panel.discardDraft({close(){}});
  assert.deepEqual(drafts.loadDrafts('alice').map(x=>x.name),['B']);
  assert.match(panel.feedback(),/A discarded/);
});

test('device draft expiry, invalid data, artwork swaps and storage failures are handled safely',()=>{
  const {panel,drafts,storage}=fixture();
  panel.show('A');panel.park();
  const [a]=drafts.loadDrafts('alice');
  const key=storage.key(0);
  assert.equal(drafts.storeDraft('alice',{...a,recipe:{...a.recipe,swaps:{pilot:'a'.repeat(64)}}}),false);
  storage.setItem(key,JSON.stringify({...a,updated:Date.now()-7*86400000}));
  assert.equal(drafts.loadDrafts('alice').length,0);
  storage.setItem(key,'{');
  assert.equal(drafts.loadDrafts('alice').length,0);
  storage.setItem=()=>{throw Error('Quota exceeded')};
  panel.show('B');panel.park();
  assert.equal(panel.open(),true);
  assert.equal(panel.storageFailed(),true);
  panel.discardDraft({close(){}});
  assert.equal(panel.open(),false);
});

const savedAdventure={key:'pd-original',rev:'first',name:'Orchard',foundation:foundation.initial};
async function parkedAdventure(){
  const f=fixture(),{panel,drafts}=f;
  panel.bench().projects=signal([savedAdventure]);
  panel.show(savedAdventure.name,savedAdventure);
  await new Promise(resolve=>setImmediate(resolve));
  panel.update({fits:5});
  assert.match(panel.pending(),/Scout → Rover.*Crystal → Relic/);
  panel.update({fits:4});
  assert.equal(panel.pending(),'Crystal → Relic');
  assert.equal(panel.objectives(),'Number to collect');
  assert.equal(pieces.label(panel.recipe(),2),'Collectible');
  panel.park();
  const [entry]=drafts.loadDrafts('alice');
  assert.deepEqual(entry.source,{key:'pd-original',rev:'first'});
  assert.deepEqual(panel.editedDraft(savedAdventure),{id:entry.id,diff:'Crystal → Relic'});
  return {...f,entry};
}

test('an edited game can update at capacity only after confirmation, against its own revision',async()=>{
  const {panel,drafts,entry,full}=await parkedAdventure();
  full.set(true);
  const writes=[];
  panel.bench().saveBrief=async(key,rev,data)=>{
    writes.push({key,rev});
    return {...data,key,rev:'next'};
  };
  panel.resumeDraft(entry.id);
  assert.ok(panel.copyBlocked());
  assert.equal(panel.cloudSlotsFull(),false);
  const dialog={showModal(){this.shown=true;},close(){}};
  panel.save();
  panel.requestSave(dialog);
  assert.ok(dialog.shown);
  assert.equal(writes.length,0);
  panel.confirmUpdate(dialog);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(writes,[{key:'pd-original',rev:'first'}]);
  assert.equal(panel.pending(),'');
  assert.match(panel.lastEdit(),/Crystal → Relic/);
  assert.equal(drafts.loadDrafts('alice').length,0);
});

test('a changed project blocks a pending confirmation and re-parking preserves the old revision',async()=>{
  const {panel,drafts,entry}=await parkedAdventure();
  const modal={showModal(){},close(){}};
  const writes=[];
  panel.bench().saveBrief=async(key,rev,data)=>{writes.push({key,rev});return {...data,key,rev:'copy'};};
  panel.resumeDraft(entry.id);
  panel.requestSave(modal);
  panel.bench().projects.set([{...savedAdventure,rev:'other',foundation:{...foundation.initial,speed:7}}]);
  panel.confirmUpdate(modal);
  panel.park();
  assert.equal(drafts.loadDrafts('alice')[0].source.rev,'first');
  panel.resumeDraft(entry.id);
  assert.equal(panel.stale(),true);
  assert.match(panel.pending(),/Speed 7 → 5.*Crystal → Relic/);
  panel.confirmUpdate(modal);
  assert.equal(writes.length,0);
  panel.startCopy(modal,{select(){}});
  panel.confirmCopy(modal);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(writes.length,1);
  assert.notEqual(writes[0].key,savedAdventure.key);
  assert.equal(writes[0].rev,'');
  assert.equal(panel.stale(),false);
});

test('a project title, another storage location or a second member never reconnect a draft',async()=>{
  const {panel,drafts,entry,owner}=await parkedAdventure();
  owner.set('bob');
  panel.resumeDraft(entry.id);
  assert.equal(panel.open(),false);
  owner.set('alice');
  panel.bench().projects.set([{...savedAdventure,key:'pd-other'},{...savedAdventure,local:true}]);
  panel.resumeDraft(entry.id);
  assert.equal(panel.record(),undefined);
  assert.equal(panel.stale(),true);
  panel.close();
  drafts.storeDraft('alice',{...entry,source:undefined});
  panel.bench().projects.set([savedAdventure]);
  panel.resumeDraft(entry.id);
  assert.equal(panel.record(),undefined);
});

test('the ZIP receipt identifies the exported design even after later edits',async()=>{
  const {panel}=fixture();
  panel.show(savedAdventure.name,savedAdventure);
  await new Promise(resolve=>setImmediate(resolve));
  const saved=panel.zipDetails(panel.name(),panel.recipe());
  assert.deepEqual(saved,{title:'Orchard',source:'Saved design',palette:'Pine valley',original:''});
  panel.update({theme:'dusk'});
  const preview=panel.zipDetails(panel.name(),panel.recipe());
  assert.deepEqual(preview,{title:'Orchard',source:'Unsaved preview',palette:'Violet dusk',original:'Pine valley'});
  panel.zipReceipt.set({...preview,file:'Orchard-Godot.zip'});
  panel.update({theme:'snow'});
  assert.equal(panel.zipReceipt(),null);
  assert.equal(preview.palette,'Violet dusk');
  assert.equal(panel.record(),savedAdventure);
});

test('the copy dialog can export the live preview without creating or renaming a project',async()=>{
  const {panel,full}=fixture();
  panel.show(savedAdventure.name,savedAdventure);
  await new Promise(resolve=>setImmediate(resolve));
  panel.update({theme:'dusk'});
  panel.copyName.set('Orchard');
  full.set(true);
  const actions=[];
  panel.zipButton=()=>({nativeElement:{focus:()=>actions.push('focus')}});
  panel.download=()=>actions.push('download');
  panel.save=()=>assert.fail('unexpected write');
  const dialog={close:()=>actions.push('close')};
  panel.busy.set(true);
  panel.exportInstead(dialog);
  assert.deepEqual(actions,[]);
  panel.busy.set(false);
  panel.exportInstead(dialog);
  assert.deepEqual(actions,['close','focus','download']);
  assert.equal(panel.record(),savedAdventure);
  assert.equal(panel.recipe().theme,'dusk');
  assert.equal(panel.dirty(),true);
});
