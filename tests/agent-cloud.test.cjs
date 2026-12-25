const test=require('node:test'),assert=require('node:assert/strict');
const {z}=require('zod');
const artist=require('../dist/api/artist.js'),{route}=require('../dist/api/providers.js');
const schema=require('../infra/starter/schemas.cjs');
test('Desktop and signed service agree on every structured response',()=>{
  for(const stage of ['plan','review','discuss','labels']){
    const {$schema,...json}=z.toJSONSchema(artist[stage==='review'?'verdict':stage],{target:'draft-7'});
    assert.deepEqual(schema[stage],json);
  }
});
test('managed routes, personal providers and advanced Community tasks remain independent',()=>{
  for(const stage of ['plan','review','performance','discuss','labels']){
    const r=route(stage,{PD_AI:'1'});
    assert.equal(r.name,'propdragon');
    assert.equal(r.provider.billing,'agent');
    assert.equal(r.model,stage==='labels'?'gpt-6-luna':stage==='discuss'?'gpt-6.2-sol':'gpt-6.3-astra');
    assert.equal(route(stage,{}).provider.billing,'api');
  }
  assert.equal(route('discuss',{COPPER_DISCUSS_PROVIDER:'codex'}).name,'codex');
});
test('creation chat fits the native UTF-8 JSON limit and preserves recent history',()=>{
  const ts=require('typescript'),exports={};
  const source=require('node:fs').readFileSync('ui/conversation.ts','utf8');
  const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  new Function('exports',js.outputText)(exports);
  const {conversationBody}=exports;
  const turns=Array.from({length:6},(_,i)=>({question:String(i)+'灯'.repeat(350),reply:'猫'.repeat(600)}));
  const question='鳥'.repeat(1200);
  const body=conversationBody(question,'Discuss','v1',turns);
  assert.ok(Buffer.byteLength(body)<=8192);
  assert.equal(JSON.parse(body).question,question);
  assert.deepEqual(JSON.parse(body).previous.map(t=>t.question[0]),['5']);
  assert.deepEqual(JSON.parse(conversationBody('a','Discuss','v1',turns.map(t=>({...t,reply:''})))).previous.map(t=>t.question[0]),['2','3','4','5']);
  assert.deepEqual(JSON.parse(conversationBody('\u0001'.repeat(1200),'Discuss','v1',turns)).previous,[]);
  assert.equal('previous' in JSON.parse(conversationBody('a','Discuss','v1')),false);
  assert.equal(turns.length,6);
});
