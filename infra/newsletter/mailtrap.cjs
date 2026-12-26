'use strict';
const {createHmac,timingSafeEqual} = require('node:crypto');
const {QueryCommand} = require('@aws-sdk/client-dynamodb');
const {address,subscriber,N,S,digest} = require('./store.cjs');
const {reply,withdrawn} = require('./signup.cjs');

// Dedicated Weekly campaign topic on the Aethercode sending domain.
const topicId = 9617, domainId = 1325086;
function weeklyTopic(topic) {
  return topic.subscription_topic_id === topicId && (topic.domain_id == null || topic.domain_id === domainId);
}

async function webhook(store,event,secret) {
  const signature = event.headers?.['mailtrap-signature'];
  if (!secret || !/^[0-9a-f]{64}$/i.test(signature || '')) return reply(401);
  const body = Buffer.from(event.body || '',event.isBase64Encoded?'base64':'utf8');
  const expected = createHmac('sha256',secret).update(body).digest();
  if (!timingSafeEqual(expected,Buffer.from(signature,'hex'))) return reply(401);
  let events;
  try { ({events} = JSON.parse(body)); } catch { return reply(400); }
  if (!Array.isArray(events)) return reply(400);
  for (const item of events) {
    const email = address(item?.email);
    if (!email) continue;
    const reason = item.event;
    const hard = reason === 'spam' || reason === 'bounce';
    const global = reason === 'unsubscribe' ||
      (reason === 'subscription preferences update' && item.unsubscribed===true);
    const preferences = item.subscription_topics;
    if (!hard && !global && !(reason === 'subscription preferences update' &&
        preferences?.some(t=>weeklyTopic(t) && t.status==='unsubscribed'))) continue;
    if (item.domain_id != null && item.domain_id !== domainId) continue;
    const previous = await store.get(subscriber(email));
    if (!previous || (previous.state.S==='blocked' && !withdrawn(previous))) continue;
    // Replayed opt-outs must not cancel a later confirmed return. A new opt-out
    // (even while blocked) rotates the version and invalidates outstanding links.
    const key = item.event_id && 'event#'+digest(email+'#'+item.event_id);
    if (key && await store.get(key)) continue;
    if (!hard && item.timestamp && (Number(item.timestamp)+1)*1000 <= Number(previous.requestedAt?.N)) continue;
    const extra = key ? [store.put({id:S(key),ttl:N(store.seconds()+30*86400)})] : [];
    await store.record(email,previous,'blocked','mailtrap-'+(global?'unsubscribe':reason),{extra});
  }
  return reply(200,true);
}

// The Contacts API flag is broader than list membership. Only a recent,
// freshly confirmed, voluntary opt-out on this single-topic contact qualifies.
function canRestore(data, listId, row, now) {
  const topics = data.subscription_topics;
  return row.withdrawal?.S==='mailtrap-unsubscribe' && !row.restoreAttemptedAt &&
    now-Number(row.changedAt.N) < 86400000 && Number(data.updated_at) <= Number(row.changedAt.N) &&
    data.status==='unsubscribed' && data.list_ids.every(id=>id===listId) &&
    topics?.length===1 && topics[0].domain_id===domainId && weeklyTopic(topics[0]) &&
    topics[0].status==='subscribed';
}

async function patchContact(fetcher,config,email,add,renewal) {
  const {token,listId} = config;
  if (!Number.isSafeInteger(listId) || listId <= 0 || !token) throw Error('Missing marketing configuration');
  const endpoint = 'https://mailtrap.io/api/contacts/'+encodeURIComponent(email);
  const request = {headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    redirect:'error',signal:AbortSignal.timeout(5000)};
  // PATCH can create a contact. Never create one for a person who opted out.
  let waiting = false;
  if (!add || renewal) {
    const current = await fetcher(endpoint,request);
    if (current.status === 404) return renewal ? 'waiting' : undefined;
    if (!current.ok) throw Error('Contact read failed');
    const {data} = await current.json();
    if (data?.email?.toLowerCase() !== email || !Array.isArray(data.list_ids)) throw Error('Invalid contact');
    if (renewal) {
      // Claim this single restoration against the current choice immediately
      // before PATCH. Never repeat it on a timeout or a later withdrawal.
      if (canRestore(data,listId,renewal.row,renewal.now())) {
        await renewal.claim();
        const result = await fetcher(endpoint,{...request,method:'PATCH',
          body:JSON.stringify({contact:{email,unsubscribed:false}})});
        if (!result.ok) throw Error('Contact restoration failed');
        const restored = (await result.json()).data;
        if (restored?.email?.toLowerCase()!==email) throw Error('Wrong contact');
        // Verify topic and account status independently on the next read.
        return 'waiting';
      }
      const topic = data.subscription_topics?.find(weeklyTopic);
      waiting = data.status!=='subscribed' || topic?.status!=='subscribed';
      add = !waiting;
    }
    if (data.list_ids.includes(listId) === add) return waiting ? 'waiting' : undefined;
  }
  // Ordinary list changes never change the contact’s subscription status.
  const contact = {email,[add?'list_ids_included':'list_ids_excluded']:[listId]};
  const response = await fetcher(endpoint,{...request,method:'PATCH',body:JSON.stringify({contact})});
  if (!response.ok) throw Error('List update failed');
  const {data} = await response.json();
  if (data?.email?.toLowerCase() !== email) throw Error('Wrong contact');
  if (add && data.status === 'unsubscribed') return renewal ? 'waiting' : 'blocked';
  if (!Array.isArray(data.list_ids) || data.list_ids.includes(listId) !== add ||
      (add && data.status !== 'subscribed')) throw Error('Unconfirmed list update');
  if (waiting) return 'waiting';
}

// Single reserved worker. Reread the choice after the eventually consistent
// index lookup. A newer choice always leaves another operation in the queue.
async function drain(db, store, config, fetcher = fetch) {
  const {Items} = await db.send(new QueryCommand({
    TableName:store.TableName, IndexName:'Due', Limit:8,
    KeyConditionExpression:'#queue=:queue AND due<=:now',
    ExpressionAttributeNames:{'#queue':'queue'},
    ExpressionAttributeValues:{':queue':S('mailtrap'),':now':N(store.seconds())}
  }));
  let failed = 0;
  for (const {id} of Items) {
    const row = await store.get(id.S);
    if (!row?.queue || Number(row.due.N)>store.seconds()) continue;
    const guard = {ConditionExpression:'#v=:v',
      ExpressionAttributeNames:{'#v':'version','#queue':'queue'},ExpressionAttributeValues:{':v':row.version}};
    try {
      const renewing = row.state.S==='renewing';
      const renewal = renewing && {row,now:store.now,claim:()=>store.update(id.S,{
        ConditionExpression:'#v=:v AND attribute_not_exists(restoreAttemptedAt)',
        ExpressionAttributeNames:{'#v':'version'},
        UpdateExpression:'SET restoreAttemptedAt=:now',
        ExpressionAttributeValues:{':v':row.version,':now':N(store.now())}
      })};
      const result = await patchContact(fetcher,config,row.email.S,row.state.S==='active',renewal);
      if (result === 'waiting') {
        await store.update(id.S,{ConditionExpression:'#v=:v',ExpressionAttributeNames:{'#v':'version'},
          UpdateExpression:'SET due=:next REMOVE attempts',
          ExpressionAttributeValues:{':v':row.version,':next':N(store.seconds()+300)}});
      } else if (renewing) {
        await store.record(row.email.S,row,'active',row.consentSource.S,{requestedAt:row.requestedAt,synced:true});
      } else if (result === 'blocked') {
        await store.record(row.email.S,row,'blocked','mailtrap-suppression');
      } else {
        await store.update(id.S,{...guard,UpdateExpression:'SET syncedAt=:now REMOVE #queue, due, attempts',
          ExpressionAttributeValues:{...guard.ExpressionAttributeValues,':now':N(store.seconds())}});
      }
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') continue;
      failed++;
      const attempts = Number(row.attempts?.N||0)+1;
      await store.update(id.S,{ConditionExpression:'#v=:v',ExpressionAttributeNames:{'#v':'version'},
        UpdateExpression:'SET due=:next, attempts=:count',
        ExpressionAttributeValues:{':v':row.version,':count':N(attempts),
          ':next':N(store.seconds()+Math.min(3600,60*2**attempts))}}).catch(e=>{
        if (e.name!=='ConditionalCheckFailedException') throw e;
      });
    }
  }
  if (failed) throw Error('Marketing sync incomplete');
  return {processed:Items.length};
}
module.exports = {patchContact, drain, webhook};
