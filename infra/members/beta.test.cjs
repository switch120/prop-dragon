'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {beta}=require('./beta.cjs');
const {inviteKey}=require('../admission.cjs');
test('beta actions use the verified directory and guard consumed seats',()=>{
  const config={account:'123456789012',region:'us-east-1',stack:'members',profile:'fixture'};
  const calls=[];
  let Item;
  const aws=(service,action,args)=>{
    if(service==='sts')return {Account:config.account};
    if(service==='cloudformation')return {Stacks:[{Outputs:[
      {OutputKey:'TableName',OutputValue:'Directory'},{OutputKey:'UserPoolId',OutputValue:'us-east-1_fixture'}]}]};
    calls.push({action,...args});
    return {Item};
  };
  const run=(action,email)=>beta({...config,action,email},aws);
  assert.throws(()=>beta({...config,action:'resume',account:'123456789011'},aws),/Wrong AWS/);
  assert.throws(()=>run('allow','two@example.test\nother@example.test'));
  assert.equal(calls.length,0);
  assert.match(run('status'),/paused/);
  for(const action of ['pause','resume']){
    run(action);
    assert.equal(calls.at(-1).Key.id.S,'!admission');
    assert.equal(calls.at(-1).ExpressionAttributeValues[':value'].BOOL,action==='resume');
  }
  const address='One@example.test';
  run('allow',address);
  assert.equal(calls.at(-1).TableName,'Directory');
  assert.equal(calls.at(-1).Key.id.S,inviteKey(address.toLowerCase()));
  assert.equal(calls.at(-1).ConditionExpression,'attribute_not_exists(id) OR (invited = :no AND attribute_not_exists(claimedBy))');
  run('revoke',address);
  assert.match(calls.at(-1).ConditionExpression,/attribute_not_exists\(claimedBy\)/);
  Item={claimedBy:{S:'existing'}};
  assert.match(run('check',address),/Claimed/);
  assert.doesNotMatch(JSON.stringify(calls),/example.test/);
});
