'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {design,glb}=require('../infra/starter/model.cjs');
const {artId}=require('../infra/starter/workspace.cjs');
const {versions,validVersion}=require('../infra/starter/versions.cjs');

const source='1777777777777#00000000-0000-4000-8000-000000000001';
const copy={op:'duplicate',key:source,base:2,title:'Dusk lantern'};
const model={title:'Lantern',parts:[['cone','cc7711',0,0,0,1,1,1]]};
const teal=[['cone','278077',0,0,0,1,1,1]];
const violet=[['cone','b395ef',0,0,0,1,1,1]];
const S=s=>({S:s});

// The real version operation with only its private partition replaced.
function fixture({race=false,kind='concept'}={}){
  const pk='HOSTED#owner',member={check:{ConditionCheck:{verified:true}}};
  const catalog=(owner,sk)=>({TableName:'catalog',Key:{pk:S(owner),sk:S(sk)}});
  const records=new Map([
    ['ART#'+source,{design:S(JSON.stringify(model)),kind:S(kind)}],
    ['VERSION#'+source+'#000000002',{snapshot:S(JSON.stringify({version:2,parts:teal,work:{hashes:['private']}}))}]
  ]);
  const read=async({Key})=>{assert.equal(Key.pk.S,pk);return records.get(Key.sk.S);};
  const db={send:async({ExpressionAttributeValues:v,Limit})=>{
    assert.equal(v[':p'].S,pk);
    const keys=Array.from(records.keys()).filter(k=>k>=v[':a'].S&&k<=v[':z'].S);
    return {Items:keys.sort().reverse().slice(0,Limit).map(k=>records.get(k))};
  }};
  const transaction=async ops=>{
    assert.equal(ops[0],member.check);
    const {Item,ConditionExpression}=ops.find(op=>op.Put).Put;
    assert.equal(Item.pk.S,pk);
    assert.equal(ConditionExpression,'attribute_not_exists(pk)');
    assert.ok(!records.has(Item.sk.S));
    if(Item.sk.S.startsWith('ART#')){
      assert.equal(ops.length,3);
      const guard=ops[1].ConditionCheck;
      assert.equal(guard.ConditionExpression,'attribute_not_exists(pk)');
      assert.equal(await read(guard),undefined);
      if(race){
        assert.equal(guard.Key.sk.S,'VERSION#'+source+'#000000003');
        throw Object.assign(Error(),{name:'TransactionCanceledException',
          CancellationReasons:[{},{Code:'ConditionalCheckFailed'}]});
      }
    }else{
      assert.equal(ops.length,3);
      const update=ops[2].Update;
      const art=await read(update);
      assert.equal(update.ConditionExpression,'attribute_exists(pk)');
      assert.equal(update.UpdateExpression,'SET modelVersion=:v');
      const version=JSON.parse(Item.snapshot.S).version;
      assert.deepEqual(update.ExpressionAttributeValues[':v'],{N:String(version)});
      art.modelVersion={N:String(version)};
    }
    records.set(Item.sk.S,Item);
  };
  const request=(r,desktop=false)=>{
    assert.ok(r.op==='creation'||validVersion(r));
    const item=records.get('ART#'+r.key);
    return versions({r,desktop,original:item.design.S,kind:item.kind.S,copied:item.copied?.S,reference:item.reference?.S,
      member,pk,db,catalog,read,transaction,design,S,QueryCommand:class{constructor(q){Object.assign(this,q);}},
      output:({model})=>({name:model.title+'.glb',bytes:glb(model).toString('base64')}),
      ok:data=>JSON.parse(JSON.stringify(data)),fail:(status,error)=>({status,error})});
  };
  return {request,records};
}

test('duplicate accepts only a name and saved base. Historical downloads require a single positive target',()=>{
  for(const title of ['','---','   ','A/B','Rose.glb','a'.repeat(41),'a\n',' Leading'])
    assert.equal(validVersion({...copy,title}),false);
  for(const extra of [{parts:teal},{owner:'other'},{work:{}},{kind:'concept'},{base:0}])
    assert.equal(validVersion({...copy,...extra}),false);
  const history={op:'history',key:source};
  for(const target of [0,1.5,-1,'1',1e9,null])assert.equal(validVersion({...history,target}),false);
  assert.equal(validVersion({...history,target:1,before:2}),false);
  assert.equal(validVersion({...history,target:1,after:1}),false);
  assert.ok(validVersion({...copy,title:'Night-2'}));
});

test('named copy starts at v1 with synced finish and sketch, without attached work or shared history',async()=>{
  const {request,records}=fixture();
  const original=await request({op:'creation',key:source});
  const created=await request(copy,true);
  assert.ok(artId(created.key)&&created.key!==source);
  assert.equal(created.name,copy.title+'.glb');
  assert.equal(created.revision.version,1);
  assert.equal(created.revision.surface,'Desktop');
  assert.equal(created.revision.note,'Copy of Lantern v2');
  assert.deepEqual(created.revision.parts,teal);
  assert.equal(created.revision.work,undefined);
  assert.equal(created.originalHash,createHash('sha256').update(created.bytes,'base64').digest('hex'));
  assert.equal(created.bytes,glb({title:copy.title,parts:teal}).toString('base64'));
  assert.deepEqual(await request({op:'creation',key:created.key}),created);
  const record=records.get('ART#'+created.key);
  assert.equal(record.kind.S,'concept');
  assert.equal(record.modelVersion.N,'1');
  assert.deepEqual(JSON.parse(record.reference.S),model);
  assert.equal(record.render,undefined);
  const changed=await request({op:'revise',key:created.key,base:1,parts:violet,note:'Moonlight'});
  assert.equal(record.modelVersion.N,'2');
  assert.deepEqual((await request({op:'history',key:created.key})).rows,[changed.revision,created.revision]);
  assert.deepEqual(await request({op:'creation',key:created.key}),changed);
  const again=await request({...copy,key:created.key,title:'Moonlight copy'});
  assert.deepEqual(again.revision.parts,violet);
  assert.deepEqual(JSON.parse(records.get('ART#'+again.key).reference.S),model);
  assert.deepEqual(await request({op:'creation',key:source}),original);
  assert.equal(records.size,5);
});

test('stale and racing duplicates leave no copy. Models without sketches stay independent',async()=>{
  const {request,records}=fixture({race:true});
  assert.equal((await request({...copy,title:'LANTERN'})).status,400);
  assert.equal((await request({...copy,base:1})).status,409);
  assert.equal((await request(copy)).status,409);
  assert.equal(records.size,2);
  const other=fixture({kind:'custom'});
  const created=await other.request(copy);
  const item=other.records.get('ART#'+created.key);
  assert.equal(item.kind.S,'copy');
  assert.equal(item.reference,undefined);
});

test('historical GLBs match the requested revision without restoring, mutating or silently falling back',async()=>{
  const {request,records}=fixture();
  const history={op:'history',key:source};
  const before=structuredClone(records);
  for(const [version,parts] of [[1,model.parts],[2,teal]]){
    const result=await request({...history,target:version});
    assert.equal(result.key,source);
    assert.equal(result.revision.version,version);
    assert.equal(result.bytes,glb({title:model.title,parts}).toString('base64'));
  }
  assert.equal((await request({...history,target:3})).status,404);
  assert.deepEqual(records,before);
});
