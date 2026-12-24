import type {Pool,PoolClient} from 'pg';
import type {Stage} from './metrics-data';

// One trusted deployment and isolated database per account. No request or
// model-generated value can select a tenant, grant credits or change prices.
export function creditPolicy(env:NodeJS.ProcessEnv=process.env){
  const deployment=env.COPPER_DEPLOYMENT||'self-hosted';
  if(deployment==='self-hosted')return null;
  const account=env.COPPER_CREDIT_ACCOUNT??'';
  if(deployment!=='hosted'||!/^[a-zA-Z0-9_-]{1,80}$/.test(account))
    throw Error('Hosted mode requires a trusted credit account.');
  if(env.COPPER_DISCUSS_PROVIDER==='codex'||(env.COPPER_MODE==='economy'&&!env.COPPER_DISCUSS_PROVIDER))
    throw Error('Hosted deployments require API routing.');
  const setting=(key:string,max:number)=>{
    const value=Number(env[key]);
    if(!Number.isSafeInteger(value)||value<=0||value>max)throw Error('Set a positive integer for '+key);
    return value;
  };
  return {account,grant:setting('COPPER_MONTHLY_CREDITS',100_000_000)*1e6,
    rate:setting('COPPER_CREDITS_PER_USD',100_000),
    render:setting('COPPER_RENDER_CREDITS',1_000_000)*1e6,
    benchmark:setting('COPPER_BENCHMARK_CREDITS',1_000_000)*1e6};
}
export const policy=creditPolicy();
export type Policy=NonNullable<typeof policy>;

export async function bindAccount(client:PoolClient,config:Policy|null){
  await client.query(`CREATE TABLE IF NOT EXISTS copper_account(
    singleton boolean PRIMARY KEY CHECK(singleton), account text NOT NULL);
    CREATE TABLE IF NOT EXISTS copper_wallets(
      account text NOT NULL, month text NOT NULL, issued bigint NOT NULL CHECK(issued>0),
      used bigint NOT NULL DEFAULT 0 CHECK(used>=0), held bigint NOT NULL DEFAULT 0 CHECK(held>=0),
      CHECK(used+held<=issued), PRIMARY KEY(account,month))`);
  if(config){
    await client.query(`INSERT INTO copper_account(singleton,account)
      SELECT true,$1 WHERE NOT EXISTS (SELECT 1 FROM copper_runs) ON CONFLICT DO NOTHING`,[config.account]);
  }
  const row=(await client.query('SELECT account FROM copper_account')).rows[0];
  if((row?.account??null)!==(config?.account??null))throw Error('Use a dedicated empty database for a new hosted account.');
}

export function reserveAmount(config:Policy,stage:Stage,apiMicros:number){
  if(stage==='benchmark')return config.benchmark;
  if(stage==='edit'||stage==='baseline'||stage==='render')return config.render;
  if(!Number.isSafeInteger(apiMicros)||apiMicros<=0)throw Error('Hosted AI tasks require a paid reservation.');
  return apiMicros*config.rate;
}

export async function holdCredits(client:PoolClient,c:Policy,period:string,reserve:number){
  await client.query(`INSERT INTO copper_wallets(account,month,issued) VALUES($1,$2,$3)
    ON CONFLICT DO NOTHING`,[c.account,period,c.grant]);
  const held=await client.query(`UPDATE copper_wallets SET held=held+$3 WHERE account=$1 AND month=$2
    AND issued-used-held>=$3`,[c.account,period,reserve]);
  return held.rowCount===1;
}

export async function settleCredits(client:PoolClient,c:Policy,period:string,reserved:number,used:number,held:number){
  if(used+held>reserved||used<0||held<0)throw Error('Invalid credit settlement');
  const updated=await client.query(`UPDATE copper_wallets SET held=held-$3+$4,used=used+$5
    WHERE account=$1 AND month=$2 AND held>=$3`,[c.account,period,reserved,held,used]);
  if(updated.rowCount!==1)throw Error('Missing credit reservation');
}

export async function balance(db:Pool,month:string,c=policy){
  if(!c)return;
  const row=(await db.query('SELECT issued,used,held FROM copper_wallets WHERE account=$1 AND month=$2',[c.account,month])).rows[0];
  const issued=Number(row?.issued??(month===new Date().toISOString().slice(0,7)?c.grant:0));
  const used=Number(row?.used??0),held=Number(row?.held??0);
  return {issued:issued/1e6,used:used/1e6,held:held/1e6,remaining:(issued-used-held)/1e6,
    perUSD:c.rate,render:c.render/1e6,benchmark:c.benchmark/1e6};
}
