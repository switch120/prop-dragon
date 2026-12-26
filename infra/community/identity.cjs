'use strict';
const {ISSUER,OAUTH_CLIENT}=process.env;
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
function provider(raw,email){
  const name=raw['cognito:username'];
  if(typeof name!=='string')return;
  if(name.toLowerCase()===email&&raw.identities===undefined)return 'email';
  if(!Array.isArray(raw.identities))return;
  for(const type of ['Google','SignInWithApple']){
    if(raw.identities.some(i=>i?.providerName===type&&i.providerType===type&&
      typeof i.userId==='string'&&/^[a-z0-9._-]+$/i.test(i.userId)&&
      (type+'_'+i.userId).toLowerCase()===name.toLowerCase()))return type;
  }
}
// API Gateway verifies signature and expiration but flattens nested identities.
// Match the original ID token against all security-relevant gateway claims.
function identity(event,expectedClient=OAUTH_CLIENT){
  const c=event.requestContext?.authorizer?.jwt?.claims;
  if(!c||!ISSUER||c.iss!==ISSUER||!expectedClient||c.aud!==expectedClient||c.token_use!=='id'||!uuid(c.sub)||
    ![true,'true'].includes(c.email_verified)||typeof c.email!=='string'||c.email.length>320||
    !/^[^\s@]+@[^\s@]+$/.test(c.email))return;
  const bearer=/^Bearer [\w-]+\.([\w-]+)\.[\w-]+$/i.exec(event.headers?.authorization??'');
  if(!bearer)return;
  let raw;
  try {raw=JSON.parse(Buffer.from(bearer[1],'base64url').toString());}catch{return;}
  if(!raw||!['iss','aud','sub','email','cognito:username','token_use','pd_member','pd_username','nonce'].every(k=>raw[k]===c[k])||
     ![true,'true'].includes(raw.email_verified))return;
  const email=c.email.toLowerCase(),method=provider(raw,email);
  if(!method)return;
  // Only the pool's pre-token Lambda can mint these non-attribute claims.
  const linked=c.pd_member!==undefined||c.pd_username!==undefined;
  if(linked&&(!uuid(c.pd_member)||c.pd_member===c.sub||typeof c.pd_username!=='string'||!c.pd_username))return;
  return {id:linked?c.pd_member:c.sub,email,userName:linked?c.pd_username:c['cognito:username'],method,subject:c.sub};
}
module.exports={identity,uuid};
