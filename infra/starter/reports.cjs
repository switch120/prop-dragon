'use strict';
// Authenticated reports only. No SDK auto-instrumentation, user identity, URL or request context.
const {createHash,randomUUID}=require('node:crypto');
const S=S=>({S}),N=n=>({N:String(n)});
const sha=value=>createHash('sha256').update(value).digest('hex');
const areas=['Studio','Models','Community','Project checks','Environments','Project','Feedback','Usage','Assets','Concepts','Creations','Drive'];
const endpoint=/^https:\/\/([a-f0-9]{32})@(o\d+\.ingest(?:\.(?:us|de))?\.sentry\.io)\/(\d+)$/;
function valid(r){
  return !!r&&r.op==='reportBug'&&typeof r.id==='string'&&
    (r.version===undefined?Object.keys(r).length===5:
      Object.keys(r).length===6&&r.area!==null&&typeof r.version==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(r.version))&&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(r.id)&&
    typeof r.blocked==='boolean'&&(r.area===null||areas.includes(r.area))&&
    typeof r.message==='string'&&r.message.length<=1500&&r.message.trim().length>=3&&
    !/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:https?|file):\/\/|[\w.+-]+@[\w.-]+|(?:^|\s)(?:\/(?:Users|home|private)\/|[A-Z]:\\)|\b\d{6,8}\b|\b(?:bearer\s+|password\s*[:=]|sk-[a-z0-9]{12})/i.test(r.message);
}
async function deliver(dsn,data,send=fetch){
  const match=endpoint.exec(dsn);
  if(!match)throw Error('Reporting unavailable');
  const [,key,host,project]=match;
  const tags={client:data.client,blocked:String(data.blocked),receipt:data.receipt};
  if(data.area)tags.area=data.area;
  if(data.version)tags.studio_version=data.version;
  const event={event_id:data.event,type:'feedback',timestamp:data.time/1000,platform:'javascript',
    environment:'beta',tags,contexts:{feedback:{message:data.message,source:'custom'}}};
  const body=[{event_id:data.event,sent_at:new Date().toISOString()},{type:'feedback'},event].map(v=>JSON.stringify(v)).join('\n')+'\n';
  const response=await send('https://'+host+'/api/'+project+'/envelope/',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),body,
    headers:{'content-type':'application/x-sentry-envelope','x-sentry-auth':'Sentry sentry_version=7, sentry_key='+key}});
  if(!response.ok||response.headers?.get?.('x-sentry-rate-limits')?.split(',').some(limit=>{
    const categories=limit.split(':')[1];
    return categories===''||categories?.split(';').includes('feedback');
  }))throw Error('Delivery failed');
}
async function submit(r,actor,member,desktop,{catalog,read,transaction,respond,fail,send}){
  if(!valid(r))return fail(400,'Check report.');
  const now=Date.now(),seconds=Math.floor(now/1000);
  const client=desktop?'Desktop':'Web';
  const event=sha([actor.id,r.id,client].join('/')).slice(0,32);
  const receipt='PD-'+event.slice(0,12).toUpperCase();
  const row=catalog('STARTER#BETA#REPORTS',event);
  const fields=[r.message,r.blocked,r.area];
  if(r.version!==undefined)fields.push(r.version);
  const fingerprint=sha(JSON.stringify(fields));
  const ok=()=>respond(200,{workspace:true,receipt});
  const current=await read(row);
  if(current){
    if(current.fingerprint.S!==fingerprint)return fail(409,'Report changed.');
    if(current.sent?.BOOL)return ok();
    if(+current.until.N>now)return fail(409,'Delivery in progress.');
  }
  const dsn=(await read(catalog('STARTER#BETA#CONFIG','feedback')))?.dsn?.S;
  if(!dsn||!endpoint.test(dsn))return fail(503,'Reporting unavailable.');
  const data={client,event,receipt,message:r.message,blocked:r.blocked,area:r.area,version:r.version,time:now};
  const lease=randomUUID();
  const quota=catalog('STARTER#BETA#LIMIT#'+actor.id,String(Math.floor(seconds/86400)));
  // Reserve before transmission. A retry retains its event ID even after an ambiguous timeout.
  await transaction([member.check,{Update:{...quota,UpdateExpression:'SET pilotExpiresAt=:ttl ADD attempts :one',
    ConditionExpression:'attribute_not_exists(attempts) OR attempts < :limit',
    ExpressionAttributeValues:{':ttl':N(seconds+172800),':one':N(1),':limit':N(12)}}},
    {Put:{TableName:row.TableName,Item:{...row.Key,fingerprint:S(fingerprint),lease:S(lease),until:N(now+15000),pilotExpiresAt:N(seconds+86400)},
      ConditionExpression:'attribute_not_exists(pk) OR (fingerprint=:hash AND attribute_not_exists(sent) AND #until<=:now)',
      ExpressionAttributeNames:{'#until':'until'},ExpressionAttributeValues:{':hash':S(fingerprint),':now':N(now)}}}]);
  try{
    await deliver(dsn,data,send);
    await transaction([{Update:{...row,ConditionExpression:'lease=:lease',
      UpdateExpression:'SET sent=:yes, payload=:body, pilotExpiresAt=:ttl',
      ExpressionAttributeValues:{':lease':S(lease),':yes':{BOOL:true},':body':S(JSON.stringify(data)),':ttl':N(seconds+14*86400)}}}]);
  }catch{return fail(503,'Could not confirm delivery.');}
  return ok();
}
module.exports={valid,submit,deliver,validDsn:value=>endpoint.test(value)};
