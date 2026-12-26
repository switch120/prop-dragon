'use strict';
// Only constant event names go to the operational filters. Never log a request,
// member, asset identifier, balance, provider response or exception text.
async function budget(load,limit,emit){
  try{
    const row=await load();
    const committed=Number(row?.committedMicros?.N);
    if(!Number.isSafeInteger(committed)||committed<0)emit('PDLedgerUnavailable');
    else if(limit-committed<=2000000)emit('PDBalanceLow');
  }catch{emit('PDLedgerUnavailable');}
}
async function save(request,execute,emit){
  const writing=request.op==='projectSync'?['put','commit'].includes(request.action):
    ['saveProject','revise','putPieces'].includes(request.op);
  if(!writing)return execute();
  try{
    const response=await execute();
    // A user conflict, a rejected input and a normal version retry are not outages.
    if(response.statusCode===429||response.statusCode>=500)emit('PDSaveFailed');
    return response;
  }catch(error){
    if(!['TransactionCanceledException','ConditionalCheckFailedException'].includes(error.name))emit('PDSaveFailed');
    throw error;
  }
}
function storageFailure(emit,fail){
  return (status,message,reason)=>{
    if(reason==='capacity')emit('PDSaveFailed');
    return fail(status,message);
  };
}
module.exports={budget,save,storageFailure};
