'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const {outputText}=ts.transpileModule(readFileSync(join(__dirname,'../ui/game-organizer.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const game={name:'Harbor',version:'4.7',renderer:'mobile',actions:['sail','dock'],
  description:'Private notes',main:'res://private.tscn',rawKeys:['private.gd']};
const model=(id,version='1')=>({id:'file:private/'+id,name:'boat_'+id+'.glb',version,kind:'glb'});
const response=(request,category='Sailboats')=>({
  description:'Sail around the harbor',genre:'Adventure',directions:'Sail',
  tags:request.items.map(()=>['Boat']),categories:request.items.map(()=>category)
});
function fixture(reply=response){
  const calls=[],data=new Map(),storage={
    getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)
  };
  const mod={};
  new Function('exports','require','localStorage',outputText)(mod,name=>{
    if(name==='./pilot')return {memberRequest:request=>{calls.push(request);return reply(request);}};
    if(name==='./asset-categories')return require('../ui/asset-categories.ts');
    assert.equal(name,'@angular/core');
    return require(name);
  },storage);
  return {create:()=>new mod.GameOrganizer(),calls,data};
}
test('opt-in batches include bounded game and inventory context, reusing groups without extra calls',async()=>{
  const {calls,create}=fixture(),ai=create();
  const rows=Array.from({length:25},(_,i)=>model(i));
  rows.push({...model('script'),kind:'gd',name:'res://private/helm.gd'},{...model('test'),name:'secret_123.glb'});
  ai.use('project',game,rows,{genre:'Sailing',categories:['Maps']});
  assert.equal(ai.cost(),2);
  assert.equal(calls.length,0);
  ai.set(true);await tick();
  assert.deepEqual(calls.map(r=>r.items.length),[24,3]);
  assert.match(calls[0].summary,/Harbor/);
  assert.match(calls[0].summary,/Sailing/);
  assert.match(calls[0].summary,/dock/);
  assert.match(calls[0].summary,/Maps/);
  assert.match(calls[0].summary,/26/);
  assert.match(calls[0].summary,/boat/i);
  assert.match(calls[1].summary,/Sailboats/);
  assert.doesNotMatch(JSON.stringify(calls),/private|secret|res:\/\//i);
  assert.deepEqual(ai.labels(rows[0]),['Boat']);
  assert.equal(ai.category({...rows[0],kind:'model'}),'Sailboats');
  assert.equal(ai.category(rows[25]),'');
  assert.deepEqual(ai.categories(),['Sailboats']);
  ai.use('project',game,[...rows],{genre:'Explorer',categories:['Ships']});
  const reopened=create();reopened.use('project',game,rows);await tick();
  assert.equal(calls.length,2);
  assert.equal(reopened.category(rows[0]),'Sailboats');
  assert.equal(reopened.cost(),0);
});
test('large scans organize models before unrelated files within the original batch budget',async()=>{
  const {calls,create}=fixture(),ai=create();
  const textures=Array.from({length:48},(_,n)=>({...model(n),kind:'png',name:'tile_'+n+'.png'}));
  ai.use('game',game,[...textures,model(50)]);
  assert.equal(ai.cost(),3);
  ai.set(true);await tick();
  assert.deepEqual(calls.map(c=>c.items.length),[24,24,1]);
  assert.equal(calls[0].items[0],'glb boat_50.glb');
  assert.equal(ai.cost(),0);
});
test('older labels and optional broken category suggestions never trigger a paid refresh',async()=>{
  const {calls,create,data}=fixture(request=>({...response(request),categories:['../private','Weapons']}));
  const first=model('first'),second=model('second'),third=model('third');
  data.set('pd.organize.v1.legacy.enabled','yes');
  data.set('pd.organize.v1.legacy',JSON.stringify({stamp:'Harbor · 4.7 · mobile · sail, dock',
    draft:{genre:'Sailing',directions:'Dock',description:'Test'},rows:{[first.id]:{version:'1',tags:['Rig']}}}));
  const ai=create();ai.use('legacy',game,[first]);await tick();
  assert.equal(calls.length,0);
  assert.deepEqual(ai.labels(first),['Rig']);
  assert.equal(ai.category(first),'');
  ai.use('legacy',game,[first,second,third]);await tick();
  assert.equal(ai.category(second),'');
  assert.equal(ai.category(third),'Weapons');
  ai.use('legacy',game,[first,second,third,model('extra')]);await tick();
  assert.equal(ai.category(model('extra')),'');
  assert.deepEqual(ai.labels(model('extra')),['Boat']);
  assert.equal(ai.cost(),0);
  assert.equal(calls.length,2);
});
test('a pending response cannot restore removed or replaced rows or cross projects',async()=>{
  const pending=[];
  const {create,calls,data}=fixture(request=>new Promise(resolve=>pending.push(category=>resolve(response(request,category)))));
  const ai=create(),first=model('first'),next=model('first','2');
  ai.use('one',game,[first,model('removed')]);ai.set(true);
  ai.use('one',game,[next]);pending.shift()('Boats');await tick();
  assert.deepEqual(ai.categories(),[]);
  assert.deepEqual(JSON.parse(data.get('pd.organize.v1.one')).rows,{});
  assert.equal(ai.category(first),'');
  assert.equal(calls.length,2);
  ai.use('two',game,[next]);
  pending.shift()('Boats');await tick();
  assert.equal(ai.category(next),'');
  assert.equal(data.has('pd.organize.v1.two'),false);
  assert.equal(calls.length,2);
});
test('the wire format bounds long input and adds only built-in hints to models',async()=>{
  const {create,calls}=fixture(request=>({...response(request),categories:undefined}));
  const ai=create(),rows=[model(1),{...model(2),name:'🚤'.repeat(100)+'.glb'},model(3),
    {...model(4),name:'player.gd',kind:'gd'},{...model(5),name:'hut.glb · group Weapons'},model(6)];
  const hints=new Map(rows.map((a,i)=>[a.id,['Weapons','Maps','Personal Group','Maps','','Track Pieces'][i]]));
  const actions=Array.from({length:64},(_,i)=>'long_input_name_'+i);
  ai.use('one',{...game,actions},rows,{hints,categories:['Track Pieces','Personal Group']});
  ai.set(true);await tick();
  assert.equal(calls.length,1);
  const req=calls[0];
  assert.deepEqual(Object.keys(req).sort(),['id','items','op','summary']);
  assert.equal(req.op,'organize');
  assert.equal(req.items[0],'glb boat_1.glb · group Weapons');
  assert.match(req.items[1],/ · group Maps$/);
  assert.deepEqual(req.items.slice(2,4),['glb boat_3.glb','gd player.gd']);
  assert.doesNotMatch(req.items[4],/· group/);
  assert.equal(req.items[5],'glb boat_6.glb · group Track Pieces');
  assert(req.items.every(v=>v.length<=90&&!/[\p{Cc}\p{Cs}]/u.test(v)));
  assert(req.summary.length<=400);
  assert.match(req.summary,/groups Track Pieces/);
  assert.doesNotMatch(JSON.stringify(req),/Personal Group/);
  assert.match(req.summary,/long_input_name_10/);
  assert.doesNotMatch(req.summary,/long_input_name_\D*$/);
  assert.deepEqual(ai.categories(),[]);
  assert.deepEqual(ai.labels(rows[0]),['Boat']);
});
