'use strict';
// The only data crossing the event bus is an invalidation. Re-read using the
// existing authenticated API including the installation check on Desktop.
function change(r,result){
  if(result?.statusCode!==200)return;
  if(r.op==='projectSync'){
    if(r.action==='linkFolder')return {kind:'projects'};
    if(r.action==='commit'&&!JSON.parse(result.body).conflict)return {kind:'assets',key:r.key};
  }
  if(['saveCreator','saveProject','deleteProject'].includes(r.op))return {kind:'projects'};
  if(['model','concept','assignCreation','duplicate','revise','rollback'].includes(r.op))return {kind:'creations'};
  if(['generateArt','approveArt'].includes(r.op))return {kind:'gallery',key:r.key};
}
async function publish(id,notice){
  const host=process.env.EVENT_HOST;
  if(!host||!notice)return 0;
  try{
    const {SignatureV4}=require('@smithy/signature-v4');
    const nodeCrypto=require('node:crypto');
    class Sha256 {
      constructor(key){this.hash=key?nodeCrypto.createHmac('sha256',key):nodeCrypto.createHash('sha256');}
      update(data){this.hash.update(data);}
      async digest(){return this.hash.digest();}
    }
    const signer=new SignatureV4({region:process.env.AWS_REGION,service:'appsync',sha256:Sha256,
      credentials:{accessKeyId:process.env.AWS_ACCESS_KEY_ID,secretAccessKey:process.env.AWS_SECRET_ACCESS_KEY,
        sessionToken:process.env.AWS_SESSION_TOKEN}});
    const body=JSON.stringify({channel:'/studio/'+id,events:[JSON.stringify(notice)]});
    const {headers}=await signer.sign({method:'POST',protocol:'https:',hostname:host,path:'/event',
      headers:{host,'content-type':'application/json'},body});
    const res=await fetch('https://'+host+'/event',{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(1600)});
    if(!res.ok||!(await res.json()).successful?.length)throw Error('Publish failed '+res.status);
    return 1;
  }catch(e){
    // Clients reconcile even if the bus is down. Never fail a committed edit.
    console.warn('Studio event unavailable',e.code||e.name,e.message?.startsWith('Publish failed')?e.message:'');
    return 0;
  }
}
module.exports={publish,change};
