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
