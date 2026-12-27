'use strict';

// A pilot measures usage. No redeemable balance, authorization to dispatch
// providers, billing, or credit transfers can be derived from a client counter.
const plans = {
  Community: [60, 50, 0], Creator: [600, 500, 50],
  Workshop: [1800, 1500, 100], Studio: [5000, 4000, 200]
};
const stages = ['discuss','labels','plan','review','baseline','edit','render'];
const date = ms => new Date(ms).toISOString().slice(0,10);
const day = 86400000;
const monday = ms => date(ms - ((new Date(ms).getUTCDay()+6)%7)*day);
const slot = () => stages.map(()=>0);
const sum = a => a.reduce((n,v)=>n+v,0);
function report(input, now) {
  if (!input || Object.keys(input).length!==2 || typeof input.device!=='string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(input.device) ||
    !Array.isArray(input.days) || !input.days.length || input.days.length>38) return false;
  const seen = new Set();
  for (const row of input.days) {
    if (!Array.isArray(row) || row.length!==8) return false;
    const [key,...v]=row;
    if (typeof key!=='string' || !/^20\d\d-\d\d-\d\d$/.test(key) || seen.has(key) ||
      !Number.isFinite(Date.parse(key)) || date(key)!==key || key<date(now-37*day) || key>date(now) ||
      v.some(n=>!Number.isSafeInteger(n)||n<0||n>10000000)) return false;
    seen.add(key);
  }
  return true;
}
// Absolute daily totals per installation make retries and out-of-order
// delivery idempotent. A reinstall gets a fresh random profile ID.
function merge(prior, input, now) {
  const devices = {};
  for (const [id,days] of Object.entries(prior)) {
    const recent = Object.fromEntries(Object.entries(days).filter(([d])=>d>=date(now-37*day)));
    if (Object.keys(recent).length) devices[id]=recent;
  }
  const days=devices[input.device]??={};
  if (Object.keys(devices).length>8) return null;
  for (const [d,...values] of input.days) {
    const old=days[d]||slot();
    days[d]=values.map((n,i)=>Math.max(n,old[i]));
  }
  return devices;
}

// PILOT1 has always contained personal-provider and local stages. Treat its
// history as estimates, including reports sent by older desktop versions.
// Only the separate, server-written hosted ledger can reduce a grant.
// A paid upgrade unlocks only the remaining fraction of this UTC month's
// difference. Balances already spent are never reset. The Monday grant
// changes on the next Monday and earlier weeks keep the amount they had.
function upgradeGrant(from,to,previous,now){
  const month=date(now).slice(0,7),week=monday(now);
  const start=Date.parse(month+'-01T00:00:00Z'),next=new Date(start);
  next.setUTCMonth(next.getUTCMonth()+1);
  const left=(+next-now)/(+next-start);
  const base=plans[from],target=plans[to],old=previous?.plan===from?previous:undefined;
  const current=old?.month===month?old.pools:base;
  const pools=target.slice(0,2).map((n,i)=>n<=base[i]?n:current[i]+Math.floor((n-base[i])*left));
  const bonuses={};
  for(let i=0;i<=5;i++){
    const w=monday(now-i*7*day);
    bonuses[w]=old?.bonuses[w]??base[2];
  }
  return {plan:to,month,pools,bonuses};
}
function allowance(plan, owner, local, now, hosted={}, grant) {
  if (!Object.hasOwn(plans,plan)) throw Error('Unknown membership.');
  const appliedGrant=!owner&&grant?.plan===plan?grant:undefined;
  const rates=owner?[100000,100000,200]:plans[plan];
  const [agent,render]=appliedGrant?.month===date(now).slice(0,7)?appliedGrant.pools:rates;
  const bonusFor=key=>appliedGrant?.bonuses[key]??rates[2];
  const weekly=bonusFor(monday(now));
  const paid=owner||plan!=='Community';
  const month=date(now).slice(0,7), week=monday(now);
  const estimate=slot();
  for(const ledger of Object.values(local)){
    for(const [d,values] of Object.entries(ledger)){
      if(d.startsWith(month)&&d<=date(now))values.forEach((v,i)=>estimate[i]+=v);
    }
  }
  const breakdown=values=>Object.fromEntries(stages.map((stage,i)=>[stage,values[i]]));
  const equivalent={agent:sum(estimate.slice(0,4)),render:sum(estimate.slice(4)),breakdown:breakdown(estimate)};
  const days={};
  for (const ledger of Object.values(hosted)) {
    for (const [d,values] of Object.entries(ledger)) {
      if (d>date(now)||d<date(now-37*day)) continue;
      const counts=days[d]??=slot();
      values.forEach((v,i)=>counts[i]+=v);
    }
  }
  const used=slot(), bonuses={}, activity=[];
  let applied=0;
  // Previous-month days in the same ISO week use up the bonus first.
  for (const d of Object.keys(days).sort()) {
    const key=monday(Date.parse(d));
    const remaining=bonuses[key]??bonusFor(key);
    const agentCost=sum(days[d].slice(0,4));
    const bonus=Math.min(remaining,agentCost);
    bonuses[key]=remaining-bonus;
    if (d.startsWith(month)) {
      applied+=bonus;
      days[d].forEach((v,i)=>used[i]+=v);
      const renderCost=sum(days[d].slice(4));
      if(agentCost||renderCost)activity.push({day:d,agent:agentCost-bonus,bonus,render:renderCost});
    }
  }
  const pool=(issued,spent)=>({issued,spent,remaining:Math.max(0,issued-spent)});
  const monthly=pool(agent,sum(used.slice(0,4))-applied);
  const next=new Date(month+'-01T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth()+1);
  return {pilot:true,plan,owner,privateGeneration:paid,communityModels:paid,
    asOf:date(now),monthlyReset:date(next),weeklyReset:date(Date.parse(week)+7*day),
    agent:monthly,render:pool(render,sum(used.slice(4))),
    bonus:pool(weekly,weekly-(bonuses[week]??weekly)),applied,
    breakdown:breakdown(used),equivalent,activity:activity.reverse()};
}

module.exports={report,merge,allowance,upgradeGrant};
