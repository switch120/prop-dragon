// Isolated schema inside the disposable integration database. No paid requests.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {readFileSync} from 'node:fs';
const {PD_NATIVE_HOME:home,PD_SESSION:session,PD_PORT:port,PGHOST:socket}=process.env;
if (process.env.GAM_DISPOSABLE_TEST!=='yes'||!/^\/private\/tmp\/pd-test-[\w-]+\/native$/.test(home)||
    !/^\/private\/tmp\/pd-db-[\w-]+$/.test(socket)||readFileSync(home+'/socket','utf8')!==socket||
    !session||!/^\d+$/.test(port)) throw Error('Use the disposable ten-game profile.');
Object.assign(process.env,{COPPER_DEPLOYMENT:'hosted',COPPER_CREDIT_ACCOUNT:'test-account',
  COPPER_MONTHLY_CREDITS:'10',COPPER_CREDITS_PER_USD:'100',COPPER_RENDER_CREDITS:'2',COPPER_BENCHMARK_CREDITS:'6'});
const {Meter,month}=await import('./dist/api/usage.js');
const {balance,bindAccount,policy}=await import('./dist/api/hosted-credits.js');
const admin=new Pool();
const schema='credit_test_'+randomUUID().replaceAll('-','');
await admin.query('CREATE SCHEMA '+schema);
const db=new Pool({max:4,options:'-c search_path='+schema});
try{
  await db.query('CREATE TABLE copper_runs(id text PRIMARY KEY,project text,asset text,created timestamptz DEFAULT now())');
  // Copper normally creates both of these before starting the meter.
  await db.query('CREATE TABLE copper_budget(month text PRIMARY KEY,amount bigint NOT NULL)');
  const meter=new Meter(db);
  await meter.init();
  await assert.rejects(bindAccount(db,{...policy,account:'other'}),/dedicated/);
  await assert.rejects(bindAccount(db,null),/dedicated/);
  const scope={id:randomUUID(),project:'game',asset:'example',pass:0,retry:false};
  await db.query('INSERT INTO copper_runs(id,project,asset) VALUES($1,$2,$3)',[scope.id,scope.project,scope.asset]);
  const wallet=()=>balance(db,month());
  await assert.rejects(meter.begin(scope,'discuss','demo',{provider:'codex',billing:'subscription'}),/API billing/);
  const race=await Promise.allSettled([meter.begin(scope,'benchmark'),meter.begin(scope,'benchmark')]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.match(race.find(r=>r.status==='rejected').reason.message,/credits/);
  const finish=race.find(r=>r.status==='fulfilled').value;
  assert.equal((await wallet()).held,6);
  await finish('cancelled');
  assert.equal((await wallet()).remaining,10);
  const ai=await meter.begin(scope,'plan','gpt-6.2-sol');
  assert.equal((await wallet()).held,8.8);
  const usage={input:1000,cached:0,output:100,reasoning:0};
  await Promise.all([ai('success',{usage}),ai('success',{usage})]);
  assert.equal((await wallet()).used,.3);
  await (await meter.begin(scope,'render'))('success');
  await (await meter.begin(scope,'benchmark'))('success');
  assert.equal((await wallet()).remaining,1.7);
  await assert.rejects(meter.begin(scope,'review','gpt-6.2-sol'),/credits/);
  assert.equal((await meter.estimate('game')).spent,.003);
  await (await meter.begin(scope,'labels','gpt-6-luna'))('failed');
  assert.equal((await wallet()).held,.44);
  assert.equal((await wallet()).remaining,1.26);
  console.log('PASS · Hosted account binding, concurrent credit reservations, cancellation, duplicate settlement and holds');
}finally{await db.end();await admin.end();}
