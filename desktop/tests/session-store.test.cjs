'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {sessionStore}=require('../session-store.cjs');
const config={issuer:'pool',domain:'domain',clientId:'desktop',apiUrl:'service'};
const sample={id:'subject',refresh:'test-refresh'};
async function setup(t){
  const dir=await fs.mkdtemp(join(tmpdir(),'pd-vault-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  let input,writes=0;
  const storage={
    isAsyncEncryptionAvailable:async()=>true,
    async encryptStringAsync(text){input=text;return Buffer.from('protected-'+(++writes));},
    async decryptStringAsync(data){
      if(data.toString()!=='protected-'+writes)throw Error('Corrupt');
      return {result:input,shouldReEncrypt:true};
    }
  };
  const create=(cfg=config,platform='darwin')=>sessionStore(dir,cfg,storage,platform);
  return {store:create(),file:join(dir,'sign-in.enc'),dir,create,storage};
}
test('only sealed credentials persist, bound to the same deployment and a private file',async t=>{
  const {store,file,create,dir}=await setup(t);
  assert.equal(await store.read(),undefined);
  await store.save(sample);
  assert.equal((await fs.stat(file)).mode&0o777,0o600);
  assert.equal(await fs.readFile(file,'utf8'),'protected-1');
  await assert.rejects(create({...config,apiUrl:'somewhere else'}).read());
  assert.deepEqual(await create().read(),sample);
  assert.equal(await fs.readFile(file,'utf8'),'protected-2');
  await Promise.all([store.save(sample),store.remove()]);
  assert.deepEqual(await fs.readdir(dir),[]);
});
test('the login alias preserves the original pool binding across an upgrade and rollback',async t=>{
  const {store,create}=await setup(t);
  await store.save(sample);
  const upgraded={...config,loginDomain:'https://login.propdragon.app'};
  assert.deepEqual(await create(upgraded).read(),sample);
  await assert.rejects(create({...upgraded,domain:'another pool'}).read());
  assert.deepEqual(await store.read(),sample);
});
test('no plaintext fallback or automatic trust of malformed or linked files',async t=>{
  const {store,create,storage,file,dir}=await setup(t);
  await assert.rejects(create(config,'linux').save(sample));
  storage.isAsyncEncryptionAvailable=async()=>false;
  await assert.rejects(store.save(sample));
  assert.deepEqual(await fs.readdir(dir),[]);
  storage.isAsyncEncryptionAvailable=async()=>true;
  await fs.writeFile(file,'junk',{mode:0o600});
  await assert.rejects(store.read());
  await store.remove();
  await fs.symlink(dir,file);
  await assert.rejects(store.read());
});
