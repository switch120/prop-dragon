// Inlined into each public HTTP Lambda. The separate IAM-only registrar has
// no public route. API Gateway independently requires a valid Cognito JWT.
exports.protectedHandler=async event=>{
  const denied={statusCode:403,headers:{'cache-control':'no-store','content-type':'application/json'},
    body:JSON.stringify({error:'installation_required'})};
  const h=event.headers||{};
  const fields=h['x-prop-installation']?.split('.')||[];
  const [pub,time,nonce,signature]=fields;
  const now=Date.now();
  if(fields.length!==4||!process.env.DESKTOP_KEYS?.split(',').includes(pub)||
    !/^[\w-]{59}$/.test(pub)||!/^\d{13}$/.test(time)||Math.abs(now-Number(time))>60000||
    !/^[a-f0-9-]{36}$/.test(nonce)||!/^[\w-]{86}$/.test(signature)||
    !h.authorization||event.isBase64Encoded||!event.requestContext?.http?.method)return denied;
  const query=event.rawQueryString?'?'+event.rawQueryString:'';
  const bytes=Buffer.from(JSON.stringify(['pd1',time,nonce,event.requestContext.http.method,
    event.requestContext.domainName,event.rawPath,query,h.authorization,event.body??'']));
  try{
    const {verify}=require('node:crypto');
    if(!verify(null,bytes,{key:Buffer.from(pub,'base64url'),format:'der',type:'spki'},
      Buffer.from(signature,'base64url')))return denied;
  }catch{return denied;}
  try{
    const {UpdateItemCommand}=require('@aws-sdk/client-dynamodb');
    await db.send(new UpdateItemCommand({
      TableName:process.env.PROOFS,Key:{id:{S:nonce}},
      ConditionExpression:'attribute_not_exists(id)',UpdateExpression:'SET expiresAt = :ttl',
      ExpressionAttributeValues:{':ttl':{N:String(Math.floor(now/1000)+300)}}
    }));
  }catch(error){
    if(error.name==='ConditionalCheckFailedException')return denied;
    return {...denied,statusCode:503,body:JSON.stringify({error:'unavailable'})};
  }
  return exports.handler(event);
};
