'use strict';
const {ScanCommand} = require('@aws-sdk/client-dynamodb');
const {subscriber,S,N,address} = require('./store.cjs');
const {conflict,eligible,withdrawn} = require('./signup.cjs');

// Small invite-only directory. Read only fields needed to reconcile preferences.
// Never grant access or infer consent from sign-in, an invite or an older opt-in.
async function reconcile(db, store, members, start, challenge) {
  let cursor;
  do {
    const page = await db.send(new ScanCommand({TableName:members,ConsistentRead:true,Select:'SPECIFIC_ATTRIBUTES',
      ExclusiveStartKey:cursor,ProjectionExpression:'id, email, #status, marketingOptIn, marketingUpdatedAt, marketingSource',
      FilterExpression:'attribute_exists(#role)',ExpressionAttributeNames:{'#role':'role','#status':'status'}}));
    for (const row of page.Items) {
      const email = address(row.email?.S);
      if (!email) continue;
      const person = await store.get(subscriber(email));
      const changed = Date.parse(row.marketingUpdatedAt?.S);
      const active = row.status?.S === 'active';
      const opted = row.marketingOptIn?.BOOL === true;
      // A withdrawal can arrive after a link was requested but before confirmation.
      // Compare with the original request even if this worker first sees both at once.
      const confirmed = ['active','renewing'].includes(person?.state.S);
      const since = !opted && confirmed ? person.requestedAt : undefined;
      const explicit = changed >= start && changed > Number(since?.N || person?.changedAt.N || 0) &&
        ['desktop-updates-v1','web-product-updates-v1'].includes(row.marketingSource?.S);
      if (!active && confirmed) {
        await store.record(email,person,'off','account-suspended');
      } else if (active && explicit && !opted && (eligible(person) || confirmed)) {
        // Invalidate any outstanding rejoin link without losing the provider hold.
        if (withdrawn(person) || person?.state.S==='renewing') {
          await store.record(email,person,'blocked','mailtrap-unsubscribe',{at:changed});
        } else await store.record(email,person,'off',row.marketingSource.S,{at:changed});
      } else if (active && explicit && opted && eligible(person)) {
        // Older clients offered occasional updates. Request fresh weekly consent.
        const id = 'requested#'+row.id.S+'#'+changed;
        if (await store.get(id)) continue;
        const once = store.put({id:S(id),requestedAt:N(changed)});
        try { await challenge(email,row.marketingSource.S,person,[once],changed); }
        catch(e) { if (!conflict(e)) throw e; }
      } else if (person && opted && !confirmed) {
        // A suppression / withdrawal cannot change a plan, role or login.
        const time = new Date(store.now()).toISOString();
        try {
          await store.transact([
            {ConditionCheck:{...store.key(person.id.S),ConditionExpression:'#v=:v',
              ExpressionAttributeNames:{'#v':'version'},ExpressionAttributeValues:{':v':person.version}}},
            {Update:{TableName:members, Key:{id:row.id},
              ConditionExpression:'marketingOptIn=:on AND marketingUpdatedAt=:prior',
              UpdateExpression:'SET marketingOptIn=:off, marketingSource=:source, marketingUpdatedAt=:time',
              ExpressionAttributeValues:{':on':{BOOL:true},':off':{BOOL:false},':prior':row.marketingUpdatedAt,
                ':source':S('weekly-withdrawal'),':time':S(time)}}}
          ]);
        } catch(e) { if (!conflict(e)) throw e; }
      }
    }
    cursor = page.LastEvaluatedKey;
  } while(cursor);
}
module.exports = {reconcile};
