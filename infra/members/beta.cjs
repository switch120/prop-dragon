'use strict';
// Operator only. Supplying an address reserves one seat and sends no mail.
const {parseArgs}=require('node:util');
const {readFileSync}=require('node:fs');
const {cli}=require('./bootstrap.cjs');
const {inviteKey}=require('../admission.cjs');

function beta(config,aws=cli(config)){
  const {profile,region,stack,account,action,email}=config;
  const seat=['allow','revoke','check'].includes(action);
  if(![profile,region,stack].every(x=>typeof x==='string'&&x.length) ||
     !/^\d{12}$/.test(account)||(!seat&&!['status','pause','resume','test-on','test-off'].includes(action)))
    throw Error('Use status, pause, resume, test-on, test-off, check, allow or revoke with --profile --region --stack --account.');
  if(seat&&(!email||email.length>254||!/^[^\s@]+@[^\s@]+$/.test(email)))
    throw Error('Supply one email address on standard input.');
  if(aws('sts','get-caller-identity').Account!==account)throw Error('Wrong AWS account.');
  const [deployment]=aws('cloudformation','describe-stacks',{StackName:stack}).Stacks;
  const {TableName,UserPoolId}=Object.fromEntries(deployment.Outputs.map(o=>[o.OutputKey,o.OutputValue]));
  if(!TableName||!UserPoolId?.startsWith(region+'_'))throw Error('Wrong member stack or region.');
  const key={TableName,Key:{id:{S:seat?inviteKey(email):'!admission'}}};
  if(['status','check'].includes(action)){
    const {Item}=aws('dynamodb','get-item',{...key,ConsistentRead:true});
    if(!seat)return !Item?.accepting?.BOOL?'New membership paused.':
      Item?.allowAethercode?.BOOL?'Accepting reserved addresses and verified aethercode.com testers.':'Accepting reserved addresses only.';
    return Item?.claimedBy?'Claimed. Manage the existing member separately.':
      Item?.invited?.BOOL?'Reserved.':'No pending reservation.';
  }
  if(action==='test-on'||action==='test-off'){
    aws('dynamodb','update-item',{...key,UpdateExpression:'SET allowAethercode = :value',
      ExpressionAttributeValues:{':value':{BOOL:action==='test-on'}}});
    return 'Verified aethercode.com exception '+(action==='test-on'?'enabled.':'disabled.');
  }
  if(action==='revoke'){
    aws('dynamodb','update-item',{...key,UpdateExpression:'SET invited=:no',ConditionExpression:'invited = :yes AND attribute_not_exists(claimedBy)',
      ExpressionAttributeValues:{':yes':{BOOL:true},':no':{BOOL:false}}});
    return 'Unused reservation revoked.';
  }
  if(action==='allow'){
    aws('dynamodb','update-item',{...key,ConditionExpression:'attribute_not_exists(id) OR (invited = :no AND attribute_not_exists(claimedBy))',
      UpdateExpression:'SET invited = :yes',ExpressionAttributeValues:{':yes':{BOOL:true},':no':{BOOL:false}}});
    return 'Address reserved. No email sent.';
  }
  aws('dynamodb','update-item',{...key,UpdateExpression:'SET accepting = :value',
    ExpressionAttributeValues:{':value':{BOOL:action==='resume'}}});
  return action==='resume'?'Admissions resumed. Check status for the test exception.':'New membership paused.';
}
if(require.main===module){
  try{
    const options=Object.fromEntries(['profile','region','stack','account'].map(k=>[k,{type:'string'}]));
    const {values,positionals}=parseArgs({options,allowPositionals:true});
    if(positionals.length!==1)throw Error('Provide one action. Pass addresses on standard input only.');
    const [action]=positionals;
    const email=['allow','revoke','check'].includes(action)?readFileSync(0,'utf8').trim():undefined;
    console.log(beta({...values,action,email}));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={beta};
