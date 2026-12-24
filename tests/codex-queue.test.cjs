const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtemp,rm,writeFile,rename,unlink}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {waitForCodex}=require('../dist/api/providers');

async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),'queue-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const path=join(root,'job');
  await writeFile(path+'.request','{}');
  return path;
}

test('a 60-second queue wait leaves a full deadline for the next 60-second answer',async t=>{
  const path=await fixture(t);
  let time=0;
  const answer=await waitForCodex(path,new AbortController().signal,()=>time,async()=>{
    time+=30_000;
    if(time===60_000)await rename(path+'.request',path+'.running');
    if(time===120_000){
      await writeFile(path+'.reply',JSON.stringify({output:{reply:'ready'}}));
      await unlink(path+'.running');
    }
  });
  assert.equal(answer.output.reply,'ready');
  assert.equal(time,120_000);
});

test('queue and reply separately time out and a persistent marker never renews the deadline',async t=>{
  const path=await fixture(t);
  let time=0;
  const run=()=>waitForCodex(path,new AbortController().signal,()=>time,async()=>{
    time+=5000;
    assert.ok(time<=210_000,'deadline renewed');
  });
  await assert.rejects(run(),/queue is busy/);
  assert.equal(time,105_000);
  await rename(path+'.request',path+'.running');
  await assert.rejects(run(),/reply timed out/);
  assert.equal(time,210_000);
});

test('an aborted wait exits without starting another poll',async t=>{
  const path=await fixture(t);
  const abort=new AbortController();
  let calls=0;
  await assert.rejects(waitForCodex(path,abort.signal,()=>0,async()=>{calls++;abort.abort();}),{name:'AbortError'});
  assert.equal(calls,1);
});
