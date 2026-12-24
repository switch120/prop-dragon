'use strict';
// Operator-only tool. This is intentionally excluded from the app and Lambda.
const { parseArgs } = require('node:util');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { randomUUID } = require('node:crypto');

function cli({profile,region}) {
  return (service, action, input = {}) => {
    // Keep transaction values out of process arguments and AWS SDK error logs.
    const dir = mkdtempSync(join(tmpdir(),'pd-owner-'));
    const file = join(dir, 'request.json');
    try {
      writeFileSync(file,JSON.stringify(input),{mode:0o600});
      const out = execFileSync('aws',[service,action,'--profile',profile,'--region',region,
        '--no-cli-pager','--no-paginate','--output','json','--cli-input-json','file://'+file],
        {encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:45000});
      return out.trim() ? JSON.parse(out) : {};
    } catch {
      throw Error('AWS ' + action + ' failed. Verify the profile, permissions, member and owner marker before retrying.');
    } finally { rmSync(dir,{recursive:true,force:true}); }
  };
}

function bootstrap(config, aws = cli(config)) {
  const {profile,region,stack,account,subject,email} = config;
  if (![profile,region,stack,account,subject,email].every(v => typeof v === 'string' && v.length) ||
      !/^[0-9]{12}$/.test(account) || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(subject) ||
      !/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw Error('Provide --profile --region --stack --account --subject (Cognito UUID) and --email.');
  }
  const operator = aws('sts','get-caller-identity');
  if (operator.Account !== account || !operator.Arn) throw Error('Wrong AWS account.');
  const [deployment] = aws('cloudformation','describe-stacks',{StackName:stack}).Stacks;
  const outputs = Object.fromEntries(deployment.Outputs.map(item => [item.OutputKey,item.OutputValue]));
  const {TableName,UserPoolId} = outputs;
  if (!TableName || !UserPoolId?.startsWith(region+'_')) throw Error('Wrong member stack or region.');
  const S = value => ({S:value});
  const Key = {id:S(subject)};
  const { Item } = aws('dynamodb','get-item',{TableName,Key,ConsistentRead:true});
  const username = Item?.userName?.S;
  if (Item?.id?.S !== subject || Item?.email?.S !== email.toLowerCase() ||
      Item?.role?.S !== 'member' || Item?.status?.S !== 'active' ||
      !/^google_[a-z0-9._-]+$/i.test(username)) {
    throw Error('No matching active member. Check the Cognito subject and verified address.');
  }
  const user = aws('cognito-idp','admin-get-user',{UserPoolId,Username:username});
  const attrs = Object.fromEntries(user.UserAttributes.map(a => [a.Name,a.Value]));
  let google;
  try { google = JSON.parse(attrs.identities).find(i => i.providerName === 'Google' && i.providerType === 'Google'); }
  catch { throw Error('No verified Google identity.'); }
  if (!user.Enabled || user.UserStatus !== 'EXTERNAL_PROVIDER' || user.Username !== username ||
      attrs.sub !== subject || attrs.email?.toLowerCase() !== email.toLowerCase() ||
      attrs.email_verified !== 'true' || !google?.userId ||
      ('google_'+google.userId).toLowerCase() !== username.toLowerCase()) {
    throw Error('The Cognito user does not match the intended verified Google identity.');
  }
  const now = S(new Date().toISOString());
  const result = aws('dynamodb','transact-write-items',{
    ClientRequestToken:randomUUID(), TransactItems:[
      {Put:{
        TableName, Item:{id:S('!owner'),memberId:S(subject),createdAt:now,operatorArn:S(operator.Arn)},
        ConditionExpression:'attribute_not_exists(id)'
      }},
      {Update:{
        TableName, Key, UpdateExpression:'SET #role=:admin, promotedAt=:now',
        ConditionExpression:'#role=:member AND #status=:active AND email=:email AND userName=:username',
        ExpressionAttributeNames:{'#role':'role','#status':'status'},
        ExpressionAttributeValues:{
          ':admin':S('global-admin'),':member':S('member'),':active':S('active'),
          ':email':S(email.toLowerCase()),':username':S(username),':now':now
        }
      }}
    ]
  });
  const confirmed=aws('dynamodb','get-item',{TableName,Key,ConsistentRead:true});
  if (confirmed.Item?.role?.S !== 'global-admin') {
    throw Error('Could not confirm the update. Inspect the owner marker before retrying.');
  }
  return result;
}

if (require.main === module) {
  try {
    const keys = ['profile','region','stack','account','subject','email'];
    const options = Object.fromEntries(keys.map(k => [k,{ type:'string' }]));
    bootstrap(parseArgs({options}).values);
    console.log('Global administrator verified. Refresh membership in Prop Dragon.');
  } catch (error) {
    console.error(error.message);
    process.exitCode=1;
  }
}
module.exports={bootstrap};
