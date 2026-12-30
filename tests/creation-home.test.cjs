const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {validWorkspace}=require('../infra/starter/workspace.cjs');
const {change}=require('../infra/starter/live.cjs');
const {randomUUID}=require('node:crypto');
const first='pd-'+randomUUID(),second='pd-'+randomUUID();
const id=randomUUID(),item={key:Date.now()+'#'+id,title:'Radio',kind:'concept'};
const older={key:'0000000000000#legacy',title:'Lantern',kind:'original'};
const code=buildSync({entryPoints:['ui/creation-home.ts'],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
function fixture(store=new Map()){
  const mod={exports:{}};
  const storage={
    get length(){return store.size;},
    key:i=>[...store.keys()][i],
    getItem:k=>store.get(k)||null,
    setItem:(k,v)=>store.set(k,v),
    removeItem:k=>store.delete(k)
  };
  new Function('module','localStorage',code)(mod,storage);
  return mod.exports;
}

test('an older service can page past other games and preserve explicit associations across restart',async()=>{
  const store=new Map();
  fixture(store).rememberCreation('a',id,first);
  const api=fixture(store);
  assert.equal(api.creationHome('b',item),'');
  assert.equal(api.creationHome('a',item),first);
  assert.throws(()=>api.rememberCreation('a',item.key,second),/another game/);
  const read=async({cursor})=>cursor?{items:[item]}:{items:[older],cursor:'next'};
  const list=(owner,project)=>api.projectCreations(owner,project,'',read,()=>true);
  assert.deepEqual(await list('a',first),[item]);
  assert.deepEqual(await list('a',second),[]);
  assert.deepEqual(await list('a',''),[older]);
  assert.deepEqual(await list('b',first),[]);
  api.rememberCreation('a',older.key,second);
  assert.deepEqual(await list('a',second),[older]);
  assert.equal(api.creationHome('a',{key:'1234567890123#legacy'}),'');
  assert.equal(api.creationHome('a',{key:'0000000000000#'+id}),'');
  api.releaseCreations('a',[first]);
  assert.deepEqual(await list('a',''),[item]);
  assert.deepEqual(await list('a',second),[older]);
});

test('scoped service preserves older local links, ignores other games and discards stale results',async()=>{
  const api=fixture(),requests=[],remote={...older,project:first};
  api.rememberCreation('a',id,first);
  const read=async r=>{
    requests.push(r);
    if(r.project==='unassigned')return {items:[item]};
    return r.cursor?{items:[remote,{...item,project:second}]}:{items:[],cursor:'next'};
  };
  assert.deepEqual(await api.projectCreations('a',first,first,read,()=>true),[remote,item]);
  assert.deepEqual(requests,[{op:'library',project:first},{op:'library',project:first,cursor:'next'},{op:'library',project:'unassigned'}]);
  let active=true;
  const stale=async()=>{active=false;return {items:[remote]};};
  assert.deepEqual(await api.projectCreations('a',first,first,stale,()=>active),[]);
  await assert.rejects(api.projectCreations('a',first,first,async()=>({items:[],cursor:'same'}),()=>true),/finish reading/);
});

test('only completed models appear from Concepts. Previewed context fits the existing prompt limits',()=>{
  const api=fixture();
  const entries=['ready','working','failed'].map(status=>({id,type:'mesh',status,prompt:'Field radio\nGame context · notes',created:100}));
  const models=api.readyMeshes([...entries,{...entries[0],type:'review'}],first);
  assert.equal(models.length,1);assert.equal(models[0].project,first);
  assert.equal(models[0].key,id);assert.equal(models[0].title,'Copper model · '+id.slice(0,8));
  assert.equal(models[0].mesh.summary,'Field radio');
  assert.equal(api.readyMeshes([{...entries[0],title:'Receiver'}],first)[0].title,'Receiver · '+id.slice(0,8));
  assert.equal(api.gamePrompt('A brass lamp','Ocean',900),'A brass lamp\nGame context · Ocean');
  const prompt=api.gamePrompt('A brass lamp','🦊'.repeat(950),900);
  assert(prompt.length<=900&&prompt.isWellFormed());
});

test('workspace accepts only bounded project and creation identifiers and emits invalidations',()=>{
  for(const r of [{op:'library',project:first},{op:'library',project:'unassigned',cursor:item.key},
    {op:'creation',key:item.key,project:second},{op:'reference',key:item.key,project:first},
    {op:'assignCreation',key:older.key,project:first}]){
    assert(validWorkspace(r));
    assert(!validWorkspace({...r,member:'b'}));
    assert(!validWorkspace({...r,project:'workshop'}));
  }
  for(const r of [{op:'library',project:'bad'},{op:'assignCreation',project:first,key:'bad'},
    {op:'assignCreation',project:'unassigned',key:older.key},{op:'reference',project:first,other:older.key}])assert(!validWorkspace(r));
  assert.deepEqual(change({op:'assignCreation'},{statusCode:200}),{kind:'creations'});
  assert.equal(change({op:'assignCreation'},{statusCode:409}),undefined);
});
