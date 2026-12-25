'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync,fork}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs');
const {join}=require('node:path');
const {randomBytes}=require('node:crypto');

test('the native database stops on sign-out, restart and loss of the desktop parent during startup',{
  skip:process.platform!=='darwin'||process.arch!=='arm64'
},async t=>{
  const repo=join(__dirname,'../..');
  const root=fs.mkdtempSync('/private/tmp/pd-service-test-');
  const home=join(root,'profile'),db=join(home,'database');
  const postgres=join(repo,'desktop/node_modules/@embedded-postgres/darwin-arm64/native');
  const env={HOME:home,PATH:'/usr/bin:/bin',PD_NATIVE_HOME:home,PD_PORT:'0',PD_TEST_DIAGNOSTICS:'1'};
  let child;
  t.after(async()=>{
    if(child && child.exitCode===null && child.signalCode===null){
      const stopped=once(child,'exit');
      child.kill('SIGKILL');
      await stopped;
    }
    // Even a regression must not leave the disposable server running.
    if(fs.existsSync(join(db,'postmaster.pid'))){
      execFileSync(join(postgres,'bin/pg_ctl'),['-D',db,'stop','-m','fast','-w'],{env,stdio:'ignore'});
    }
    if(fs.existsSync(join(home,'socket'))){
      const socket=fs.readFileSync(join(home,'socket'),'utf8');
      if(/^\/private\/tmp\/pd-db-[A-Za-z0-9]{6}$/.test(socket))fs.rmSync(socket,{recursive:true,force:true});
    }
    fs.rmSync(root,{recursive:true,force:true});
  });
  fs.mkdirSync(home,{mode:0o700});
  fs.writeFileSync(join(home,'projects.json'),'{}');
  fs.symlinkSync(postgres,join(root,'postgres'));
  fs.symlinkSync(join(repo,'node_modules'),join(root,'node_modules'));
  // Compile the actual Nest entry point outside any running desktop build.
  const api=join(root,'dist/api');
  execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'-p',join(repo,'api/tsconfig.json'),'--outDir',api]);

  async function cycle(starting=false){
    child=fork(join(repo,'desktop/service.cjs'),[],{
      cwd:root,env:{...env,PD_SESSION:randomBytes(32).toString('hex')},execArgv:[],stdio:['ignore','ignore','inherit','ipc']
    });
    const signal=AbortSignal.timeout(90_000);
    const exited=once(child,'exit',{signal});
    const [message]=await Promise.race([once(child,'message',{signal}),exited]);
    assert.equal(message,starting?'starting':'ready');
    const socket=fs.readFileSync(join(home,'socket'),'utf8');
    assert.ok(fs.existsSync(join(db,'postmaster.pid')));
    assert.ok(fs.existsSync(socket));
    if(starting)child.disconnect();
    else child.kill('SIGTERM');
    assert.deepEqual(await exited,[0,null]);
    assert.equal(fs.existsSync(join(db,'postmaster.pid')),false);
    assert.equal(fs.existsSync(socket),false);
  }
  await cycle();
  const providerFile=join(home,'providers.env');
  fs.writeFileSync(providerFile,'COPPER_AUTO_LABELS=off\n',{mode:0o600});
  await cycle();
  async function expectRefusal(){
    child=fork(join(repo,'desktop/service.cjs'),[],{
      cwd:root,env:{...env,PD_SESSION:randomBytes(32).toString('hex')},execArgv:[],stdio:['ignore','ignore','ignore','ipc']
    });
    const signal=AbortSignal.timeout(15000);
    const [result]=await Promise.race([once(child,'message',{signal}),once(child,'exit',{signal})]);
    assert.equal(result,1);
    assert.equal(fs.existsSync(join(db,'postmaster.pid')),false);
  }
  fs.chmodSync(providerFile,0o644);
  await expectRefusal();
  fs.chmodSync(providerFile,0o600);
  fs.renameSync(providerFile,providerFile+'.source');
  fs.symlinkSync(providerFile+'.source',providerFile);
  await expectRefusal();
  fs.unlinkSync(providerFile);
  // Pause at a deterministic point after PostgreSQL starts, before Nest takes over.
  fs.writeFileSync(join(api,'main.js'),"exports.bootstrap=async()=>{process.send('starting');await new Promise(()=>{});};");
  await cycle(true);
});
