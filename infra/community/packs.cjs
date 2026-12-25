'use strict';
// One pack per pool. Preserve this tariff version for receipts after price changes.
const discounts={Community:0,Creator:10,Workshop:20,Studio:30};
function quote(plan){
  if(!Object.hasOwn(discounts,plan))throw Error('Unknown plan');
  const discount=discounts[plan];
  return {size:500,discount,prices:{agent:5*(100-discount),render:10*(100-discount)}};
}
function balances(row){
  const read=k=>{
    const n=row?Number(row[k].N):0;
    if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid wallet');
    return n;
  };
  return {agent:read('agent'),render:read('render')};
}
function extras(plan,owner,trial,paid){
  return {...quote(owner?'Studio':plan),revision:trial?trial.revision.S:'0',
    test:balances(trial),purchased:balances(paid)};
}
module.exports={quote,extras};
