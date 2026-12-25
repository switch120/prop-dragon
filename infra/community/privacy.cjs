'use strict';
// The generation privacy role cannot access objects, grant rights,
// list assets, create generation receipts or change the existing membership row.
const {DynamoDBClient,TransactGetItemsCommand,TransactWriteItemsCommand}=require('@aws-sdk/client-dynamodb');
const {randomUUID}=require('node:crypto');
const db=new DynamoDBClient({maxAttempts:2});
const {CATALOG,MEMBERS}=process.env;
const S=value=>({S:value});
const {identity,uuid}=require('./identity.cjs');
function reply(statusCode,body){
  return {statusCode,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(body)};
}
const blocked=()=>reply(403,{error:'forbidden'});
const unavailable=()=>reply(503,{error:'unavailable'});
const preference=(privateOnly,revision)=>reply(200,{privateOnly,revision,reuseEnabled:false});

function patch(event){
  if(event.isBase64Encoded||typeof event.body!=='string'||event.body.length>256)return;
  try{
    const data=JSON.parse(event.body);
    if(data&&Object.keys(data).length===2&&typeof data.privateOnly==='boolean'&&
       (data.revision==='0'||uuid(data.revision)))return data;
  }catch{/* Never log the body. */}
}

exports.handler=async(event)=>{
  try{
    const actor=identity(event);
    if(!actor)return blocked();
    const member={TableName:MEMBERS,Key:{id:S(actor.id)}};
    const pk=S('MEMBER#'+actor.id);
    const pref={TableName:CATALOG,Key:{pk,sk:S('PREFERENCE')}};
    if(event.routeKey==='GET /me/generation'){
      const {Responses}=await db.send(new TransactGetItemsCommand({TransactItems:[
        {Get:{...member,ProjectionExpression:'#s,email,userName',ExpressionAttributeNames:{'#s':'status'}}},
        {Get:{...pref,ProjectionExpression:'privateOnly,revision'}}
      ]}));
      const m=Responses[0].Item,p=Responses[1].Item;
      if(m?.status?.S!=='active'||m.email?.S!==actor.email||m.userName?.S!==actor.userName)return blocked();
      if(!p)return preference(false,'0');
      if(typeof p.privateOnly?.BOOL!=='boolean'||!uuid(p.revision?.S))return unavailable();
      return preference(p.privateOnly.BOOL,p.revision.S);
    }
    if(event.routeKey!=='PATCH /me/generation')return reply(404,{error:'not_found'});
    const input=patch(event);
    if(!input)return reply(400,{error:'invalid_request'});
    const revision=randomUUID(),at=new Date().toISOString();
    // This is a privacy veto only. Clearing it never creates or restores an
    // agreement. A new revision makes every previous receipt ineligible.
    const value={privateOnly:{BOOL:input.privateOnly},revision:S(revision),updatedAt:S(at)};
    const guard=input.revision==='0'?{ConditionExpression:'attribute_not_exists(pk)'}:
      {ConditionExpression:'revision = :prior',ExpressionAttributeValues:{':prior':S(input.revision)}};
    await db.send(new TransactWriteItemsCommand({ClientRequestToken:revision,TransactItems:[
      {ConditionCheck:{...member,ConditionExpression:'#s = :s AND email = :email AND userName = :username',
        ExpressionAttributeNames:{'#s':'status'},ExpressionAttributeValues:{
          ':s':S('active'),':email':S(actor.email),':username':S(actor.userName)}}},
      {Put:{TableName:CATALOG,Item:{...pref.Key,...value},...guard}},
      {Put:{TableName:CATALOG,ConditionExpression:'attribute_not_exists(pk)',
        Item:{pk,sk:S('PRIVACY#'+at+'#'+revision),...value}}}
    ]}));
    return preference(input.privateOnly,revision);
  }catch(err){
    if(err?.name==='TransactionCanceledException'){
      const reasons=err.CancellationReasons;
      if(reasons?.[0]?.Code==='ConditionalCheckFailed')return blocked();
      if(reasons?.[1]?.Code==='ConditionalCheckFailed')return reply(409,{error:'revision_conflict'});
    }
    return unavailable();
  }
};
