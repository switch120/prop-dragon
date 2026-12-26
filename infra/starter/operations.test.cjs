'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {budget,save,storageFailure}=require('./health.cjs');
const template=require('./template.cjs');
test('recovery is opt-in, protects the right data and never expires a current project file',()=>{
  const members=require('../members/template.cjs');
  assert.match(members,/DirectoryRecovery:[\s\S]*?Default: 'no'/);
  assert.match(members,/Directory:[\s\S]*?RecoverDirectory[\s\S]*?PointInTimeRecoveryEnabled: true, RecoveryPeriodInDays: 7/);
  assert.doesNotMatch(members.split('  Directory:')[0],/PointInTimeRecoverySpecification/);
  const bucket=template.Resources.ProjectFiles;
  assert.equal(template.Parameters.ProjectRecovery.Default,'no');
  assert.equal(bucket.DeletionPolicy,'Retain');
  assert.equal(bucket.UpdateReplacePolicy,'Retain');
  for(const k of ['VersioningConfiguration','LifecycleConfiguration']){
    const [condition,value,disabled]=bucket.Properties[k]['Fn::If'];
    assert.equal(condition,'EnableProjectRecovery');
    assert.equal(disabled.Ref,'AWS::NoValue');
    if(k==='VersioningConfiguration')assert.equal(value.Status,'Enabled');
    else{
      assert.equal(value.Rules[0].NoncurrentVersionExpiration.NoncurrentDays,7);
      assert.equal(value.Rules[1].ExpiredObjectDeleteMarker,true);
      for(const rule of value.Rules)assert.ok(!('ExpirationInDays' in rule||'ExpirationDate' in rule));
    }
  }
});
test('alerts require an operator topic, with no subscriptions or personal dimensions',()=>{
  assert.equal(template.Parameters.AlertTopicArn.Default,'');
  const alarms=Object.values(template.Resources).filter(x=>x.Type==='AWS::CloudWatch::Alarm');
  assert.equal(alarms.length,7);
  for(const a of alarms){
    assert.equal(a.Condition,'EnableAlerting');
    assert.deepEqual(a.Properties.AlarmActions,[{Ref:'AlertTopicArn'}]);
    for(const d of a.Properties.Dimensions||[])assert.ok(['FunctionName','ApiId'].includes(d.Name));
  }
  assert.equal(Object.values(template.Resources).some(r=>r.Type.startsWith('AWS::SNS')),false);
});
test('operational signals report low allowance, ledger failures and failed saves without content',async()=>{
  const events=[],emit=event=>events.push(event);
  const limit=require('./pilot-limit.cjs');
  for(const n of [limit-2000001,limit-2000000,limit])await budget(async()=>({committedMicros:{N:String(n)}}),limit,emit);
  const error=Error('sensitive');
  const fail=async()=>{throw error;};
  await budget(fail,limit,emit);await budget(async()=>undefined,limit,emit);
  assert.deepEqual(events,['PDBalanceLow','PDBalanceLow','PDLedgerUnavailable','PDLedgerUnavailable']);
  events.length=0;
  const write={op:'projectSync',action:'commit',note:'sensitive'};
  for(const statusCode of [200,409,429,503]){
    const result={statusCode};
    assert.equal(await save(write,async()=>result,emit),result);
  }
  const storage=storageFailure(emit,(statusCode,error)=>({statusCode,error}));
  assert.deepEqual(storage(409,'sensitive','capacity'),{statusCode:409,error:'sensitive'});
  storage(409,'ordinary conflict');
  await assert.rejects(save({...write,action:'list'},fail,emit),error);
  await assert.rejects(save({op:'saveProject'},fail,emit),error);
  assert.deepEqual(events,Array(4).fill('PDSaveFailed'));
  for(const marker of ['PDSaveFailed','PDBalanceLow','PDLedgerUnavailable']){
    assert.ok(Object.values(template.Resources).some(v=>v.Properties.FilterPattern==='"'+marker+'"'));
  }
});
