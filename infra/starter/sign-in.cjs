'use strict';
const {randomBytes,createHash}=require('node:crypto');
const digest=value=>createHash('sha256').update(value).digest('base64url');
const S=S=>({S});
// No generated or temporary password, no invitation mail, no assertion that
// the operator verified the mailbox. Cognito verifies it on first code use.
async function prepare(email){
  if(process.env.SIGN_IN!=='yes')return false;
  const {CognitoIdentityProviderClient,AdminCreateUserCommand}=require('@aws-sdk/client-cognito-identity-provider');
  const client=new CognitoIdentityProviderClient({maxAttempts:2});
  try{
    await client.send(new AdminCreateUserCommand({UserPoolId:process.env.POOL,Username:email.toLowerCase(),
      MessageAction:'SUPPRESS',UserAttributes:[{Name:'email',Value:email.toLowerCase()}]}));
  }catch(e){if(e.name!=='UsernameExistsException')throw e;}
  return true;
}
// Two separate OAuth code exchanges. Only the verifier in this browser tab
// connects them. The second token must carry its digest as the signed nonce.
async function link(actor,r,claims,{MEMBERS,read,transaction,respond,fail,uuid}){
  const denied=()=>fail(403,'link_failed');
  if(process.env.SIGN_IN!=='yes'||actor.id!==actor.subject)return denied();
  const key=id=>({TableName:MEMBERS,Key:{id:S(id)}});
  const now=Math.floor(Date.now()/1000);
  if(!Number.isSafeInteger(Number(claims.auth_time))||Math.abs(now-Number(claims.auth_time))>600)return denied();
  const active='#s=:active AND email=:e AND userName=:u AND attribute_exists(#role)';
  const names={'#s':'status','#role':'role'};
  const values={':active':S('active'),':e':S(actor.email)};
  if(r.op==='startLink'){
    const secret=randomBytes(32).toString('base64url');
    await transaction([{Update:{...key(actor.id),ConditionExpression:active,ExpressionAttributeNames:names,
      UpdateExpression:'SET linkNonce=:nonce, linkUntil=:until',
      ExpressionAttributeValues:{...values,':u':S(actor.userName),':nonce':S(digest(secret)),':until':{N:String(now+600)}}}}]);
    if(actor.method!=='email')await prepare(actor.email);
    return respond(200,{secret,member:actor.id,method:actor.method});
  }
  if(r.op!=='finishLink'||!uuid(r.member)||actor.id===r.member||
    typeof r.secret!=='string'||!/^[-\w]{43}$/.test(r.secret)||claims.nonce!==digest(r.secret))return denied();
  const primary=await read(key(r.member));
  if(!primary?.userName?.S||primary.email?.S!==actor.email)return denied();
  try{
    await transaction([
      {Update:{...key(r.member),ConditionExpression:active+' AND linkNonce=:nonce AND linkUntil>:now',
        ExpressionAttributeNames:names,UpdateExpression:'REMOVE linkNonce, linkUntil',
        ExpressionAttributeValues:{...values,':u':primary.userName,':nonce':S(claims.nonce),':now':{N:String(now)}}}},
      {Update:{...key(actor.subject),ConditionExpression:'attribute_not_exists(id)',
        UpdateExpression:'SET linkedMember=:m, linkedUsername=:u, sourceUsername=:source, linkedEmail=:e',
        ExpressionAttributeValues:{':m':S(r.member),':u':primary.userName,':source':S(actor.userName),':e':S(actor.email)}}}
    ]);
  }catch(e){if(e.name==='TransactionCanceledException')return denied();throw e;}
  return respond(200,{linked:true});
}
module.exports={link,prepare};
