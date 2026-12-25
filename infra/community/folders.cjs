'use strict';

// Private storage pilot, separate from asset publication and usage credits.
// No AWS grant until the service can authorize and atomically reserve each
// transfer. Never accept an account, membership or current totals from the UI.
const MiB=2**20,GiB=2**30;
const tiers={
  Community:[256*MiB,GiB,200],
  Creator:[5*GiB,10*GiB,2000],
  Workshop:[20*GiB,40*GiB,8000],
  Studio:[50*GiB,100*GiB,20000]
};
function limits(plan){
  if(typeof plan!=='string'||!Object.hasOwn(tiers,plan))throw Error('Unknown membership');
  const [storage,traffic,operations]=tiers[plan];
  return {storage,upload:traffic,download:traffic,operations,maxFile:64*MiB};
}
const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
// No folder ID chosen by the client. Exactly one private namespace per project.
// Project ownership must already have been verified against the catalog.
function keys(member,project){
  if(member?.status!=='active'||!uuid(member.id)||!uuid(project?.id)||project.owner!==member.id)
    throw Error('Forbidden');
  limits(member.plan);
  return {account:'STORAGE#'+member.id,folder:'PROJECT#'+project.id,
    prefix:'private/'+member.id+'/'+project.id+'/'};
}
function count(n){
  if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid byte ledger');
  return n;
}
// A new ledger is created with the account. Unconfirmed uploads count against
// storage until cleanup verifies their removal. Retries consume traffic too.
// Commit under a revision and membership condition, with a unique request ID.
function reserve(member,project,current,direction,bytes,now){
  const scope=keys(member,project);
  const cap=limits(member.plan);
  if(!['upload','download'].includes(direction)||!count(bytes)||bytes>cap.maxFile)throw Error('Invalid transfer');
  const month=new Date(now).toISOString().slice(0,7);
  if(current.account!==scope.account||!/^\d{4}-(0[1-9]|1[0-2])$/.test(current.month)||current.month>month)
    throw Error('Invalid account ledger');
  const next={account:scope.account,month,stored:count(current.stored),revision:count(count(current.revision)+1)};
  for(const field of ['upload','download','operations'])next[field]=current.month===month?count(current[field]):0;
  next.operations++;
  next[direction]+=bytes;
  if(direction==='upload')next.stored+=bytes;
  // Downgrades must preserve reads, subject to the new delivery allowance.
  if((direction==='upload'&&next.stored>cap.storage)||next[direction]>cap[direction]||next.operations>cap.operations)
    throw Error('Allowance exceeded');
  return {scope,next};
}
module.exports={limits,keys,reserve};
