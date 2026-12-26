'use strict';
const {DynamoDBClient,TransactGetItemsCommand,TransactWriteItemsCommand}=require('@aws-sdk/client-dynamodb');
const {randomUUID}=require('node:crypto');
const {extras}=require('./packs.cjs');
const {identity,uuid}=require('./identity.cjs');
const {report,merge,allowance}=require('./allowance.cjs');
const {CATALOG,MEMBERS}=process.env;
const db=new DynamoDBClient({maxAttempts:2});
const S=value=>({S:value});
const reply=(statusCode,body)=>({statusCode,headers:{'cache-control':'no-store','content-type':'application/json'},
  body:JSON.stringify(body)});
const fail=(code=503)=>reply(code,{error:code===403?'forbidden':code===400?'invalid_report':'unavailable'});
exports.handler=async event=>{
  try {
    const actor=identity(event);
    if(!actor)return fail(403);
    const now=Date.now();
    let update,order;
    if(['PATCH /me/usage','POST /me/usage'].includes(event.routeKey)){
      if(event.isBase64Encoded||typeof event.body!=='string'||event.body.length>4096)return fail(400);
      try{update=JSON.parse(event.body);}catch{return fail(400);}
      if(event.routeKey==='POST /me/usage'){
        order=update;
        update=undefined;
        if(!order||Object.keys(order).length!==3||!['agent','render'].includes(order.pool)||
          !Number.isSafeInteger(order.cents)||(order.revision!=='0'&&!uuid(order.revision)))return fail(400);
      }else if(!report(update,now))return fail(400);
    }else if(event.routeKey!=='GET /me/usage')return fail(404);
    const member={TableName:MEMBERS,Key:{id:S(actor.id)}};
    const owner={TableName:MEMBERS,Key:{id:S('!owner')}};
    const key={pk:S('USAGE#'+actor.id),sk:S('PILOT1')};
    const trialKey={pk:S('TRIAL#'+actor.id),sk:S('PACKS1')};
    const paidKey={pk:S('PAID#'+actor.id),sk:S('PACKS1')};
    const guard=row=>row?{ConditionExpression:'#v = :v',ExpressionAttributeNames:{'#v':'revision'},
      ExpressionAttributeValues:{':v':row.revision}}:{ConditionExpression:'attribute_not_exists(pk)'};
    // Optimistic write. On conflict, re-read membership and recalculate the merged totals.
    for(let attempt=0;attempt<3;attempt++){
      const {Responses:rows}=await db.send(new TransactGetItemsCommand({TransactItems:[
        {Get:{...member,ProjectionExpression:'#s,#r,#p,email,userName,billingGrant',
          ExpressionAttributeNames:{'#s':'status','#r':'role','#p':'plan'}}},
        {Get:{...owner,ProjectionExpression:'memberId'}},
        {Get:{TableName:CATALOG,Key:key}},
        {Get:{TableName:CATALOG,Key:trialKey}},
        {Get:{TableName:CATALOG,Key:paidKey}},
        {Get:{TableName:CATALOG,Key:{pk:S('HOSTED#'+actor.id),sk:S('SETTLED1')}}}
      ]}));
      const m=rows[0].Item,item=rows[2].Item;
      if(m?.status?.S!=='active'||m.email?.S!==actor.email||m.userName?.S!==actor.userName)return fail(403);
      const isOwner=m.role?.S==='global-admin'&&rows[1].Item?.memberId?.S===actor.id;
      const previous=item?JSON.parse(item.counters.S):{};
      const devices=update?merge(previous,update,now):previous;
      if(!devices)return fail(409);
      const settled=rows[5].Item;
      const result=allowance(m.plan.S,isOwner,devices,now,settled?JSON.parse(settled.counters.S):{},m.billingGrant?.S?JSON.parse(m.billingGrant.S):undefined);
      const trial=rows[3].Item;
      const extra=result.extra=extras(m.plan.S,isOwner,trial,rows[4].Item);
      const writes=[{ConditionCheck:{...member,ConditionExpression:'#s = :s AND email = :email AND userName = :u AND #p = :p AND #r = :r',
        ExpressionAttributeNames:{'#s':'status','#p':'plan','#r':'role'},
        ExpressionAttributeValues:{':s':S('active'),':email':m.email,':u':m.userName,':p':m.plan,':r':m.role}}}];
      if(order){
        if(!isOwner)return fail(403);
        // One successful confirmation per wallet revision, even across devices.
        if(order.revision!==extra.revision||order.cents!==extra.prices[order.pool])return fail(409);
        extra.test[order.pool]+=extra.size;
        if(!Number.isSafeInteger(extra.test[order.pool]))return fail(409);
        writes.push({ConditionCheck:{...owner,ConditionExpression:'memberId = :id',ExpressionAttributeValues:{':id':S(actor.id)}}},
          {Put:{TableName:CATALOG,ConditionExpression:'attribute_not_exists(pk)',Item:{
            pk:trialKey.pk,sk:S('RECEIPT#'+order.revision),pool:S(order.pool),credits:{N:String(extra.size)},
            quotedCents:{N:String(order.cents)},createdAt:S(new Date(now).toISOString())}}});
      }else{
        const counters=JSON.stringify(devices);
        if(!update||counters===item?.counters.S)return reply(200,result);
        const latest=Object.values(devices).flatMap(days=>Object.keys(days)).sort().at(-1);
        const pilotExpiresAt={N:String(Date.parse(latest)/1000+38*86400)};
        writes.push({Put:{TableName:CATALOG,Item:{...key,counters:S(counters),pilotExpiresAt,revision:S(randomUUID())},...guard(item)}});
      }
      if(order){
        extra.revision=randomUUID();
        writes.push({Put:{TableName:CATALOG,...guard(trial),Item:{...trialKey,revision:S(extra.revision),
          agent:{N:String(extra.test.agent)},render:{N:String(extra.test.render)}}}});
      }
      try{
        await db.send(new TransactWriteItemsCommand({TransactItems:writes}));
        return reply(200,result);
      }catch(e){if(e?.name!=='TransactionCanceledException')throw e;}
    }
    return fail(409);
  }catch{return fail();}
};
