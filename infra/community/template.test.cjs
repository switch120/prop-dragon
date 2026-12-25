'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Resources:r} = require('./template.cjs');
const {checkIdentity} = require('./verify.cjs');
const ofType = type => Object.values(r).filter(item => item.Type === type).map(item => item.Properties);

test('the only API routes and invoke grants target authenticated privacy and usage handlers', () => {
  const routes = ofType('AWS::ApiGatewayV2::Route');
  assert.deepEqual(routes.map(route => route.RouteKey).sort(), ['GET /me/generation','GET /me/usage','PATCH /me/generation','PATCH /me/usage','POST /me/usage']);
  for (const route of routes) {
    assert.equal(route.AuthorizationType,'JWT');
    assert.deepEqual(route.AuthorizerId,{Ref:'Auth'});
    assert.deepEqual(route.Target,{'Fn::Sub':route.RouteKey.endsWith('usage')?'integrations/${UsageIntegration}':'integrations/${Integration}'});
  }
  assert.deepEqual(r.Integration.Properties.IntegrationUri,{'Fn::GetAtt':['Privacy','Arn']});
  const permissions = ofType('AWS::Lambda::Permission');
  assert.equal(permissions.length,5);
  for (const grant of permissions) {
    assert.deepEqual(grant.FunctionName,{Ref:grant.SourceArn['Fn::Sub'].endsWith('usage')?'Usage':'Privacy'});
    assert.equal(grant.Principal,'apigateway.amazonaws.com');
    assert.match(grant.SourceArn['Fn::Sub'],/\/(GET|PATCH|POST)\/me\/(generation|usage)$/);
  }
  assert.equal(ofType('AWS::Lambda::Url').length,0);
});

test('rendered registrar is self-contained and cannot register any jobs in this deployment', async () => {
  const {Code,Environment} = r.Registrar.Properties;
  const handler = {}, calls = [];
  const sdk = {DynamoDBClient:class {send(cmd){calls.push(cmd);}}};
  new Function('exports','require','process',Code.ZipFile)(handler, name => {
    assert.equal(name,'@aws-sdk/client-dynamodb');
    return sdk;
  },{env:Environment.Variables});
  const result = await handler.handler({jobId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
  assert.deepEqual(result,{registered:false,listed:false,reason:'disabled'});
  assert.deepEqual(calls,[]);
  assert.equal(Environment.Variables.TERMS_VERSION,'');
  assert.equal(Environment.Variables.PROVIDERS,'[]');
});

test('no function has object access, evidence writes, scans or membership edits', () => {
  for (const name of ['PrivacyRole','RegistrarRole','UsageRole']) {
    const policies = r[name].Properties.Policies.flatMap(p => p.PolicyDocument.Statement);
    for (const {Action,Resource,Condition} of policies) {
      for (const action of Action) {
        if (['logs:CreateLogStream','logs:PutLogEvents'].includes(action)) continue;
        if(action==='dynamodb:UpdateItem'){
          assert.notEqual(name,'RegistrarRole');
          assert.match(Resource['Fn::Sub'],/table\/\$\{ProofTable\}$/);
          continue;
        }
        assert.ok(['dynamodb:GetItem','dynamodb:ConditionCheckItem','dynamodb:PutItem'].includes(action));
        if (action === 'dynamodb:PutItem') {
          assert.deepEqual(Resource,{'Fn::GetAtt':['Catalog','Arn']});
          assert.deepEqual(Condition['ForAllValues:StringLike']['dynamodb:LeadingKeys'],
            name === 'PrivacyRole' ? ['MEMBER#*'] : name==='UsageRole' ? ['USAGE#*','TRIAL#*'] : ['ASSET#*','OWNER#*','BROWSE#*']);
          assert.equal(Condition.Null['dynamodb:LeadingKeys'],'false');
          assert.ok(Condition['ForAnyValue:StringEquals']['dynamodb:EnclosingOperation'].includes('TransactWriteItems'));
        }
      }
    }
  }
});

test('both stores survive stack replacement, block public delivery and have recovery configured', () => {
  for (const store of [r.Catalog, r.Objects]) {
    assert.equal(store.DeletionPolicy,'Retain');
    assert.equal(store.UpdateReplacePolicy,'Retain');
  }
  assert.equal(r.Catalog.Properties.BillingMode,'PAY_PER_REQUEST');
  assert.deepEqual(r.Catalog.Properties.PointInTimeRecoverySpecification,
    {PointInTimeRecoveryEnabled:true, RecoveryPeriodInDays:35});
  const bucket = r.Objects.Properties;
  assert.deepEqual(bucket.PublicAccessBlockConfiguration,
    {BlockPublicAcls:true,BlockPublicPolicy:true,IgnorePublicAcls:true,RestrictPublicBuckets:true});
  assert.equal(bucket.VersioningConfiguration.Status,'Enabled');
  assert.equal(bucket.BucketEncryption.ServerSideEncryptionConfiguration[0].ServerSideEncryptionByDefault.SSEAlgorithm,'AES256');
  assert.deepEqual(r.BucketPolicy.Properties.PolicyDocument.Statement.map(s=>s.Effect),['Deny']);
  assert.equal(ofType('AWS::CloudFront::Distribution').length,0);
});

test('connecting a desktop rejects mismatched identities, existing URLs and untrusted origins', () => {
  const member = {UserPoolId:'us-east-1_Test',ClientId:'app',TableName:'directory',
    ApiUrl:'https://members.execute-api.us-east-1.amazonaws.com'};
  const params = {...member,MembersTable:'directory'};
  const community = {ApiUrl:'https://catalog.execute-api.us-east-1.amazonaws.com',ReuseMode:'disabled'};
  const config = {issuer:'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_Test',
    apiUrl:member.ApiUrl, clientId:'app'};
  checkIdentity(config,member,params,community);
  checkIdentity({...config,communityUrl:community.ApiUrl},member,params,community);
  for (const patch of [{issuer:'other'},{clientId:'other'},{apiUrl:community.ApiUrl},{communityUrl:'other'}])
    assert.throws(()=>checkIdentity({...config,...patch}, member, params, community));
  assert.throws(()=>checkIdentity(config, member, {...params,MembersTable:'other'}, community));
  for (const ApiUrl of [member.ApiUrl,'http://unsafe.test',community.ApiUrl+'.invalid',community.ApiUrl+'/path'])
    assert.throws(()=>checkIdentity(config,member,params,{...community,ApiUrl}));
});

test('Usage can only read paid balances and has no checkout provider',()=>{
  const rules=r.UsageRole.Properties.Policies.flatMap(p=>p.PolicyDocument.Statement)
    .filter(rule=>rule.Condition?.['ForAllValues:StringLike']?.['dynamodb:LeadingKeys'].includes('PAID#*'));
  assert.deepEqual(rules.map(rule=>rule.Action),[['dynamodb:GetItem']]);
  assert.doesNotMatch(r.Usage.Properties.Code.ZipFile,/stripe|checkout\.sessions/i);
  assert.ok(Buffer.byteLength(JSON.stringify(require('./template.cjs')))<51200);
});
