'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const animals=require('../shared/wildlife.json');

test('wildlife has one preview per original and portable credits for all clips',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../ui/wildlife-pictures.ts'),'utf8');
  const previews=JSON.parse(src.slice(src.indexOf('{'),src.lastIndexOf('}')+1));
  assert.equal(animals.length,40);
  assert.deepEqual(Object.keys(previews).sort(),animals.map(a=>a.id).sort());
  assert.equal(new Set(animals.map(a=>a.version)).size,40);
  assert.equal(animals.flatMap(a=>a.clips).length,224);
  for(const item of animals){
    assert.match(item.id,/^grove-[a-z0-9-]+$/);
    assert.match(item.version,/^[a-f0-9]{64}$/);
    assert.match(item.sourceHash,/^[a-f0-9]{64}$/);
    assert.match(item.original,/^[^/\\:]+\.glb$/);
    assert.match(item.scene,/^[^/\\:]+\.blend$/);
    assert.ok(item.bytes>0&&item.bytes<=4000000&&item.joints&&item.skins&&item.clips.length);
    assert.ok(item.byline&&item.origin&&item.license);
    assert.match(previews[item.id],/^data:image\/webp;base64,UklGR/);
  }
});

test('Starter can only read private originals within the pilot prefix',()=>{
  const {Resources}=require('../infra/starter/template.cjs');
  const policies=Resources.Role.Properties.Policies.flatMap(p=>p.PolicyDocument.Statement);
  // Inspect both branches so a conditional S3 grant cannot evade this check.
  const grants=statement=>statement['Fn::If']
    ?statement['Fn::If'].slice(1).flatMap(grants)
    :statement.Ref==='AWS::NoValue'?[]:[statement];
  assert.equal(Resources.ProjectFiles.DeletionPolicy,'Retain');
  assert.deepEqual(Object.values(Resources.ProjectFiles.Properties.PublicAccessBlockConfiguration),[true,true,true,true]);
  assert.deepEqual(policies.flatMap(grants).filter(p=>JSON.stringify(p.Action).includes('s3:')),[
    {Effect:'Allow',Action:['s3:GetObject','s3:PutObject','s3:DeleteObject'],Resource:{'Fn::Sub':'arn:aws:s3:::${ProjectFiles}/*'}},
    {Effect:'Allow',Action:'s3:GetObject',Resource:{'Fn::Sub':'arn:aws:s3:::${CommunityBucket}/pilot/wildlife/v1/*'}}
  ]);
});
