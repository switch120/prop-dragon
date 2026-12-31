'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const lib={};
const output=buildSync({entryPoints:['ui/game-binding.ts'],bundle:true,platform:'node',format:'cjs',write:false});
new Function('module',output.outputFiles[0].text)(lib);
const {reconcile,prepareLinks,identity,gameKey}=lib.exports;
const {readCategories,categoryKey}=require('../ui/asset-categories.ts');
const {feedback,reviewKey,conflict,readReview}=require('../ui/feedback.ts');
const hash='a'.repeat(64),other='b'.repeat(64);
const model=(path='east/lamp.glb',root='Bay')=>({id:'file:'+path,path:root+'/'+path,name:path.split('/').pop(),kind:'model',version:'18-345',bytes:18,aliases:[],uses:[]});
const blue=model(),west=model('west/lamp.glb'),game={name:'Bay',root:'Bay',config:'one'};
const note={...feedback({...blue,fileHash:hash},{}),note:'Keep blue',state:'queued'};
const review={pass:0,passes:[[note]]};
const prefs={active:'Lighting',overrides:[[blue.id,'Lighting']],custom:true,proofs:[[blue.id,{size:18,hash}]]};
function fixture(t){
 const data=new Map([[gameKey('me','A'),JSON.stringify(game)],[reviewKey('me','A'),JSON.stringify(review)],[categoryKey('me','A'),JSON.stringify(prefs)]]);
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
 return data;
}
test('a replacement with matching size, date and path fails content verification, no other models read',async t=>{
 fixture(t);
 const changed=model(),read=[];
 const plan=await prepareLinks('me','A',game,[changed,west],async a=>{read.push(a.id);return other;},false);
 assert.deepEqual(plan.paths,[]);assert.deepEqual(read,[blue.id]);
 assert.equal(conflict(note,changed),'Source changed');
 assert.notEqual(readCategories(categoryKey('me','A')).proofs.get(changed.id).hash,changed.fileHash);
 assert.equal(identity('other','A'),undefined);assert.equal(identity('me','B'),undefined);
});
test('a unique moved source requires a decision before changing the category and note',async t=>{
 const data=fixture(t),prior=[...data],moved=model('east/new.glb');
 const plan=await prepareLinks('me','A',game,[west,moved],async a=>a===west?other:hash,false);
 assert.match(plan.paths.join(' '),/east\/lamp.glb → Bay\/east\/new.glb/);
 assert.deepEqual([...data],prior);
 plan.commit();
 const row=readReview(data.get(reviewKey('me','A'))).passes[0][0];
 assert.equal(row.note,note.note);assert.equal(conflict(row,moved),'');
 assert.equal(readCategories(categoryKey('me','A')).overrides.get(moved.id),'Lighting');
});
test('ambiguous identical copies stay unresolved and a concurrent edit prevents relinking',async t=>{
 const data=fixture(t),moved=model('new.glb');
 const ambiguous=await prepareLinks('me','A',game,[moved,model('copy.glb')],async()=>hash,false);
 assert.deepEqual(ambiguous.paths,[]);
 const pending=await prepareLinks('me','A',{...game,root:'Moved'},[model('east/lamp.glb','Moved')],async()=>hash,false);
 assert.ok(pending.paths.length);data.set(reviewKey('me','A'),'newer');
 assert.throws(pending.commit,/changed/);assert.deepEqual(identity('me','A'),game);
});
test('a refresh never guesses which new model to adopt',async()=>{
 const record=structuredClone(review);
 const moves=await reconcile([model('renamed.glb')],record,{active:'',overrides:new Map()},async()=>hash,false);
 assert.deepEqual(moves,[]);assert.deepEqual(record,review);
});

test('a verified move also maps the last selected ID, including a restorable note',async t=>{
 const data=fixture(t);
 data.set(reviewKey('me','A'),JSON.stringify({pass:0,passes:[[{...note,state:'removed'}]]}));
 data.delete(categoryKey('me','A'));
 const asset=model('moved.glb');
 const plan=await prepareLinks('me','A',game,[asset],async()=>hash,false);
 assert.equal(plan.redirect.get(blue.id),asset.id);
 plan.commit();
 const row=readReview(data.get(reviewKey('me','A'))).passes[0][0];
 assert.equal(row.state,'removed');
 assert.equal(conflict(row,asset),'');
});
test('linked model backups require verified bytes even if metadata matches',()=>{
 const {packet,restorePass}=require('../ui/feedback.ts');
 const exact={...blue,fileHash:hash};
 const backup=packet('A','Bay',review,[exact]);
 assert.equal(restorePass(JSON.stringify(backup),'A',[exact])[0].fileHash,hash);
 assert.throws(()=>restorePass(JSON.stringify(backup),'A',[{...blue,fileHash:other}]));
 const legacy={...backup,items:[{...note,fileHash:undefined}]};
 assert.throws(()=>restorePass(JSON.stringify(legacy),'A',[exact]),/Unverified/);
});

test('a first save cannot certify a fresh read, and a relink compares only the saved file',async t=>{
 const {originalState}=require('../ui/feedback.ts');
 const data=fixture(t),prior=data.get(reviewKey('me','A')),same=model(),changed=model();
 assert.equal(originalState(note,{...same,fileHash:hash}),'saved');
 for(const [asset,actual,expected]of [[same,hash,'matched'],[changed,other,'changed']]){
   const link=await prepareLinks('me','A',game,[asset],async()=>actual,false);
   link.commit();
   assert.equal(originalState(note,asset,link.baselines.get(note.id)),expected);
   assert.equal(data.get(reviewKey('me','A')),prior);
 }
 assert.equal(originalState(note,undefined,hash),'missing');
 assert.equal(originalState(note,{...west,fileHash:hash},hash),'unverified');
 assert.equal(originalState(note,model(),hash),'unverified');
 assert.equal(originalState({...note,fileHash:undefined},same,hash),'unverified');
 assert.equal(originalState({...note,fileHash:'bad'},{...same,fileHash:'bad'},'bad'),'unverified');
 assert.equal(conflict(note,model()),'Source unverified');
 await assert.rejects(prepareLinks('me','A',game,[model()],async()=>{throw Error('Access lost')},false),/Access lost/);
 assert.equal(data.get(reviewKey('me','A')),prior);
});
test('a confirmed legacy relink establishes a baseline only for the next reconnect',async t=>{
 const {originalState}=require('../ui/feedback.ts');
 const data=fixture(t),a=model(),key=reviewKey('me','A');
 data.set(key,JSON.stringify({pass:0,passes:[[{...note,fileHash:undefined}]]}));
 const plan=await prepareLinks('me','A',game,[a],async()=>hash,false);
 assert.equal(plan.paths.length,1);
 plan.commit();
 const saved=readReview(data.get(key)).passes[0][0];
 assert.equal(originalState(saved,a,plan.baselines.get(saved.id)),'saved');
});
