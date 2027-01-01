import {createHash} from 'node:crypto';
import {checkLedger,type Ledger} from './check-ledger';
import {decisionStatus,dispositions,findings,type Finding,type Rule} from './finding-queue';
import type {Asset} from './scan';

type Item=Finding<Asset>;
export type Queue=Awaited<ReturnType<typeof queue>>;
export async function queue(profile:string,root:string,assets:Asset[]){
  const store=await checkLedger(profile,root);
  const state=await store.read();
  if(!state?.ready)return;
  const rows=findings(assets,state.choices);
  const describe=(f:Item)=>({path:f.a.path,rule:f.rule,title:f.title,priority:f.priority,
    reviewed:f.ack,status:decisionStatus(state.choices[f.key],f.stamp)});
  return {state,store,rows,describe};
}
export function nextTopic(q:NonNullable<Queue>,current:Item){
  const open=q.rows.filter(r=>!r.ack&&r.key!==current.key);
  const next=open.find(r=>r.a.id===current.a.id)??open[0];
  return next?q.describe(next):null;
}

export function checkToken(revision:string,state:Ledger,f:Item,source:string,candidate?:string){
  return createHash('sha256').update(JSON.stringify([revision,state.revision,f.key,f.stamp,source,candidate])).digest('hex');
}

// Raw decision stamps can contain caller paths. Never return them or private
// comparison notes. Only explicitly approved summaries enter the history.
export function reviewContext(q:Queue,revision:string,a:Asset,source:string,candidate?:string,rule?:Rule){
  if(!q)return;
  const rows=q.rows.filter(f=>f.a.id===a.id);
  const optimization=rows.filter(f=>['dense','nodes','size'].includes(f.rule));
  const selected=rule?rows.find(f=>f.rule===rule):optimization.find(f=>!f.ack)??optimization[0]??rows[0];
  if(!selected)return;
  const next=nextTopic(q,selected);
  const history=(q.state.choices[selected.key]?.history??[]).slice(-4).map(e=>({
    at:new Date(e.at).toISOString(),decision:dispositions[e.disposition],reason:e.reason,
    earlierEvidence:e.stamp!==selected.stamp||!!e.source&&e.source!==source,
    differentCandidate:!!e.candidate&&e.candidate!==candidate
  }));
  const offer=next?'Ask “Shall we discuss the next check, '+next.title+'?” Include its asset path if different.':
    'There are no other open findings in the project. Do not invent one.';
  const guidance=selected.ack?'Already reviewed. State the decision and offer to reopen only if useful. ':
    'Ask whether to use Mark reviewed or leave this open. ';
  return {
    finding:q.describe(selected),history,next,
    followUp:{primary:selected.title,nextCheck:next?.title??null,guidance:guidance+offer},
    decisionToken:checkToken(revision,q.state,selected,source,candidate)
  };
}
