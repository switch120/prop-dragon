'use strict';
const {createHash, randomUUID} = require('node:crypto');
const {GetItemCommand, TransactWriteItemsCommand, UpdateItemCommand} = require('@aws-sdk/client-dynamodb');
const S = S => ({S}), N = value => ({N: String(value)});
const digest = value => createHash('sha256').update(value).digest('hex');
const subscriber = email => 'sub#' + digest(email);
function address(value) {
  if (typeof value !== 'string') return;
  const email = value.trim().toLowerCase();
  const local = email.split('@')[0];
  if (email.length <= 254 && local.length <= 64 && !local.startsWith('.') &&
      !local.endsWith('.') && !local.includes('..') &&
      /^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(email)) return email;
}

function store(db, TableName, now = Date.now) {
  const key = id => ({TableName, Key: {id: S(id)}});
  const get = async id => (await db.send(new GetItemCommand({...key(id), ConsistentRead:true}))).Item;
  const transact = TransactItems => db.send(new TransactWriteItemsCommand({TransactItems}));
  const update = (id, params) => db.send(new UpdateItemCommand({...key(id), ...params}));
  const put = item => ({Put:{TableName, Item:item, ConditionExpression:'attribute_not_exists(id)'}});
  const seconds = () => Math.floor(now()/1000);
  // One conditional replacement of the current choice, its history entry and
  // (for a confirmation) the consumed token. The sparse index is a durable outbox.
  async function record(email, previous, state, source, {extra = [], at = now(), requestedAt, synced = false} = {}) {
    const id = subscriber(email), version = randomUUID();
    const fields = {version:S(version), state:S(state), consentSource:S(source),
      changedAt:N(at), notice:S('prop-dragon-weekly-v2')};
    if (requestedAt) fields.requestedAt = requestedAt;
    if (state==='renewing') fields.withdrawal = previous.consentSource;
    const item = {id:S(id), email:S(email), ...fields, queue:S('mailtrap'), due:N(seconds())};
    // Someone declining before ever joining must never be disclosed to a vendor.
    if (synced) item.syncedAt = N(seconds());
    if (synced || (!previous && state==='off')) {
      delete item.queue;
      delete item.due;
    }
    const condition = previous ? {
      ConditionExpression:'#v = :prior', ExpressionAttributeNames:{'#v':'version'},
      ExpressionAttributeValues:{':prior':previous.version}
    } : {ConditionExpression:'attribute_not_exists(id)'};
    await transact([
      {Put:{TableName,Item:item,...condition}},
      put({id:S('history#'+id+'#'+at+'#'+version), ...fields}),
      ...extra
    ]);
    return item;
  }
  return {TableName, key, get, transact, update, put, seconds, record, now};
}
module.exports = {S, N, address, digest, subscriber, store};
