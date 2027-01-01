'use strict';
// Only the Web owner can prepare a single reservation. No email delivery or
// admission switch operation is exposed. The table key never contains the address.
function valid(r){
  if(r.action==='status')return Object.keys(r).length===2;
  if(!['check','reserve','revoke','prepare'].includes(r.action)||Object.keys(r).length!==3||
    typeof r.email!=='string'||r.email.length>254||r.email!==r.email.trim())return false;
  const [local,...domain]=r.email.split('@');
  return domain.length===1&&local.length<=64&&/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*$/i.test(local)&&
    domain[0].includes('.')&&domain[0].split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}
// A failed join can explain a global pause without disclosing whether an
// individual address has a seat, had one revoked, or belongs to a member.
async function denied({MEMBERS,read,respond}){
  const body={error:'invitation_required'};
  try{
    const gate=await read({TableName:MEMBERS,Key:{id:{S:'!admission'}}});
    body.admissionsPaused=gate?.accepting?.BOOL!==true;
  }catch{
    // A failed status read must not change the denial or guess the gate state.
  }
  return respond(403,body);
}
async function run(r,actor,member,{prepare,MEMBERS,inviteKey,read,transaction,respond,fail}){
  if(!member.owner)return fail(403,'Owner access required.');
  const key=S=>({TableName:MEMBERS,Key:{id:{S}}});
  const status=async()=> (await read(key('!admission')))?.accepting?.BOOL===true;
  if(r.action==='status')return respond(200,{workspace:true,accepting:await status()});
  const id=inviteKey(r.email);
  if(id===inviteKey(actor.email))return fail(400,'You already have access.');
  const seat=key(id);
  if(r.action==='reserve'||r.action==='revoke'){
    const reserve=r.action==='reserve';
    // Recheck both role and owner designation at the moment of mutation.
    // Keep the same restricted UpdateItem permissions used for first login.
    try{
      await transaction([member.check,
        {ConditionCheck:{...key('!owner'),ConditionExpression:'memberId=:actor',ExpressionAttributeValues:{':actor':{S:actor.id}}}},
        {Update:{...seat,UpdateExpression:'SET invited=:next',
          ConditionExpression:'attribute_not_exists(claimedBy) AND '+(reserve?'(attribute_not_exists(id) OR invited=:prior)':'invited=:prior'),
          ExpressionAttributeValues:{':prior':{BOOL:!reserve},':next':{BOOL:reserve}}}}]);
    }catch(e){
      if(e.name==='TransactionCanceledException')return fail(409,'Check the address again before retrying.');
      throw e;
    }
  }
  const item=await read(seat);
  const state=item?.claimedBy?'claimed':item?.invited?.BOOL?'reserved':'available';
  // Older reservations and operator-created seats can be prepared explicitly.
  const result={workspace:true,state};
  if(state==='reserved'&&prepare&&['reserve','prepare'].includes(r.action))result.emailPrepared=await prepare(r.email);
  return respond(200,{...result,accepting:await status()});
}
module.exports={valid,run,denied};
