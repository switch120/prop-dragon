// All money fields are USD, times are UTC, durations are wall-clock milliseconds.
// 'cost' is reconciled usage only. 'held' includes work in progress and unconfirmed charges.
export type Stage='benchmark'|'labels'|'discuss'|'plan'|'review'|'baseline'|'edit'|'render';
export type Outcome='running'|'success'|'failed'|'cancelled'|'blocked'|'interrupted';
export interface UsageEvent {
  credits?:number;creditsHeld?:number;creditRate?:number;
  provider?:string;billing?:'api'|'subscription'|'agent';effort?:string;role?:string;
  stage:Stage; location:'local'|'cloud'; model:string; pass:number; retry:boolean;
  at:string; durationMs:number; status:Outcome; input:number; cached:number; output:number; reasoning:number;
  cost:number; held:number; reserved:number; bytes:number; inputRate:number; cachedRate:number; outputRate:number;
}
export interface Totals {
  cost:number; held:number; localMs:number; cloudMs:number; input:number; cached:number; output:number; reasoning:number;
  calls:number; renders:number; bytes:number; failures:number; retries:number;
}
export interface Summary extends Totals {
  tasks:number; completed:number; failed:number; cancelled:number; running:number;
  candidates:number; approved:number; rejected:number; average:number|null;
}
export interface UsageTask extends Totals {
  id:string; project:string; projectName:string; asset:string; assetName:string;
  at:string; phase:'working'|'done'|'failed'|'cancelled'; passes:number; candidates:number;
  approved:number; rejected:number; events:UsageEvent[];
}
export interface MetricsReport {
  wallet?:{issued:number;used:number;held:number;remaining:number;perUSD:number;render:number;benchmark:number};
  projectLimit?:number|null; taskLimit?:number;
  month:string; scope:string|null; asOf:string;
  // Installation-wide for both dashboard scopes. Prior is pre-ledger or unattributed usage.
  budget:{limit:number; spent:number; held:number; prior:number; remaining:number};
  summary:Summary;
  forecast:{monthEnd:number|null; dailyRate:number|null; days:number; sampleDays:number; confidence:'none'|'low'|'medium'|'high'};
  daily:({date:string}&Totals)[];
  projects:({id:string;name:string}&Summary)[];
  assets:({id:string;name:string;project:string;projectName:string}&Summary)[];
  providers:({provider:string}&Totals)[];
  routing?:{task:string;provider:string;model:string;billing:string;effort:string;mode:string;available:boolean;council:boolean}[];
  models:({model:string}&Totals)[];
  stages:({stage:Stage}&Totals)[];
  tasks:UsageTask[]; offset:number;
}
