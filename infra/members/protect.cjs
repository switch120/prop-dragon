'use strict';
// Mark legacy addresses as claimed without modifying a single member row.
// Operator-only. No emails, IDs or invitation hashes in the report.
const {cli}=require('./bootstrap.cjs');
const {inviteKey}=require('../admission.cjs');
function protect(config,aws=cli(config)){
  const {account,region,apply}=config;
  if(!/^\d{12}$/.test(account)||region!=='us-east-1'||aws('sts','get-caller-identity').Account!==account)
    throw Error('Wrong account or region');
  const [stack]=aws('cloudformation','describe-stacks',{StackName:'prop-dragon-members'}).Stacks;
  const TableName=stack.Outputs.find(o=>o.OutputKey==='TableName')?.OutputValue;
  if(!TableName)throw Error('Missing directory');
  const key=S=>({TableName,Key:{id:{S}}});
  const get=id=>aws('dynamodb','get-item',{...key(id),ConsistentRead:true}).Item;
  if((apply||config.requirePaused)&&get('!admission')?.accepting?.BOOL!==false)throw Error('Pause admissions before applying');
  const seats=new Map(),missing=[];
  let cursor;
  do{
    const page=aws('dynamodb','scan',{TableName,ConsistentRead:true,ExclusiveStartKey:cursor,
      ProjectionExpression:'id,email',FilterExpression:'attribute_exists(#r)',ExpressionAttributeNames:{'#r':'role'}});
    for(const row of page.Items){
      if(!row.id?.S||!row.email?.S)throw Error('Malformed member');
      const seat=inviteKey(row.email.S);
      if(seats.has(seat)&&seats.get(seat).id.S!==row.id.S)throw Error('Duplicate member email. Review privately.');
      seats.set(seat,row);
    }
    cursor=page.LastEvaluatedKey;
  }while(cursor);
  for(const [seat,row] of seats){
    const item=get(seat);
    if(item?.claimedBy?.S===row.id.S)continue;
    if(item?.claimedBy||item?.invited?.BOOL)throw Error('Conflicting seat. Review privately.');
    missing.push([seat,row]);
  }
  if(apply)for(const [seat,row] of missing)aws('dynamodb','transact-write-items',{TransactItems:[
    {ConditionCheck:{...key('!admission'),ConditionExpression:'accepting=:off',ExpressionAttributeValues:{':off':{BOOL:false}}}},
    {ConditionCheck:{...key(row.id.S),ConditionExpression:'email=:e AND attribute_exists(#r)',
      ExpressionAttributeNames:{'#r':'role'},ExpressionAttributeValues:{':e':row.email}}},
    {Update:{...key(seat),ConditionExpression:'attribute_not_exists(claimedBy) AND (attribute_not_exists(id) OR invited=:off)',
      UpdateExpression:'SET claimedBy=:id REMOVE invited',ExpressionAttributeValues:{':off':{BOOL:false},':id':row.id}}}
  ]});
  return {members:seats.size,missing:missing.length,protected:apply?missing.length:0};
}
if(require.main===module){
  try{console.log(JSON.stringify(protect({account:process.env.PD_IDENTITY_ACCOUNT,region:'us-east-1',
    profile:process.env.AWS_PROFILE||'personal',apply:process.argv[2]==='--apply',requirePaused:process.argv[2]==='--require-paused'})));}
  catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={protect};
