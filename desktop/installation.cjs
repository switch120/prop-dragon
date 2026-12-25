'use strict';
// The pilot operator enrolls a public key from a verified, installed build.
// No signing key ships in the app. Only the main process handles these files.
const {generateKeyPairSync,sign,createPrivateKey,createPublicKey,randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const filename='installation-v1.enc';
const publicId=key=>createPublicKey(key).export({type:'spki',format:'der'}).toString('base64url');
async function open(state,store){
  const file=join(state,filename);
  const info=await fs.lstat(file);
  if(!info.isFile()||info.uid!==process.getuid()||(info.mode&0o077)||info.size>4096)
    throw Error('Unsafe installation file');
  const {result}=await store.decryptStringAsync(await fs.readFile(file));
  const key=createPrivateKey({key:Buffer.from(result,'base64'),type:'pkcs8',format:'der'});
  if(key.asymmetricKeyType!=='ed25519')throw Error('Unexpected key type');
  return key;
}
async function prepare(state,store){
  if(!await store.isAsyncEncryptionAvailable())throw Error('Keychain unavailable');
  try{return publicId(await open(state,store));}
  catch(e){if(e.code!=='ENOENT')throw e;}
  const {privateKey}=generateKeyPairSync('ed25519');
  const sealed=await store.encryptStringAsync(privateKey.export({type:'pkcs8',format:'der'}).toString('base64'));
  if(!Buffer.isBuffer(sealed)||!sealed.length)throw Error('Keychain unavailable');
  await fs.writeFile(join(state,filename),sealed,{mode:0o600,flag:'wx'});
  return publicId(await open(state,store));
}
function signer(state,store){
  let key;
  return async(url,method,authorization,body='')=>{
    key??=await open(state,store);
    const target=new URL(url),time=String(Date.now()),nonce=randomUUID();
    const bytes=Buffer.from(JSON.stringify(['pd1',time,nonce,method,target.host,target.pathname,target.search,authorization,body]));
    return [publicId(key),time,nonce,sign(null,bytes,key).toString('base64url')].join('.');
  };
}
module.exports={prepare,signer};
