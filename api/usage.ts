import {policy,bindAccount,holdCredits,settleCredits,reserveAmount,balance} from './hosted-credits';
import {initPilot,recordPilot} from './pilot';
import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import type {Outcome,Stage,UsageEvent} from './metrics-data';

export class CopperError extends Error {}
const mainModel=process.env.COPPER_MODE==='economy'?'gpt-6.2-sol':'gpt-6.3-astra';
export const engines={labels:process.env.COPPER_LABEL_MODEL||'gpt-6-luna',
  discuss:process.env.COPPER_CHAT_MODEL||'gpt-6.2-sol',plan:process.env.COPPER_PLAN_MODEL||mainModel,
  review:process.env.COPPER_REVIEW_MODEL||mainModel};
// USD per million tokens, standard short context. Store the applied rates on each call.
const prices:Record<string,[number,number,number]>={
  'gpt-6.2-sol':[2,.1,10],'gpt-6.3-astra':[8,.4,40],'gpt-6-luna':[.1,.01,.5],'gpt-6.1-terra':[1,.05,5]
};
export function rates(model:string){
  if(!Object.hasOwn(prices,model))throw new CopperError('Select a model with configured rates.');
  const [inputRate,cachedRate,outputRate]=prices[model];
  return {inputRate,cachedRate,outputRate};
}
const valid=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function cost(model:string,input:number,output:number,cached=0){
  if(![input,output,cached].every(valid)||cached>input)throw new CopperError('Invalid token usage.');
  const r=rates(model);
  // Hundredths of a microdollar. Round only once, after combining the token classes.
  return Math.ceil(((input-cached)*Math.round(100*r.inputRate)+cached*Math.round(100*r.cachedRate)+output*Math.round(100*r.outputRate))/100);
}
export const maxTokens=(model:string)=>model==='gpt-6.3-astra'?8192:2400;
export const reservation=(model:string)=>cost(model,32000,maxTokens(model));
const allowance=(value:unknown)=>{
  const n=Number(value);
  return Number.isFinite(n)&&n>=0&&n<=100000?Math.floor(n*1e6)/1e6:0;
};
export const limit=allowance(process.env.COPPER_MONTHLY_USD??100);
export const taskLimit=allowance(process.env.COPPER_TASK_USD??limit);
export function projectLimit(project:string){
  try{
    const settings=JSON.parse(process.env.COPPER_PROJECT_LIMITS||'{}');
    if(!settings||Array.isArray(settings)||typeof settings!=='object')return 0;
    return Object.hasOwn(settings,project)?allowance(settings[project]):limit;
  }catch{return 0;}
}

export type MeterScope={id:string;project:string;asset:string;pass:number;retry:boolean};
type Tokens=Pick<UsageEvent,'input'|'output'|'cached'|'reasoning'>;
export function tokens(usage?:{inputTokens:number;outputTokens:number;inputTokensDetails?:unknown;outputTokensDetails?:unknown}):Tokens|undefined {
  if(!usage||!valid(usage.inputTokens)||!valid(usage.outputTokens)||!usage.inputTokens)return;
  const detail=(items:unknown,key:string)=>{
    const x=Array.isArray(items)?items:[items];
    return x.reduce<number>((n,item)=>n+(valid(item?.[key])?item[key]:0),0);
  };
  return {input:usage.inputTokens,output:usage.outputTokens,
    cached:Math.min(usage.inputTokens,detail(usage.inputTokensDetails,'cached_tokens')),
    reasoning:Math.min(usage.outputTokens,detail(usage.outputTokensDetails,'reasoning_tokens'))};
}
const none={input:0,output:0,cached:0,reasoning:0};
export const month=(date=new Date())=>date.toISOString().slice(0,7);
const usd=(micros:number)=>micros/1e6;
async function transaction<T>(pool:Pool,fn:(client:PoolClient)=>Promise<T>){
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const result=await fn(client);
    await client.query('COMMIT');
    return result;
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
  finally{client.release();}
}

export class Meter {
  constructor(private db:Pool) {}
  async init(){
    await transaction(this.db,client=>bindAccount(client,policy));
    if(!policy)await initPilot(this.db);
    await this.db.query(`CREATE TABLE IF NOT EXISTS copper_usage (
      id uuid PRIMARY KEY, run_id text NOT NULL REFERENCES copper_runs(id),
      project text NOT NULL, asset text NOT NULL, month text NOT NULL, started timestamptz NOT NULL,
      amount bigint NOT NULL CHECK(amount>=0), detail jsonb NOT NULL
    );
    CREATE INDEX IF NOT EXISTS copper_usage_month ON copper_usage(month,project,started);
    CREATE INDEX IF NOT EXISTS copper_usage_job ON copper_usage(run_id);
    CREATE INDEX IF NOT EXISTS copper_created ON copper_runs(created);
    UPDATE copper_usage SET detail=detail||'{"status":"interrupted"}'::jsonb
      WHERE detail->>'status'='running'`);
  }
  async begin(scope:MeterScope,stage:Stage,model='',route:Pick<UsageEvent,'provider'|'billing'|'effort'|'role'>={}){
    const id=randomUUID(),now=new Date(),period=month(now);
    const cloud=['plan','review','labels','discuss'].includes(stage);
    const paid=cloud&&route.billing!=='agent'&&!(stage==='discuss'&&route.provider==='codex'&&route.billing==='subscription');
    if(policy&&route.billing==='subscription')throw new CopperError('Hosted mode requires API billing.');
    const reserved=paid?reservation(model):0;
    const creditHold=policy?reserveAmount(policy,stage,reserved):0;
    const entry:UsageEvent={stage,...route,location:cloud?'cloud':'local',model:cloud?model:stage==='benchmark'?'Godot':'Blender',pass:scope.pass,retry:scope.retry,
      at:now.toISOString(),durationMs:0,status:'running',...none,cost:0,held:usd(reserved),reserved:usd(reserved),bytes:0,
      ...(policy?{credits:0,creditsHeld:creditHold/1e6,creditRate:paid?policy.rate:0}:{}),
      ...(paid?rates(model):{inputRate:0,cachedRate:0,outputRate:0})};
    const blocked=await transaction(this.db,async client=>{
      let reason='';
      if(paid){
        // Serialize every paid dispatch under the same month lock, including project caps.
        await client.query('INSERT INTO copper_budget(month,amount) VALUES($1,0) ON CONFLICT DO NOTHING',[period]);
        const global=await client.query('SELECT amount FROM copper_budget WHERE month=$1 FOR UPDATE',[period]);
        const totals=await client.query(`SELECT
          COALESCE(sum(amount) FILTER(WHERE month=$1),0) AS project,
          COALESCE(sum(amount) FILTER(WHERE run_id=$2),0) AS task
          FROM copper_usage WHERE project=$3 AND (month=$1 OR run_id=$2)`,[period,scope.id,scope.project]);
        if(Number(global.rows[0].amount)+reserved>Math.round(limit*1e6))reason='Monthly spending limit reached.';
        else if(Number(totals.rows[0].project)+reserved>Math.round(projectLimit(scope.project)*1e6))reason='Project spending limit reached.';
        else if(Number(totals.rows[0].task)+reserved>Math.round(taskLimit*1e6))reason='Task spending limit reached.';
      }
      if(!reason&&policy&&!await holdCredits(client,policy,period,creditHold))reason='Insufficient hosted credits.';
      if(reason){
        entry.status='blocked';entry.held=0;
        if(policy)entry.creditsHeld=0;
      }else if(paid)await client.query('UPDATE copper_budget SET amount=amount+$2 WHERE month=$1',[period,reserved]);
      const saved=await client.query(`INSERT INTO copper_usage(id,run_id,project,asset,month,started,amount,detail)
        SELECT $1,id,project,asset,$5,$6,$7,$8::jsonb FROM copper_runs
        WHERE id=$2 AND project=$3 AND asset=$4`,
        [id,scope.id,scope.project,scope.asset,period,now,reason?0:reserved,JSON.stringify(entry)]);
      if(saved.rowCount!==1)throw new CopperError('Unable to link usage to this review.');
      return reason;
    });
    if(blocked)throw new CopperError(blocked+' No paid call was made for this step.');
    const start=performance.now();
    return async (status:Exclude<Outcome,'running'|'blocked'>,details:{usage?:Tokens;unbilled?:boolean;bytes?:number}={})=>{
      const usage=details.usage;
      const charge=paid&&usage?cost(model,usage.input,usage.output,usage.cached):0;
      const hold=paid&&!usage&&!details.unbilled?reserved:0;
      const creditUsed=policy?(paid?Math.min(creditHold,charge*policy.rate):status==='success'?creditHold:0):0;
      const creditPending=hold?creditHold:0;
      const final={...entry,...(policy?{credits:creditUsed/1e6,creditsHeld:creditPending/1e6}:{}),...usage,status,bytes:details.bytes??0,cost:usd(charge),held:usd(hold),
        durationMs:Math.max(0,Math.round(performance.now()-start))};
      await transaction(this.db,async client=>{
        // Once-only reconciliation even if a worker sends a duplicate completion.
        const changed=await client.query(`UPDATE copper_usage SET amount=$2,detail=$3::jsonb
          WHERE id=$1 AND detail->>'status'='running'`,[id,charge+hold,JSON.stringify(final)]);
        if(changed.rowCount&&!policy&&route.billing!=='agent'&&status==='success')await recordPilot(client,id,stage);
        if(changed.rowCount&&paid)await client.query('UPDATE copper_budget SET amount=amount+$2 WHERE month=$1',
          [period,charge+hold-reserved]);
        if(changed.rowCount&&policy)await settleCredits(client,policy,period,creditHold,creditUsed,creditPending);
      });
    };
  }
  async estimate(project:string) {
    const period=month();
    const row=(await this.db.query(`SELECT
      (SELECT amount FROM copper_budget WHERE month=$1) AS global,
      (SELECT sum(amount) FROM copper_usage WHERE month=$1 AND project=$2) AS project`,[period,project])).rows[0];
    const remaining=Math.max(0,Math.min(limit-usd(Number(row.global||0)),projectLimit(project)-usd(Number(row.project||0)),taskLimit));
    const snapshot={wallet:await balance(this.db,period),spent:usd(Number(row.global||0)),limit,engines,remaining,projectLimit:projectLimit(project),taskLimit};
    if([engines.plan,engines.review].some(m=>!Object.hasOwn(prices,m)))return {...snapshot,estimate:null};
    const sample=(await this.db.query(`SELECT detail->>'stage' AS stage,amount FROM copper_usage
      WHERE project=$1 AND started>=now()-interval '60 days' AND detail->>'status'='success'
      AND amount>0 AND (detail->>'held')::numeric=0 AND
      ((detail->>'stage'='plan' AND detail->>'model'=$2) OR (detail->>'stage'='review' AND detail->>'model'=$3))
      ORDER BY started DESC LIMIT 120`,[project,engines.plan,engines.review])).rows;
    const predict=(stage:string,fallback:number)=>{
      const values=sample.filter(r=>r.stage===stage).map(r=>Number(r.amount)).sort((a,b)=>a-b);
      return {value:usd(values.length?values[Math.floor(values.length/2)]:fallback),count:values.length};
    };
    const plan=predict('plan',cost(engines.plan,4500,600)),review=predict('review',cost(engines.review,5500,400));
    return {...snapshot,estimate:{plan:plan.value,review:review.value,samples:Math.min(plan.count,review.count),
      planReserve:usd(reservation(engines.plan)),reviewReserve:usd(reservation(engines.review))}};
  }
}
