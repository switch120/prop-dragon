'use strict';
// Inspect public deployment settings only. No AWS writes, user records or
// local sign-in credentials. --connect updates the ignored desktop config.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const region = 'us-east-1';
const endpoint = /^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com$/;

function checkIdentity(identity, member, params, community) {
  assert.match(community.ApiUrl, endpoint);
  assert.match(member.ApiUrl, endpoint);
  assert.notEqual(member.ApiUrl, community.ApiUrl);
  assert.equal(community.ReuseMode, 'disabled');
  assert.equal(params.MembersTable, member.TableName);
  assert.equal(params.UserPoolId, member.UserPoolId);
  assert.equal(params.ClientId, member.ClientId);
  assert.equal(identity.apiUrl, member.ApiUrl);
  assert.equal(identity.issuer, 'https://cognito-idp.'+region+'.amazonaws.com/'+member.UserPoolId);
  assert.equal(identity.clientId, member.ClientId);
  if (Object.hasOwn(identity, 'communityUrl')) assert.equal(identity.communityUrl, community.ApiUrl);
}

function verify([profile, account, mode, ...rest]) {
  if (!profile || !/^\d{12}$/.test(account) || rest.length || (mode && mode !== '--connect'))
    throw Error('Use node infra/community/verify.cjs AWS_PROFILE ACCOUNT_ID [--connect]');
  function aws(...args) {
    return JSON.parse(execFileSync('aws', ['--profile', profile, '--region', region, '--no-cli-pager',
      '--output', 'json', ...args], {encoding:'utf8', timeout:30000}));
  }
  assert.equal(aws('sts', 'get-caller-identity').Account, account);
  function stack(name) {
    const [s] = aws('cloudformation', 'describe-stacks', '--stack-name', name).Stacks;
    assert.ok(['CREATE_COMPLETE','UPDATE_COMPLETE'].includes(s.StackStatus));
    return {outputs:Object.fromEntries(s.Outputs.map(o => [o.OutputKey,o.OutputValue])),
      params:Object.fromEntries((s.Parameters || []).map(o => [o.ParameterKey,o.ParameterValue]))};
  }
  const {outputs:member,params:memberParams} = stack('prop-dragon-members');
  const {outputs:c, params} = stack('prop-dragon-community');
  assert.ok(memberParams.DesktopKeys&&member.ProofTable);
  assert.equal(params.DesktopKeys,memberParams.DesktopKeys);
  assert.equal(params.ProofTable,member.ProofTable);
  const memberTemplate=aws('cloudformation','get-template','--stack-name','prop-dragon-members','--template-stage','Original').TemplateBody;
  assert.equal(memberTemplate.trim(),require('../members/template.cjs').trim(),'Member template drift');
  const template = aws('cloudformation', 'get-template', '--stack-name', 'prop-dragon-community',
    '--template-stage','Original').TemplateBody;
  assert.deepEqual(typeof template === 'string' ? JSON.parse(template) : template, require('./template.cjs'),
    'The deployed Community template differs from the local source.');
  const file = path.resolve(__dirname, '../../desktop/identity.json');
  assert.ok(fs.lstatSync(file).isFile());
  const original = fs.readFileSync(file, 'utf8');
  const identity = JSON.parse(original);
  checkIdentity(identity, member, params, c);
  const table = (...a) => aws('dynamodb', ...a, '--table-name', c.CatalogName);
  const {Table:t} = table('describe-table');
  assert.equal(t.TableStatus, 'ACTIVE');
  assert.equal(t.BillingModeSummary.BillingMode, 'PAY_PER_REQUEST');
  assert.deepEqual(t.OnDemandThroughput, {MaxReadRequestUnits:50,MaxWriteRequestUnits:50});
  const ttl = table('describe-time-to-live').TimeToLiveDescription;
  assert.equal(ttl.AttributeName,'pilotExpiresAt');
  assert.ok(['ENABLED','ENABLING'].includes(ttl.TimeToLiveStatus));
  const recovery = table('describe-continuous-backups').ContinuousBackupsDescription.PointInTimeRecoveryDescription;
  assert.equal(recovery.PointInTimeRecoveryStatus, 'ENABLED');
  assert.equal(recovery.RecoveryPeriodInDays, 35);
  console.log('Membership matches. Catalog active with on-demand limits and 35 days of recovery.');

  const s3 = action => aws('s3api', action, '--bucket', c.StorageName, '--expected-bucket-owner', account);
  assert.deepEqual(s3('get-public-access-block').PublicAccessBlockConfiguration,
    {BlockPublicAcls:true,IgnorePublicAcls:true,BlockPublicPolicy:true,RestrictPublicBuckets:true});
  assert.equal(s3('get-bucket-policy-status').PolicyStatus.IsPublic, false);
  assert.equal(s3('get-bucket-versioning').Status, 'Enabled');
  const [rule] = s3('get-bucket-encryption').ServerSideEncryptionConfiguration.Rules;
  assert.equal(rule.ApplyServerSideEncryptionByDefault.SSEAlgorithm, 'AES256');
  const {OriginAccessControl:origin} = aws('cloudfront', 'get-origin-access-control', '--id', c.OriginControl);
  assert.equal(origin.OriginAccessControlConfig.SigningBehavior, 'always');
  console.log('Bucket private, versioned and encrypted. Origin signing required.');

  const api = op => aws('apigatewayv2', op, '--api-id', new URL(c.ApiUrl).hostname.split('.')[0]).Items;
  const [auth] = api('get-authorizers');
  assert.equal(auth.AuthorizerType, 'JWT');
  assert.equal(auth.JwtConfiguration.Issuer, identity.issuer);
  assert.deepEqual(auth.JwtConfiguration.Audience, [identity.clientId]);
  const routes = api('get-routes');
  assert.deepEqual(routes.map(r => r.RouteKey).sort(), ['GET /me/generation','GET /me/usage','PATCH /me/generation','PATCH /me/usage','POST /me/usage']);
  assert.ok(routes.every(r => r.AuthorizationType === 'JWT' && r.AuthorizerId === auth.AuthorizerId));
  const variables = aws('lambda','get-function-configuration','--function-name',c.RegistrarFunction,
    '--query','Environment.Variables.{providers:PROVIDERS,terms:TERMS_VERSION}');
  assert.deepEqual(variables, {providers:'[]',terms:''});
  console.log('Only authenticated privacy and usage routes are exposed. Registration disabled.');

  if (mode === '--connect' && !identity.communityUrl) {
    const tmp = file+'.'+randomUUID();
    assert.ok(fs.lstatSync(file).isFile() && fs.readFileSync(file, 'utf8') === original);
    fs.writeFileSync(tmp, JSON.stringify({...identity, communityUrl:c.ApiUrl},null,2)+'\n', {flag:'wx', mode:0o600});
    fs.renameSync(tmp, file);
    console.log('Added communityUrl to desktop/identity.json. Rebuild the desktop package.');
  } else console.log(identity.communityUrl ? 'Desktop configuration matches.' : 'Desktop endpoint omitted.');
}

if (require.main === module) verify(process.argv.slice(2));
module.exports = {checkIdentity};
