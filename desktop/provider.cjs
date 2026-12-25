'use strict';
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
async function read(home){
  const file=join(home,'settings.json');
  try{
    const info=await fs.lstat(file);
    if(!info.isFile()||info.uid!==process.getuid())throw Error('Unsafe settings');
    const data=JSON.parse(await fs.readFile(file,'utf8'));
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid settings');
    return data;
  }catch(e){if(e.code==='ENOENT')return {};throw e;}
}
async function preference(home,connected=false){
  const {chatProvider,codex}=await read(home);
  return ['default','openai','codex'].includes(chatProvider)?chatProvider:!connected&&codex?'codex':'default';
}
async function savePreference(home,choice){
  if(!['default','openai','codex'].includes(choice))throw Error('Invalid provider');
  const data=await read(home);
  const tmp=join(home,'.settings-'+randomUUID());
  try{
    await fs.writeFile(tmp,JSON.stringify({...data,chatProvider:choice},null,2),{flag:'wx',mode:0o600});
    if(JSON.stringify(await read(home))!==JSON.stringify(data))throw Error('Settings changed');
    await fs.rename(tmp,join(home,'settings.json'));
  }finally{await fs.rm(tmp,{force:true});}
}
module.exports={preference,savePreference};
