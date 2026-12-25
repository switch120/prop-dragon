'use strict';

// For the trusted generation operator only. Assemble this projection from the
// server's job receipt, live grant and review rows. Never forward a client body.
// This decision alone neither grants rights nor authorizes a download.
const fields = (value, required, optional = []) =>
  !!value && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
  required.every(k => Object.hasOwn(value, k)) &&
  Object.keys(value).every(k => required.includes(k) || optional.includes(k));
const id = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:+/-]{0,127}$/.test(value);
const iso = value => typeof value === 'string' && value.length === 24 &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const deny = reason => ({reuse: false, listed: false, reason});

function classifyReuse(record, policy) {
  if (!fields(record, ['origin','kind','jobId','ownerId','digest','createdAt','inputs',
      'lineage','private','provider','acceptance','review'], ['listing']) ||
      record.origin !== 'hosted' || !['model','animation','rig','sound'].includes(record.kind) ||
      !id(record.jobId) || !id(record.ownerId) || !iso(record.createdAt) ||
      typeof record.digest !== 'string' || !/^[0-9a-f]{64}$/.test(record.digest)) {
    return deny('unverified_origin');
  }

  // The server folds both the immutable private order and any later opt-out
  // into this flag. Mixed or unknown input lineage always stays private.
  if (record.private !== false) return deny('private');
  if (record.lineage !== 'original' || !Array.isArray(record.inputs) ||
      record.inputs.length !== 1 || record.inputs[0] !== 'text') return deny('input_lineage');

  const {ownerId, digest, acceptance, provider, review, listing} = record;
  // createdAt is the job request time. Later acceptance cannot open past work.
  if (!fields(acceptance, ['ownerId','termsVersion','acceptedAt','active','reuse']) ||
      acceptance.ownerId !== ownerId || !id(policy?.termsVersion) ||
      acceptance.termsVersion !== policy.termsVersion || !iso(acceptance.acceptedAt) ||
      acceptance.acceptedAt > record.createdAt || acceptance.active !== true ||
      acceptance.reuse !== true) return deny('no_active_grant');

  // Provider IDs identify the specific generation product and plan. An empty
  // policy, missing agreement or changed terms version disables eligibility.
  if (!fields(provider, ['id','termsVersion']) || !id(provider.id) || !id(provider.termsVersion) ||
      !Array.isArray(policy.providers) || !policy.providers.some(p =>
        fields(p, ['id','termsVersion']) && p.id === provider.id &&
        p.termsVersion === provider.termsVersion)) return deny('provider_not_cleared');

  // Review covers the prompt, subject, inputs, all output components and
  // redistribution. Bind approval to the sanitized bytes for this exact job.
  if (!fields(review, ['jobId','digest','redistribution','moderation','sanitized']) ||
      review.jobId !== record.jobId || review.digest !== digest ||
      review.redistribution !== true || review.moderation !== 'approved' ||
      review.sanitized !== true) return deny('review_required');

  const listed = fields(listing, ['ownerId','digest','optIn']) &&
    listing.ownerId === ownerId && listing.digest === digest && listing.optIn === true;
  return {reuse: true, listed, reason: 'eligible'};
}

module.exports = {classifyReuse};
