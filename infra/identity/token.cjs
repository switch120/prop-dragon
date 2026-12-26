'use strict';
// Cognito V1 pre-token trigger. A secondary subject occupies its own directory
// key, so it cannot simultaneously win a first-login transaction. Never infer
// ownership from a matching address or write changes during sign-in.
const {DynamoDBClient,GetItemCommand}=require('@aws-sdk/client-dynamodb');
const db=new DynamoDBClient({maxAttempts:2});
exports.handler=async event=>{
  const {POOL,MEMBERS,WEB,DESKTOP}=process.env;
  if(event.userPoolId!==POOL||![WEB,DESKTOP].includes(event.callerContext.clientId))return event;
  const {sub,email,email_verified}=event.request.userAttributes;
  if(!sub||!email||email_verified!=='true')return event;
  const {Item}=await db.send(new GetItemCommand({TableName:MEMBERS,Key:{id:{S:sub}},ConsistentRead:true,
    ProjectionExpression:'linkedMember, linkedUsername, sourceUsername, linkedEmail'}));
  if(!Item?.linkedMember)return event;
  if(Item.sourceUsername?.S!==event.userName||Item.linkedEmail?.S!==email.toLowerCase()||
    !Item.linkedUsername?.S||Item.linkedMember.S===sub)throw Error('Sign-in link unavailable');
  event.response.claimsOverrideDetails={claimsToAddOrOverride:{
    pd_member:Item.linkedMember.S,pd_username:Item.linkedUsername.S}};
  return event;
};
