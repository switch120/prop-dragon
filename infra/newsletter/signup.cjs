'use strict';
const {randomBytes, createHmac} = require('node:crypto');
const {S, N, address, digest, subscriber} = require('./store.cjs');
const {confirmation} = require('../email/messages.cjs');
const site = 'https://propdragon.aethercode.com';
const home = 'https://propdragon.app';
const origins = new Map([[home, 'homepage'], [site, 'homepage'], ['https://www.aethercode.com', 'access-request']]);
const random = () => randomBytes(32).toString('base64url');
const reply = (statusCode, ok = false) => ({statusCode, headers:{'cache-control':'no-store',
  'content-type':'application/json'}, body:JSON.stringify({ok})});
const conflict = e => e.name === 'ConditionalCheckFailedException' ||
  (e.name === 'TransactionCanceledException' && e.CancellationReasons?.some(r=>r.Code==='ConditionalCheckFailed'));

// A delivery failure or complaint must never be treated as a voluntary opt-out.
function withdrawn(person) {
  return person?.state.S === 'blocked' &&
    ['mailtrap-unsubscribe','mailtrap-subscription preferences update'].includes(person.consentSource.S);
}
const eligible = person => !person || person.state.S === 'off' || withdrawn(person);

function signup(store, send, enabled) {
  const {seconds, get, update, transact, put, record, key} = store;
  async function quota(id, limit, ttl) {
    try {
      await update('rate#'+id, {
        UpdateExpression:'SET #n=if_not_exists(#n,:zero)+:one, #ttl=:ttl',
        ConditionExpression:'attribute_not_exists(#n) OR #n < :limit',
        ExpressionAttributeNames:{'#n':'attempts','#ttl':'ttl'},
        ExpressionAttributeValues:{':zero':N(0),':one':N(1),':ttl':N(ttl),':limit':N(limit)}
      });
      return true;
    } catch (e) { if (conflict(e)) return false; throw e; }
  }
  async function request(email, source, ip) {
    const t = seconds(), day = Math.floor(t/86400), hour = Math.floor(t/3600);
    const expiry = t + 172800;
    const salt = (await update('salt#'+day, {
      UpdateExpression:'SET salt=if_not_exists(salt,:salt), #ttl=:ttl',
      ExpressionAttributeNames:{'#ttl':'ttl'},
      ExpressionAttributeValues:{':salt':S(random()),':ttl':N(expiry)}, ReturnValues:'ALL_NEW'
    })).Attributes.salt.S;
    const hash = value => createHmac('sha256',salt).update(value).digest('hex');
    if (!await quota('ip#'+hour+'#'+hash(ip), 8, expiry)) return reply(429);
    const previous = await get(subscriber(email));
    if (!eligible(previous)) return reply(202,true);
    if (!await quota('address#'+hour+'#'+hash(email), 2, expiry)) return reply(202,true);
    if (!await quota('day#'+day, 100, expiry)) return reply(429);
    await challenge(email, source, previous);
    return reply(202,true);
  }

  async function challenge(email, source, previous, guards = [], requestedAt = store.now()) {
    const token = random();
    const item = {id:S('confirm#'+digest(token)),email:S(email),consentSource:S(source),
      prior:S(previous?.version.S || '-'),requestedAt:N(requestedAt),ttl:N(seconds()+86400)};
    await transact([put(item),...guards]);
    const {subject,text,html} = confirmation(token,source,Boolean(previous));
    await send(email,subject,text,html);
  }

  async function confirm(token) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return reply(400);
    const id = 'confirm#'+digest(token), item = await get(id);
    if (!item || +item.ttl.N <= seconds()) return reply(410);
    const consume = {Delete:{...key(id), ConditionExpression:'#ttl > :now',
      ExpressionAttributeNames:{'#ttl':'ttl'},ExpressionAttributeValues:{':now':N(seconds())}}};
    try {
      if (item.consentSource.S === 'delivery-check') {
        await transact([consume, put({id:S('verified#delivery'),ttl:N(seconds()+86400)})]);
        return reply(200,true);
      }
      const email = item.email.S, previous = await get(subscriber(email));
      if ((previous?.version.S || '-') !== item.prior.S || !eligible(previous)) return reply(410);
      const state = withdrawn(previous) ? 'renewing' : 'active';
      await record(email, previous, state, item.consentSource.S, {extra:[consume], requestedAt:item.requestedAt});
      return reply(200,true);
    } catch(e) { if (conflict(e)) return reply(410); throw e; }
  }

  async function handle(event) {
    // The proof can only be invoked directly by the operator, once per stack.
    if (!enabled && !event.requestContext && event.deliveryCheck && address(event.deliveryCheck)?.endsWith('@aethercode.com')) {
      await challenge(address(event.deliveryCheck),'delivery-check',null,[put({id:S('sent#delivery')})]);
      return reply(202,true);
    }
    const origin = event.headers?.origin, source = origins.get(origin);
    const ip = event.requestContext?.http?.sourceIp;
    if (!source || !ip) return reply(403);
    if (event.isBase64Encoded || !/^application\/json(?:;|$)/i.test(event.headers['content-type']||'') ||
        !event.body || event.body.length > 1024) return reply(400);
    let data;
    try { data = JSON.parse(event.body); } catch { return reply(400); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400);
    if (event.routeKey === 'POST /confirm' && source === 'homepage' && Object.keys(data).length === 1) return confirm(data.token);
    if (!enabled || event.routeKey !== 'POST /subscribe') return reply(503);
    const email = address(data.email);
    if (!email || data.weekly !== true || data.website !== '' || Object.keys(data).length !== 3) return reply(400);
    return request(email,source,ip);
  }
  return {handle, challenge};
}
module.exports = {signup, reply, conflict, eligible, withdrawn};
