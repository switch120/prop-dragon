'use strict';
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');

// Only the Electron main process can use this store. Separate deployments must
// never exchange a saved credential, even on the same Mac.
function sessionStore(folder,config,safeStorage,platform=process.platform){
  const file=join(folder,'sign-in.enc');
  const target=JSON.stringify([config.issuer,config.domain,config.clientId,config.apiUrl]);
  let queue=Promise.resolve();
  function serial(fn){
    const op=queue.then(fn);
    queue=op.catch(()=>{});
    return op;
  }
  async function available(){
    if(platform!=='darwin'||!await safeStorage.isAsyncEncryptionAvailable())
      throw Error('Keychain unavailable');
  }
  async function save({id,refresh}){
    await available();
    const encrypted=await safeStorage.encryptStringAsync(JSON.stringify({target,id,refresh}));
    if(!Buffer.isBuffer(encrypted)||!encrypted.length)throw Error('Keychain unavailable');
    const tmp=join(folder,'.sign-in-'+randomUUID());
    try{
      await fs.writeFile(tmp,encrypted,{mode:0o600,flag:'wx'});
      await fs.rename(tmp,file);
    }finally{await fs.rm(tmp,{force:true});}
  }
  async function read(){
    let info;
    try{info=await fs.lstat(file);}catch(err){if(err.code==='ENOENT')return;throw err;}
    if(!info.isFile()||info.size>65536||info.uid!==process.getuid()||(info.mode&0o077))throw Error('Unsafe session');
    await available();
    const {result,shouldReEncrypt}=await safeStorage.decryptStringAsync(await fs.readFile(file));
    const record=JSON.parse(result);
    if(record.target!==target||typeof record.id!=='string'||!record.id||
        typeof record.refresh!=='string'||!record.refresh)throw Error('Unrecognized session');
    if(shouldReEncrypt)await save(record);
    return {id:record.id,refresh:record.refresh};
  }
  return {
    read:()=>serial(read),
    save:record=>serial(()=>save(record)),
    remove:()=>serial(()=>fs.rm(file,{force:true}))
  };
}
module.exports={sessionStore};
