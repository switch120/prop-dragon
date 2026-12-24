const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const {mkdtemp,realpath,readFile,writeFile,rm,access} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const childProcess = require('node:child_process');
const {nativeBlender} = require('../dist/api/native');

test('native Blender cancellation ends its process group and removes private staging',async t=>{
  const folder=await mkdtemp(join(await realpath(tmpdir()),'pd-cancel-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  await writeFile(join(folder,'model.glb'),'fixture');
  const child=Object.assign(new EventEmitter(),{stderr:new PassThrough(),pid:23456});
  const controller=new AbortController();
  let job;
  t.mock.method(childProcess,'spawn',(file,args,options)=>{
    assert.equal(file,'/usr/bin/sandbox-exec');
    assert.ok(options.detached);
    assert.ok(!args.join(' ').includes(folder));
    assert.equal(options.env.OPENAI_API_KEY,undefined);
    assert.equal(options.env.PD_SESSION,undefined);
    job=options.cwd;
    setImmediate(()=>controller.abort());
    return child;
  });
  const kill=t.mock.method(process,'kill',()=>{setImmediate(()=>child.emit('close',null));return true;});
  await assert.rejects(nativeBlender(folder,0,controller.signal),{name:'AbortError'});
  assert.deepEqual(kill.mock.calls.map(c=>c.arguments),[[-child.pid,'SIGKILL']]);
  await assert.rejects(access(job),{code:'ENOENT'});
  assert.equal(await readFile(join(folder,'model.glb'),'utf8'),'fixture');
});
