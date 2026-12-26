'use strict';
// Shared by the web callback, the enrolled Mac's first profile read and the
// private operator tool. Only a verified identity can reach this function.
const inviteKey=email=>'!i#'+require('node:crypto').createHash('sha256')
  .update(email.trim().toLowerCase()).digest('base64url');

async function admit(db,commands,update,email){
  const {UpdateItemCommand,TransactWriteItemsCommand,GetItemCommand}=commands;
  const existing=()=>db.send(new UpdateItemCommand({...update,ReturnValues:'ALL_NEW',
    ReturnValuesOnConditionCheckFailure:'ALL_OLD'}));
  try{return (await existing()).Attributes;}
  catch(e){
    // A suspended account or changed identity can never consume an invitation.
    if(e.name!=='ConditionalCheckFailedException'||e.Item)throw e;
  }
  const {TableName,Key}=update;
  const key=S=>({TableName,Key:{id:{S}}});
  const create={...update,ConditionExpression:'attribute_not_exists(id)'};
  // Reuse the default role, plan, status and opt-out expressions from login.
  try{
    await db.send(new TransactWriteItemsCommand({TransactItems:[
      {ConditionCheck:{...key('!admission'),ConditionExpression:'accepting = :yes',
        ExpressionAttributeValues:{':yes':{BOOL:true}}}},
      {Update:{...key(inviteKey(email)),UpdateExpression:'SET claimedBy=:id REMOVE invited',
        ConditionExpression:'invited = :yes AND attribute_not_exists(claimedBy)',
        ExpressionAttributeValues:{':yes':{BOOL:true},':id':Key.id}}},
      {Update:create}
    ]}));
  }catch(e){
    if(e.name!=='TransactionCanceledException')throw e;
    // A concurrent first login for the same subject may have won.
    const row=(await db.send(new GetItemCommand({TableName,Key,ConsistentRead:true}))).Item;
    if(row)return (await existing()).Attributes;
    if(e.CancellationReasons?.some(r=>r.Code==='ConditionalCheckFailed'))return;
    throw e;
  }
  return (await existing()).Attributes;
}
module.exports={admit,inviteKey};
