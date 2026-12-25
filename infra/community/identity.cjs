'use strict';
const {ISSUER,OAUTH_CLIENT}=process.env;
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
// Match the member service. The API Gateway authorizer verifies the token.
// Nested identities are flattened at the gateway, so compare the original
// bearer claims with the verified claims before checking the Google identity.
function identity(event,expectedClient=OAUTH_CLIENT){
  const c=event.requestContext?.authorizer?.jwt?.claims;
  if(!c||c.iss!==ISSUER||!expectedClient||c.aud!==expectedClient||c.token_use!=='id'||!uuid(c.sub)||
    ![true,'true'].includes(c.email_verified)||typeof c.email!=='string'||c.email.length>320||
    !/^[^\s@]+@[^\s@]+$/.test(c.email))return;
  const userName=c['cognito:username'];
  if(typeof userName!=='string'||!/^google_[a-z0-9._-]+$/i.test(userName))return;
  const bearer=/^Bearer [\w-]+\.([\w-]+)\.[\w-]+$/i.exec(event.headers?.authorization??'');
  if(!bearer)return;
  let raw;
  try {raw=JSON.parse(Buffer.from(bearer[1],'base64url').toString());}catch{return;}
  if(!raw||!['iss','aud','sub','email','cognito:username','token_use'].every(k=>raw[k]===c[k])||
     ![true,'true'].includes(raw.email_verified)||!Array.isArray(raw.identities)||
     !raw.identities.some(i=>i?.providerName==='Google'&&i.providerType==='Google'&&i.userId&&
       ('google_'+i.userId).toLowerCase()===userName.toLowerCase()))return;
  return {id:c.sub,email:c.email.toLowerCase(),userName};
}

module.exports={identity,uuid};
