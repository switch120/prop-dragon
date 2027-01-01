const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../ui/report-receipt.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function setup(storage){
  const api={};
  new Function('exports','localStorage',js)(api,storage);
  return api;
}
test('Only the last confirmed reference is readable for this member and client',()=>{
  const data=new Map();
  const {lastReport,keepReport,reportKey}=setup({
    getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)
  });
  const a=reportKey('Desktop','first'),b=reportKey('Desktop','second');
  const ref='PD-001122334455',second='PD-112233445566';
  assert.equal(reportKey('Web',undefined),'');
  assert.equal(keepReport('',ref),false);
  assert.equal(keepReport(a,ref),true);
  assert.equal(lastReport(a),ref);
  assert.equal(lastReport(b),'');
  assert.equal(lastReport(reportKey('Web','first')),'');
  assert.equal(keepReport(a,'The preview froze'),false);
  assert.equal(keepReport(a,second),true);
  assert.deepEqual(Object.keys(JSON.parse(data.get(a))).sort(),['expires','reference']);
  assert.equal(data.size,1);
  assert.equal(lastReport(a),second);
  data.set(a,JSON.stringify({reference:second,expires:Date.now()-1}));
  assert.equal(lastReport(a),'');
  assert.equal(data.size,0);
  data.set(a,'{');
  assert.equal(lastReport(a),'');
  data.set(a,JSON.stringify({reference:'some text',expires:Date.now()+1200}));
  assert.equal(lastReport(a),'');
});
test('Storage denial never converts a receipt into a failed delivery',()=>{
  const deny=()=>{throw Error('Private storage blocked')};
  const {keepReport,lastReport,validReceipt}=setup({getItem:deny,setItem:deny});
  assert.equal(keepReport('key','PD-0123456789AB'),false);
  assert.equal(lastReport('key'),'');
  for(const ref of [null,123,'PD-0123456789AB0','PD-abcdefghijkl'])assert(!validReceipt(ref));
});
