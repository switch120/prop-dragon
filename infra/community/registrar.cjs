'use strict';

const {DynamoDBClient, GetItemCommand, TransactWriteItemsCommand} = require('@aws-sdk/client-dynamodb');
const {classifyReuse} = require('./reuse.cjs');
const {CATALOG, MEMBERS, TERMS_VERSION, PROVIDERS} = process.env;
const db = new DynamoDBClient({maxAttempts: 2});
const S = value => ({S: value});
const B = value => ({BOOL: value});
const key = (pk, sk) => ({pk: S(pk), sk: S(sk)});
const uuid = value => typeof value === 'string' &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const revision = value => typeof value === 'string' && value !== '0' &&
  /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
const decode = value => {
  try { return JSON.parse(value); } catch { return null; }
};
const deny = reason => ({registered: false, listed: false, reason});

// One transaction rechecks the exact receipt and all live policy state at commit.
// Revision tokens must never be recycled, even after restoring an earlier setting.
function check(TableName, Key, expected, tombstone) {
  const names = {}, values = {}, where = [];
  for (const [field, value] of Object.entries(expected)) {
    names['#'+field] = field;
    values[':'+field] = value;
    where.push('#'+field+' = :'+field);
  }
  if (tombstone) {
    names['#tombstone'] = tombstone;
    where.push('attribute_not_exists(#tombstone)');
  }
  return {ConditionCheck: {TableName, Key, ConditionExpression: where.join(' AND '),
    ExpressionAttributeNames: names, ExpressionAttributeValues: values}};
}
const put = (pk, sk, data) => ({Put: {TableName: CATALOG, Item: {...key(pk, sk), ...data},
  ConditionExpression: 'attribute_not_exists(pk)'}});

// Internal operator invocation only. No client can submit a receipt, digest,
// owner, grant or approval here. This role cannot create or modify evidence.
exports.handler = async event => {
  if (!event || Object.keys(event).length !== 1 || !Object.hasOwn(event, 'jobId') ||
      !uuid(event.jobId)) return deny('invalid_request');
  const providers = decode(PROVIDERS);
  if (!CATALOG || !MEMBERS || !TERMS_VERSION || !Array.isArray(providers) || !providers.length)
    return deny('disabled');
  const jobId = event.jobId, source = 'SOURCE#'+jobId;
  const receipt = key(source, 'RECEIPT');
  try {
    const {Item} = await db.send(new GetItemCommand({
      TableName: CATALOG, Key: receipt, ConsistentRead: true
    }));
    const payload = Item?.payload?.S, preference = Item?.preferenceRevision?.S;
    const grant = Item?.grantRevision?.S, review = Item?.reviewRevision?.S;
    const record = decode(payload);
    if (record?.jobId !== jobId || !uuid(record.ownerId) || !revision(grant) ||
        !revision(review) || (preference !== '0' && !uuid(preference))) return deny('invalid_receipt');
    const decision = classifyReuse(record, {termsVersion: TERMS_VERSION, providers});
    if (!decision.reuse) return deny(decision.reason);

    const {ownerId, digest, kind, createdAt, provider, acceptance} = record;
    const revisions = {preferenceRevision: S(preference), grantRevision: S(grant), reviewRevision: S(review)};
    const preferences = key('MEMBER#'+ownerId, 'PREFERENCE');
    const pointer = {jobId: S(jobId), digest: S(digest), kind: S(kind), createdAt: S(createdAt)};
    const sort = createdAt+'#'+jobId+'#'+digest;
    const listed = B(decision.listed);
    const TransactItems = [
      check(CATALOG, receipt, {payload: S(payload), ...revisions}),
      check(MEMBERS, {id: S(ownerId)}, {status: S('active')}),
      preference === '0'
        ? {ConditionCheck: {TableName: CATALOG, Key: preferences, ConditionExpression: 'attribute_not_exists(pk)'}}
        : check(CATALOG, preferences, {revision: S(preference), privateOnly: B(false)}),
      check(CATALOG, key(source, 'GRANT#'+digest), {
        ownerId: S(ownerId), revision: S(grant), preferenceRevision: S(preference),
        termsVersion: S(TERMS_VERSION), acceptedAt: S(acceptance.acceptedAt),
        active: B(true), reuse: B(true), listed
      }, 'withdrawnAt'),
      check(CATALOG, key(source, 'REVIEW#'+digest), {
        revision: S(review), moderation: S('approved'), sanitized: B(true), redistribution: B(true)
      }, 'revokedAt'),
      put('ASSET#'+jobId, 'VERSION#'+digest, {...pointer, ...revisions, listed,
        ownerId: S(ownerId), termsVersion: S(TERMS_VERSION), providerId: S(provider.id),
        providerTermsVersion: S(provider.termsVersion)}),
      put('OWNER#'+ownerId, sort, {...pointer, listed})
    ];
    // Index rows locate versions only. A future reader must reauthorize against
    // the current grant, review, preference, policy and membership on each use.
    if (decision.listed) TransactItems.push(put('BROWSE#'+kind, sort, pointer));
    await db.send(new TransactWriteItemsCommand({TransactItems}));
    return {registered: true, listed: decision.listed, reason: 'registered'};
  } catch (err) {
    // Never return SDK messages, submitted evidence or conditional failure data.
    return deny(err?.name === 'TransactionCanceledException' ? 'conflict' : 'unavailable');
  }
};
