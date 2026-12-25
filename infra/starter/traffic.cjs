'use strict';
// Small per-member operational counters. No request bodies, asset identifiers,
// addresses or authorization material. Never change the result of a save.
module.exports=({db,UpdateItemCommand,catalog,N})=>async(id,stats)=>{
  try{
    const stamp=Date.now(),month=new Date(stamp).toISOString().slice(0,7);
    const pairs=Object.entries(stats).filter(([,v])=>v>0);
    if(!pairs.length)return;
    await db.send(new UpdateItemCommand({...catalog('STARTER#TRAFFIC#'+month,'MEMBER#'+id),
      UpdateExpression:'SET pilotExpiresAt=:ttl ADD '+pairs.map(([k])=>'#'+k+' :'+k).join(', '),
      ExpressionAttributeNames:Object.fromEntries(pairs.map(([k])=>['#'+k,k])),
      ExpressionAttributeValues:{':ttl':N(Math.floor(stamp/1000)+90*86400),...Object.fromEntries(pairs.map(([k,v])=>[':'+k,N(v)]))}
    }),{abortSignal:AbortSignal.timeout(500)});
  }catch(e){console.warn('Traffic counters unavailable',e.name);}
};
