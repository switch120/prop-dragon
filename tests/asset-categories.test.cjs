'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {assetCategory,categoryCounts,categoryKey,readCategories,saveCategories,suggestedCategory,tagCounts,
  categoryName,cleanCategory,classify,scanGroups}=require('../ui/asset-categories.ts');
const asset={id:'a',kind:'model',name:'Beacon',path:'assets/field/beacon.glb',uses:[]};

test('categories recognize model names, tags, folders and weapon scripts without guessing from generic folder names',()=>{
  assert.equal(assetCategory(asset),'Props');
  assert.equal(assetCategory({...asset,indirect:['game/weapon_finish.gd'],tags:['Prop','Textured']}),'Weapons');
  assert.equal(assetCategory({...asset,name:'Relay Knife'}),'Weapons');
  assert.equal(assetCategory({...asset,path:'res://weapons/props/item.glb'}),'Weapons');
  assert.equal(assetCategory({...asset,path:'assets/infected/office.glb'}),'Characters');
  assert.equal(assetCategory({...asset,path:'art\\Vehicles\\pair.glb'}),'Vehicles');
  assert.equal(assetCategory({...asset,tags:['Animated','Creature']}),'Creatures');
  assert.equal(assetCategory({...asset,name:'ParticleBurst'}),'Effects');
  assert.equal(assetCategory({...asset,name:'Stage',tags:['Map']}),'Maps');
  assert.equal(assetCategory({...asset,name:'Signal Towerstairs'}),'Scenery');
  assert.equal(assetCategory({...asset,path:'worlds/valley.glb'}),'Maps');
  assert.equal(assetCategory({...asset,name:'Gunshot',kind:'sound'}),'Sounds');
  assert.equal(assetCategory({...asset,kind:'scene'}),'Scenes');
  assert.equal(assetCategory({...asset,kind:'procedural'}),'Scripts');
});
test('a project scan groups repeated families and the genre helps interpret sparse libraries',()=>{
  const crop={...asset,name:'Corn',path:'corn.glb'};
  assert.equal(scanGroups([crop],'racing').size,0);
  assert.equal(scanGroups([crop],'farming').get('a'),'Crops');
  const groups=scanGroups([crop,{...crop,id:'b',name:'Carrot',path:'carrot.glb'}],'');
  assert.deepEqual([...groups],[['a','Crops'],['b','Crops']]);
  assert.equal(classify(crop,undefined,'',groups.get('a')).category,'Crops');
  assert.equal(classify(crop,undefined,'Ingredients',groups.get('a')).category,'Ingredients');
  assert.equal(classify(crop,'Quest Items','Ingredients',groups.get('a')).category,'Quest Items');
  assert.equal(classify({...crop,kind:'sound'},'Quest Items','Ingredients').category,'Sounds');
});
test('legacy Map decisions, personal categories and suggested groups remain independent of tags',()=>{
  const old={...asset,tags:['Map','Painted']};
  assert.equal(classify(old,undefined,'Props').category,'Maps');
  assert.equal(classify(asset,undefined,'Props',undefined,true).category,'Maps');
  assert.equal(classify(old,undefined,'Maps',undefined,false).category,'Scenery');
  assert.equal(classify(old,'Maps','Scenery',undefined,false).category,'Maps');
  assert.equal(classify(old,'Puzzle Pieces','Maps').category,'Puzzle Pieces');
  assert.deepEqual(old.tags,['Map','Painted']);
  assert.equal(cleanCategory('map'),'Maps');
  assert.equal(cleanCategory('APPROVED'),'');
  assert.equal(categoryName('  puzzle   pieces '),'Puzzle Pieces');
  assert.equal(categoryName('all categories'),'');
  assert.equal(categoryName('scripts'),'');
  assert.equal(categoryName('file/path'),'');
});

test('manual category takes precedence without mutating the overlapping tags used by the other categories',()=>{
  const one={...asset,category:'Weapons',tags:['Red','Rigged','Red']};
  const two={...asset,id:'b',tags:['Rigged','Blue']};
  const rows=[one,two];
  assert.equal(suggestedCategory(one),'Props');
  assert.equal(assetCategory(one),'Weapons');
  assert.deepEqual(categoryCounts(rows),[{name:'Props',count:1},{name:'Weapons',count:1}]);
  assert.deepEqual(tagCounts(rows),[{name:'Rigged',count:2},{name:'Blue',count:1},{name:'Red',count:1}]);
  assert.deepEqual(tagCounts(rows.filter(a=>assetCategory(a)==='Weapons')),[{name:'Red',count:1},{name:'Rigged',count:1}]);
  assert.deepEqual(one.tags,['Red','Rigged','Red']);
});

test('category filters and corrections restore only within a member and project, tolerate stale data and clear cleanly',t=>{
  const storage=new Map();
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)
  }});
  const key=categoryKey('person','game'),empty={active:'',overrides:new Map()};
  const prefs={active:'Weapons',overrides:new Map([['a','Weapons']])};
  assert.equal(saveCategories(key,prefs),true);
  assert.deepEqual(readCategories(key),prefs);
  assert.deepEqual(readCategories(categoryKey('person','other')),empty);
  assert.deepEqual(readCategories(categoryKey('other','game')),empty);
  const custom={active:'Puzzle Pieces',overrides:new Map([['a','Puzzle Pieces']])};
  assert.equal(saveCategories(key,custom),true);
  assert.deepEqual(readCategories(key),custom);
  storage.set(key,JSON.stringify({active:'Environment',overrides:[['a','Environment']]}));
  assert.deepEqual(readCategories(key),{active:'Scenery',overrides:new Map([['a','Scenery']])});
  storage.set(key,'{"active":"Bad","overrides":[["a","Bad"],false]}');
  assert.deepEqual(readCategories(key),empty);
  storage.set(key,'broken');
  assert.deepEqual(readCategories(key),empty);
  assert.equal(saveCategories(key,empty),true);
  assert.equal(storage.size,0);
  globalThis.localStorage.setItem=()=>{throw Error('Blocked')};
  assert.equal(saveCategories(key,prefs),false);
});
