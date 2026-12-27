'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {report,merge,allowance}=require('./allowance.cjs');
const {Resources}=require('./template.cjs');
const now=Date.parse('2026-05-02T12:00:00Z');
const device='01234567-89ab-cdef-0123-456789abcdef';
const days=[['2026-04-30',40,0,0,0,0,0,1],['2026-05-01',4,1,5,4,1,5,5]];
const data={device,days};
test('paid member spends one weekly bonus before monthly credits, across UTC month boundaries',()=>{
  const d=merge({},data,now);
  const local=allowance('Creator',false,d,now);
  assert.equal(local.agent.spent+local.render.spent+local.bonus.spent,0);
  assert.deepEqual(local.activity,[]);
  assert.equal(local.equivalent.agent,14);
  assert.equal(local.equivalent.render,11);
  const m=allowance('Creator',false,d,now,d);
  assert.deepEqual(m.agent,{issued:600,spent:4,remaining:596});
  assert.deepEqual(m.bonus,{issued:50,spent:50,remaining:0});
  assert.deepEqual(m.render,{issued:500,spent:11,remaining:489});
  assert.equal(m.applied,10);
  assert.deepEqual(m.activity,[{day:'2026-05-01',agent:4,bonus:10,render:11}]);
  assert.equal(m.monthlyReset,'2026-06-01');
  assert.equal(m.weeklyReset,'2026-05-04');
  const monday=allowance('Creator',false,d,Date.parse('2026-05-04'),d);
  assert.equal(monday.bonus.remaining,50);
  assert.equal(monday.agent.spent,4);
  assert.deepEqual(monday.activity,m.activity);
  const next=allowance('Creator',false,d,Date.parse('2026-06-01'),d);
  assert.equal(next.agent.spent+next.render.spent,0);
  assert.deepEqual(next.activity,[]);
  assert.equal(allowance('Studio',false,{},Date.parse('2026-12-31')).monthlyReset,'2027-01-01');
});
test('hosted activity combines sources before applying bonuses and omits empty, local and future days',()=>{
  const hosted={
    first:{
      '2026-05-04':[0,1,2,3,0,0,0],
      '2026-05-01':[20,1,2,3,1,2,3],
      '2026-05-02':[0,0,0,0,0,0,0],
      '2026-05-05':[9,0,0,0,0,0,8]
    },
    second:{
      '2026-05-03':[0,0,0,0,0,0,10],
      '2026-05-01':[30,0,0,0,0,0,5]
    }
  };
  const local={device:{'2026-05-02':[100,0,0,0,0,0,200]}};
  const result=allowance('Creator',false,local,Date.parse('2026-05-04T00:00:00Z'),hosted);
  assert.deepEqual(result.activity,[
    {day:'2026-05-04',agent:0,bonus:6,render:0},
    {day:'2026-05-03',agent:0,bonus:0,render:10},
    {day:'2026-05-01',agent:6,bonus:50,render:11}
  ]);
  const total=key=>result.activity.reduce((sum,row)=>sum+row[key],0);
  assert.equal(total('agent'),result.agent.spent);
  assert.equal(total('bonus'),result.applied);
  assert.equal(total('render'),result.render.spent);
});
test('the owner alone receives the large pilot allowances, free members keep local access',()=>{
  for(const plan of ['Community','Creator','Workshop','Studio']){
    const totals=allowance(plan,false,{},now);
    assert.equal(totals.bonus.issued>0,plan!=='Community');
    assert.equal(totals.privateGeneration,plan!=='Community');
    assert.equal(totals.communityModels,plan!=='Community');
    assert(totals.render.issued<100000);
    const owner=allowance(plan,true,{},now);
    assert.equal(owner.agent.remaining,100000);
    assert.equal(owner.render.remaining,100000);
    assert.equal(owner.bonus.remaining,200);
  }
  assert.throws(()=>allowance('unknown',false,{},now));
});
test('late, duplicated, and concurrent reports do not multiply or erase prior use',()=>{
  const one=merge({},data,now);
  const two=merge(one,data,now);
  assert.deepEqual(one,two);
  assert.deepEqual(merge(two,{device,days:[['2026-05-01',1,0,0,0,0,0,0]]},now),one);
  const both=merge(one,{device:'a'+device.slice(1),days},now);
  assert.equal(allowance('Community',false,both,now).equivalent.render,22);
  const excess=merge(both,{device,days:[['2026-05-01',123,0,0,0,0,0,0]]},now);
  assert.equal(allowance('Community',false,excess,now).agent.remaining,60);
});
test('usage payload admits only dated daily counters without identifiers, files or grant fields',()=>{
  assert.equal(report(data,now),true);
  for(const value of [null,[],{}, {...data,owner:true},{...data,plan:'Studio'},{...data,path:'private'},
    {...data,device:'__proto__'},{device,days:[days[0],days[0]]},{device,days:[]}])assert(!report(value,now));
  for(const bad of ['2026-04-31','2026-05-03','2025-05-01','not-date'])assert(!report({device,days:[[bad,0,0,0,0,0,0,1]]},now));
  for(const bad of [-1,2.1,null,{},'free',1e9])assert(!report({device,days:[['2026-05-01',bad,0,0,0,0,0,1]]},now));
});

const S=S=>({S});
const claims={iss:'issuer',aud:'test',token_use:'id',sub:device,email:'test@example.invalid',email_verified:true,
  'cognito:username':'Google_987',identities:[{providerName:'Google',providerType:'Google',userId:'987'}]};
const event={requestContext:{authorizer:{jwt:{claims}}},routeKey:'GET /me/usage',
  headers:{authorization:'Bearer fixture.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture'}};
const active={email:S(claims.email),userName:S('Google_987'),status:S('active'),plan:S('Community'),role:S('global-admin')};
const patch={...event,routeKey:'PATCH /me/usage',body:JSON.stringify(data)};
function service(options={}){
  let row,trial,reads=0,writes=0;
  const receipts=[];
  const env={CATALOG:'catalog',MEMBERS:'members',ISSUER:'issuer',OAUTH_CLIENT:'test'};
  class Command{constructor(input){this.ops=input.TransactItems;}}
  class DynamoDBClient{
    async send({ops}){
      if(ops[0].Get){
        reads++;
        assert.equal(ops[0].Get.Key.id.S,device);
        assert.equal(ops[1].Get.Key.id.S,'!owner');
        return {Responses:[{Item:reads>1&&options.changed?options.changed:options.member||active},
          {Item:{memberId:S(options.owner||device)}},{Item:row},{Item:trial},{Item:options.paid},{Item:options.settled}]};
      }
      writes++;
      assert.equal(ops[0].ConditionCheck.TableName,'members');
      assert(ops.length>=2);
      if(writes===1&&options.conflict)throw Object.assign(Error('conflict'),{name:'TransactionCanceledException'});
      for(const {Put:put,ConditionCheck:check} of ops.slice(1)){
        if(check)continue;
        assert.equal(put.TableName,'catalog');
        const item=put.Item;
        if(item.pk.S==='USAGE#'+device)row=item;
        else{
          assert.equal(item.pk.S,'TRIAL#'+device);
          assert(!item.pilotExpiresAt);
          if(item.sk.S==='PACKS1')trial=item;
          else{
            assert.equal(put.ConditionExpression,'attribute_not_exists(pk)');
            receipts.push(item);
          }
        }
      }
    }
  }
  const sdk={DynamoDBClient,TransactGetItemsCommand:Command,TransactWriteItemsCommand:Command};
  const handler={};
  new Function('require','exports','process','Date',Resources.Usage.Properties.Code.ZipFile)(
    name=>name==='node:crypto'?require(name):sdk,handler,{env},class extends Date{static now(){return options.clock??now;}});
  return {read:handler.handler,stats:()=>({reads,writes,row,trial,receipts})};
}
test('bundled Lambda derives grant from both owner marker and role and commits only once',async()=>{
  const s=service();
  assert.equal(JSON.parse((await s.read(event)).body).owner,true);
  const a=await s.read(patch);
  assert.equal(a.statusCode,200);
  assert.equal(JSON.parse(a.body).render.remaining,100000);
  assert.equal(JSON.parse(a.body).equivalent.render,11);
  assert.deepEqual(await s.read(patch),a);
  assert.equal(s.stats().writes,1);
  assert.equal(Number(s.stats().row.pilotExpiresAt.N),Date.parse('2026-06-08')/1000);
  assert.deepEqual(Resources.Catalog.Properties.TimeToLiveSpecification,{Enabled:true,AttributeName:'pilotExpiresAt'});
  for(const partial of [{member:{...active,role:S('member')}},{owner:'different'}]){
    const p=JSON.parse((await service(partial).read(event)).body);
    assert.equal(p.owner,false);
    assert.equal(p.privateGeneration,false);
  }
});
test('access and report validation precede any writes, suspension wins a race',async()=>{
  const s=service();
  assert.equal((await s.read({})).statusCode,403);
  assert.equal((await s.read({...patch,body:'{"plan":"Studio"}'})).statusCode,400);
  assert.equal(s.stats().reads,0);
  const suspended={...active,status:S('suspended')};
  const conflict=service({conflict:true,changed:suspended});
  assert.equal((await conflict.read(patch)).statusCode,403);
  assert.equal(conflict.stats().row,undefined);
  const retry=service({conflict:true});
  assert.equal((await retry.read(patch)).statusCode,200);
  assert.equal(retry.stats().writes,2);
});

test('a ninth installation cannot silently evict an active installation',()=>{
  let devices={};
  for(let i=0;i<8;i++)devices=merge(devices,{...data,device:i+device.slice(1)},now);
  assert.equal(merge(devices,{...data,device:'9'+device.slice(1)},now),null);
  assert.equal(allowance('Community',false,devices,now).equivalent.render,88);
});

const order=(changes={})=>({...event,routeKey:'POST /me/usage',
  body:JSON.stringify({pool:'agent',revision:'0',cents:350,...changes})});
test('server quotes integer cents by plan, only the owner may confirm a free test',async()=>{
  for(const [plan,price] of Object.entries({Community:500,Creator:450,Workshop:400,Studio:350})){
    const s=service({member:{...active,role:S('member'),plan:S(plan)}});
    const {extra}=JSON.parse((await s.read(event)).body);
    assert.deepEqual(extra.prices,{agent:price,render:price*2});
    assert.equal((await s.read(order({cents:price}))).statusCode,403);
    assert.equal(s.stats().writes,0);
  }
  const s=service();
  assert.equal((await s.read(order({amount:100}))).statusCode,400);
  assert.equal((await s.read(order({pool:'constructor'}))).statusCode,400);
  assert.equal((await s.read(order({cents:1}))).statusCode,409);
  assert.equal(s.stats().writes,0);
  const lost=service({conflict:true,changed:{...active,role:S('member')}});
  assert.equal((await lost.read(order())).statusCode,403);
  assert.equal(lost.stats().trial,undefined);
});
test('one receipt per revision, personal overage never spends packs, carry across reset and idle TTL',async()=>{
  const options={conflict:true,paid:{agent:{N:'900'},render:{N:'50'}}};
  const s=service(options);
  const read=async e=>{
    const r=await s.read(e);
    assert.equal(r.statusCode,200);
    return JSON.parse(r.body);
  };
  const first=await read(order());
  assert.equal((await s.read(order())).statusCode,409);
  const second=await read(order({revision:first.extra.revision,pool:'render',cents:700}));
  assert.deepEqual(second.extra.test,{agent:500,render:500});
  assert.equal(s.stats().receipts.length,2);
  const submit=(agent,render)=>read({...patch,body:JSON.stringify({device,days:[['2026-05-02',agent,0,0,0,0,0,render]]})});
  assert.deepEqual((await submit(100200,100000)).extra,second.extra);
  const spent=await submit(100202,100005);
  assert.deepEqual(spent.extra,second.extra);
  assert.equal(spent.equivalent.agent,100202);
  assert.equal(spent.agent.remaining,100000);
  assert.equal(spent.bonus.remaining,200);
  assert.deepEqual(await submit(100202,100005),spent);
  assert.deepEqual(spent.extra.purchased,{agent:900,render:50});
  options.clock=Date.parse('2026-06-01');
  const fresh=await read(event);
  assert.equal(fresh.agent.remaining,100000);
  assert.equal(fresh.render.remaining,100000);
  assert.deepEqual(fresh.extra,spent.extra);
  assert.equal(fresh.equivalent.agent+fresh.equivalent.render,0);
  options.clock=Date.parse('2027-01-01');
  assert.deepEqual((await read(event)).extra,spent.extra);
});
test('only trusted hosted totals spend grants alongside pre-upgrade local history',async()=>{
  const s=service({settled:{counters:S(JSON.stringify({provider:{'2026-05-01':[202,0,0,0,0,0,5]}}))}});
  const a=JSON.parse((await s.read(patch)).body);
  assert.equal(a.bonus.remaining,0);
  assert.equal(a.agent.remaining,99998);
  assert.equal(a.render.remaining,99995);
  assert.deepEqual(a.activity,[{day:'2026-05-01',agent:2,bonus:200,render:5}]);
  assert.equal(a.equivalent.agent,14);
  assert.equal(a.equivalent.render,11);
  for(const field of ['hosted','funding','paid','settled','equivalent','activity']){
    assert.equal((await s.read({...patch,body:JSON.stringify({...data,[field]:true})})).statusCode,400);
  }
  assert.deepEqual(JSON.parse((await s.read(event)).body),a);
});
