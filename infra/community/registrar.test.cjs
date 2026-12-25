'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const src = readFileSync(join(__dirname,'registrar.cjs'),'utf8');
const jobId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ownerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const pref = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const digest = 'a'.repeat(64), termsVersion = 'reuse-1';
const createdAt = '2026-01-02T00:00:00.000Z', acceptedAt = '2026-01-01T00:00:00.000Z';
const provider = {id:'fixture',termsVersion:'test-1'};
const S = v=>({S:v}), B = v=>({BOOL:v});
const key = (pk,sk)=>({pk:S(pk),sk:S(sk)});
const source = 'SOURCE#'+jobId;

// Interpret only the condition vocabulary used by the registrar. Evaluate all
// predicates before applying any writes, including a simulated concurrent veto.
function passes(op,row) {
  return op.ConditionExpression.split(' AND ').every(expr=>{
    if (expr==='attribute_not_exists(pk)') return !row;
    const absent=/^attribute_not_exists\((#\w+)\)$/.exec(expr);
    if (absent) return !Object.hasOwn(row,op.ExpressionAttributeNames[absent[1]]);
    const [,name,value]=/^(#\w+) = (:\w+)$/.exec(expr);
    const field=op.ExpressionAttributeNames[name];
    return row && Object.hasOwn(row,field) && isDeepStrictEqual(row[field],op.ExpressionAttributeValues[value]);
  });
}
function fixture({listing=false,revision='0',patch={},config={}}={}) {
  const record = {jobId,ownerId,createdAt,digest,kind:'model',origin:'hosted',private:false,
    provider,inputs:['text'],lineage:'original',
    acceptance:{ownerId,termsVersion,acceptedAt,active:true,reuse:true},
    review:{jobId,digest,moderation:'approved',sanitized:true,redistribution:true},
    ...(listing?{listing:{ownerId,digest,optIn:true}}:{}),...patch};
  const receipt={...key(source,'RECEIPT'),payload:S(JSON.stringify(record)),preferenceRevision:S(revision),
    grantRevision:S('g1'),reviewRevision:S('r1')};
  const grant={...key(source,'GRANT#'+digest),ownerId:S(ownerId),revision:S('g1'),termsVersion:S(termsVersion),
    preferenceRevision:S(revision),acceptedAt:S(acceptedAt),active:B(true),reuse:B(true),listed:B(listing)};
  const review={...key(source,'REVIEW#'+digest),revision:S('r1'),moderation:S('approved'),
    sanitized:B(true),redistribution:B(true)};
  const member={id:S(ownerId),status:S('active')};
  const preference={...key('MEMBER#'+ownerId,'PREFERENCE'),privateOnly:B(false),revision:S(revision)};
  const rows=[receipt,grant,review];
  if(revision!=='0')rows.push(preference);
  const calls=[],writes=[];
  const find=(table,k)=>table==='members'?k.id.S===ownerId&&member:
    table==='catalog'&&rows.find(r=>r.pk.S===k.pk.S&&r.sk.S===k.sk.S);
  const state={calls,writes,rows,review,grant,preference,receipt,member};
  class Command {constructor(input){this.input=input;}}
  class DynamoDBClient {
    async send({input}){
      calls.push(input);
      if(input.Key)return {Item:structuredClone(find(input.TableName,input.Key))};
      state.race?.();
      const additions=[];
      for (const action of input.TransactItems){
        const op=action.ConditionCheck??action.Put;
        if(!passes(op,find(op.TableName,op.Key??op.Item)))
          throw Object.assign(Error('sensitive'),{name:'TransactionCanceledException'});
        if(action.Put)additions.push(op.Item);
      }
      rows.push(...additions);writes.push(...additions);
    }
  }
  const sdk={DynamoDBClient,GetItemCommand:Command,TransactWriteItemsCommand:Command};
  const env={CATALOG:'catalog',MEMBERS:'members',TERMS_VERSION:termsVersion,PROVIDERS:JSON.stringify([provider]),...config};
  const fn={};
  new Function('exports','require','process',src)(fn,name=>{
    if(name==='./reuse.cjs')return require(name);
    assert.equal(name,'@aws-sdk/client-dynamodb');return sdk;
  },{env});
  state.run=(event={jobId})=>fn.handler(event);
  return state;
}

test('disabled configuration and noncanonical jobs do not reach DynamoDB',async()=>{
  for(const config of [{PROVIDERS:''},{PROVIDERS:'[]'},{TERMS_VERSION:''},{PROVIDERS:'bad'}]){
    const f=fixture({config});
    assert.equal((await f.run()).reason,'disabled');assert.equal(f.calls.length,0);
  }
  const f=fixture();
  for(const e of [null,{},[jobId],{jobId:jobId.toUpperCase()},{jobId:'bad'},{jobId,review:true},
    {jobId,ownerId},{jobId,payload:'claimed'},{jobId,digest}])assert.equal((await f.run(e)).reason,'invalid_request');
  assert.equal(f.calls.length,0);
});

test('receipt must match the requested job with all private and lineage checks satisfied',async()=>{
  for(const patch of [{origin:'upload'},{private:true},{inputs:['text','photo']},{lineage:'mixed'},
    {ownerId:'bad'},{jobId:ownerId},{prompt:'extra'},{digest:'b'.repeat(64)}]){
    const f=fixture({patch});
    assert.equal((await f.run()).registered,false);assert.equal(f.calls.length,1);
  }
  for(const field of ['payload','grantRevision','reviewRevision','preferenceRevision']){
    const f=fixture();delete f.receipt[field];
    assert.equal((await f.run()).reason,'invalid_receipt');
  }
});

test('immutable version, owner query and explicit listing pointer are created atomically',async()=>{
  for(const listing of [false,true]){
    const f=fixture({listing,revision:listing?pref:'0'});
    assert.deepEqual(await f.run(),{registered:true,listed:listing,reason:'registered'});
    assert.equal(f.calls[0].ConsistentRead,true);
    assert.deepEqual(f.writes.map(i=>i.pk.S),['ASSET#'+jobId,'OWNER#'+ownerId,...(listing?['BROWSE#model']:[])]);
    assert.equal(f.writes[0].sk.S,'VERSION#'+digest);
    assert.equal(f.writes[1].sk.S,[createdAt,jobId,digest].join('#'));
    assert(!JSON.stringify(f.writes).includes('payload'));
    if(listing)assert(!JSON.stringify(f.writes[2]).includes(ownerId));
    assert.equal((await f.run()).reason,'conflict');
    assert.equal(f.writes.length,listing?3:2);
  }
});

test('withdrawal, stale approvals and privacy changes block the entire transaction',async()=>{
  for(const race of [
    f=>f.member.status=S('suspended'), f=>f.receipt.payload=S('{}'),
    f=>f.grant.active=B(false), f=>f.grant.withdrawnAt=S(createdAt), f=>f.grant.reuse=B(false),
    f=>f.grant.revision=S('g2'), f=>f.grant.acceptedAt=S(createdAt), f=>f.grant.ownerId=S(jobId),
    f=>f.grant.termsVersion=S('new'), f=>f.grant.listed=B(false), f=>f.grant.preferenceRevision=S('0'),
    f=>f.review.revokedAt=S(createdAt), f=>f.review.moderation=S('held'), f=>f.review.revision=S('r2'),
    f=>f.review.redistribution=B(false), f=>f.review.sanitized=B(false),
    f=>f.preference.privateOnly=B(true), f=>f.preference.revision=S(jobId), f=>f.rows.pop(),
    f=>f.rows.push(key('BROWSE#model',[createdAt,jobId,digest].join('#')))
  ]){
    const f=fixture({listing:true,revision:pref});
    f.race=()=>race(f);
    assert.equal((await f.run()).reason,'conflict',String(race));
    assert.equal(f.writes.length,0);
  }
});

test('a preference created after request invalidates an absence snapshot, even after opting back in',async()=>{
  const f=fixture();
  f.rows.push({...f.preference,revision:S(pref)});
  assert.equal((await f.run()).reason,'conflict');assert.equal(f.writes.length,0);
});
