'use strict';
// Read-only pilot totals. The query has no access path to per-member receipts.
const {execFileSync}=require('node:child_process');
function aws(...args){
  return JSON.parse(execFileSync('aws',[...args,'--region','us-east-1','--output','json'],{encoding:'utf8'}));
}
if(!process.env.EXPECTED_ACCOUNT||aws('sts','get-caller-identity').Account!==process.env.EXPECTED_ACCOUNT)
  throw Error('Set EXPECTED_ACCOUNT to the deployment account.');
const table=aws('cloudformation','describe-stacks','--stack-name','prop-dragon-community').Stacks[0].Outputs.find(x=>x.OutputKey==='CatalogName').OutputValue;
const {Items}=aws('dynamodb','query','--table-name',table,'--consistent-read','--key-condition-expression','pk=:p',
  '--expression-attribute-values',JSON.stringify({':p':{S:'STARTER#GLOBAL'}}));
const total=Items.find(x=>x.sk.S==='AI-PILOT');
const number=field=>Number(field?.N||0);
const usd=micros=>'$'+(micros/1e6).toFixed(6);
const committed=number(total?.committedMicros);
const stages=Items.filter(x=>x.sk.S.startsWith('COST#'));
const limit=require('./pilot-limit.cjs');
console.log('Nonrenewing hosted allowance',usd(limit));
console.log('Committed (including holds)',usd(committed),'Available',usd(Math.max(0,limit-committed)));
console.log('Unreconciled attempts',number(total?.attempts)-stages.reduce((n,v)=>n+number(v.attempts),0));
console.table(stages.map(row=>({
  task:row.sk.S.slice(5),attempts:number(row.attempts),completed:number(row.completedJobs),
  input:number(row.inputTokens),output:number(row.outputTokens),committed:usd(number(row.committedMicros)),
  includingFailuresPerCompletion:number(row.completedJobs)?usd(number(row.committedMicros)/number(row.completedJobs)):'—'
})));

const visual=stages.filter(row=>number(row.measuredJobs));
if(visual.length){
  console.log('Successful metered 3D calls only. Reasoning is included in output.');
  console.table(visual.map(row=>{
    const samples=number(row.measuredJobs),mean=field=>Math.round(number(field)/samples);
    return {task:row.sk.S.slice(5),samples,meanInput:mean(row.measuredInput),meanOutput:mean(row.measuredOutput),
      meanReasoning:mean(row.measuredReasoning),meanCost:usd(number(row.measuredMicros)/samples)};
  }));
}
