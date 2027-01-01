// Quotes use settled balances only. The service always checks each step again.
type Balance={agent:{remaining:number};bonus:{remaining:number};render:{remaining:number}};
export type StartingPoint='new'|'approved'|'mesh';
export type Price={agent:number;render:number};
export const artPrice={agent:2,render:5},meshPrice={agent:4,render:10},checkPrice={agent:2,render:0};
export const quickPrice={agent:4,render:5};

// A refinement round builds a revision and then judges it, even on a tie.
export function propPrice(start:StartingPoint,rounds:number):Price{
  const art=start==='new'?1:0,builds=(start==='mesh'?0:1)+rounds;
  return {
    agent:art*artPrice.agent+builds*meshPrice.agent+rounds*checkPrice.agent,
    render:art*artPrice.render+builds*meshPrice.render
  };
}

export function estimate(balance:Balance|undefined|null,price:Price){
  if(!balance)return {short:false,text:'Balance unavailable. Check Usage before starting.'};
  const agent=balance.agent.remaining+balance.bonus.remaining-price.agent;
  const render=balance.render.remaining-price.render;
  const missing=[agent<0?(-agent)+' Agent':'',render<0?(-render)+' Render':''].filter(Boolean);
  if(missing.length)return {short:true,text:'Need '+missing.join(' and ')+' more.'};
  const bonus=Math.min(price.agent,balance.bonus.remaining);
  return {short:false,text:'After completion · '+agent.toLocaleString('en-US')+' Agent · '+render.toLocaleString('en-US')+' Render left.'+
    (bonus?' Uses '+bonus+' bonus first.':'')};
}

// A successful response from an older service can lack a per-step charge.
export function modelReceipt(balance:Balance,spent?:Price){
  const remaining=(balance.agent.remaining+balance.bonus.remaining).toLocaleString('en-US')+' Agent · '+
    balance.render.remaining.toLocaleString('en-US')+' Render left';
  const confirmed=spent&&[spent.agent,spent.render].every(n=>Number.isSafeInteger(n)&&n>=0);
  return (confirmed?'Used '+spent.agent+' Agent + '+spent.render+' Render':'Check Usage for cost')+' · '+remaining;
}
