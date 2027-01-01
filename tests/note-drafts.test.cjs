'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(require.resolve('../ui/note-drafts.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function fixture(){
  const values=new Map();
  const storage={
    get length(){return values.size},key:i=>[...values.keys()][i],
    getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)
  };
  const mod={};
  new Function('exports','require','localStorage',code)(mod,require,storage);
  const open=(member='one',project='game')=>{
    const drafts=new mod.NoteDrafts(member,project);drafts.load();return drafts;
  };
  return {open,storage,values};
}
test('failed notes are specific to member, project and asset, including an intentionally empty edit',()=>{
  const {open}=fixture();
  const a=open();a.remember('fox','token','draft');a.remember('iris','token','');
  const b=open('two');b.remember('fox','token','other');
  assert.equal(open().records().get('fox').text,'draft');
  assert.equal(open().records().get('iris').text,'');
  assert.equal(open('one','different').records().size,0);
  assert.equal(open('two').records().get('fox').text,'other');
  a.clear();
  assert.equal(open().records().size,0);
  assert.equal(open('two').records().get('fox').text,'other');
});
test('stale cleanup cannot discard another window’s newer revision',()=>{
  const {open}=fixture(),first=open();
  first.remember('fox','token','first');
  const old=first.records().get('fox');
  const second=open();second.remember('fox','token','second');
  first.forget('fox',old);
  assert.equal(open().records().get('fox').text,'second');
  second.forget('fox',second.records().get('fox'));
  assert.equal(open().records().size,0);
});
test('a storage failure retains the attempted note in memory without claiming persistence',()=>{
  const {open,storage}=fixture();storage.setItem=()=>{throw Error('full')};
  const a=open();a.remember('fox','saved','attempt');
  const draft=a.records().get('fox');
  assert.equal(draft.persisted,false);
  assert.equal(draft.text,'attempt');
  assert.equal(open().records().size,0);
  a.forget('fox',draft);assert.equal(a.records().size,0);
});
