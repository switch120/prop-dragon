const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),{tmpdir}=require('node:os'),{join}=require('node:path');
const {preference,savePreference}=require('../provider.cjs');
const {permits}=require('../host.cjs');
test('provider preference preserves older Codex and project settings, accepts no keys or paths',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'provider-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=join(dir,'settings.json');
  assert.equal(await preference(dir),'default');
  const initial={codex:'gpt-6.2-sol',pinned:['fixture']};
  await fs.writeFile(file,JSON.stringify(initial));
  assert.equal(await preference(dir),'codex');
  assert.equal(await preference(dir,true),'default');
  for(const provider of ['openai','default','codex']){
    assert(permits('studio','boot','studio',true,'provider',provider,true));
    assert(!permits('studio','boot','studio',true,'provider',provider,false));
    await savePreference(dir,provider);
    assert.equal(await preference(dir),provider);
    assert.deepEqual(JSON.parse(await fs.readFile(file)),{...initial,chatProvider:provider});
  }
  for(const other of ['../bad','hosted',{key:'bad'}])await assert.rejects(savePreference(dir,other));
});
