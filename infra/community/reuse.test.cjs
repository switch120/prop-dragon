'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {classifyReuse} = require('./reuse.cjs');

const ownerId = 'member-1', jobId = 'job-42', digest = 'a'.repeat(64);
const createdAt = '2026-10-01T09:15:00.000Z';
const provider = {id: 'fixture-product.plan', termsVersion: 'v3'};
const policy = {termsVersion: 'contributor-2', providers: [provider]};
const acceptance = {ownerId, termsVersion: policy.termsVersion,
  acceptedAt: '2026-10-01T09:14:59.000Z', active: true, reuse: true};
const review = {jobId, digest, redistribution: true, moderation: 'approved', sanitized: true};
const listing = {ownerId, digest, optIn: true};
const original = {origin: 'hosted', kind: 'model', ownerId, jobId, digest, createdAt,
  inputs: ['text'], lineage: 'original', private: false, provider, acceptance, review};
const denied = (patch, reason) => {
  assert.deepEqual(classifyReuse({...original, listing, ...patch}, policy),
    {reuse: false, listed: false, reason});
};

test('a reviewed service original defaults to unlisted reuse only under a prior grant', () => {
  for (const kind of ['model','animation','rig','sound']) {
    assert.deepEqual(classifyReuse({...original, kind}, policy),
      {reuse: true, listed: false, reason: 'eligible'});
  }
  assert.equal(classifyReuse({...original, acceptance: {...acceptance, acceptedAt: createdAt}}, policy).reuse, true);
});

test('only explicit owner consent for this version can turn on public listing', () => {
  assert.deepEqual(classifyReuse({...original, listing}, policy),
    {reuse: true, listed: true, reason: 'eligible'});
  for (const patch of [{ownerId: 'another'}, {digest: 'b'.repeat(64)}, {optIn: false},
    {optIn: 'true'}, {byline: 'extra'}]) {
    assert.equal(classifyReuse({...original, listing: {...listing, ...patch}}, policy).listed, false);
  }
});

test('client claims, imported or mixed assets and unexpected payloads fail closed', () => {
  for (const patch of [{origin: 'upload'}, {origin: 'desktop'}, {kind: 'prompt'},
    {kind: 'reference'}, {prompt: 'extra text'}, {references: ['photo']}, {ownerId: ''},
    {jobId: ' '}, {digest: 'abc'}, {digest: digest.toUpperCase()}, {createdAt: '2026-02-31T00:00:00.000Z'}]) {
    denied(patch, 'unverified_origin');
  }
  for (const lineage of ['remix','mixed','unknown',null]) denied({lineage}, 'input_lineage');
  for (const inputs of [[], 'text', ['model'], ['text','photo'], ['text','Openverse'],
    ['upload'], ['camera'], ['voice'], ['project'], ['reference'], ['sketch']]) {
    denied({inputs}, 'input_lineage');
  }
});

test('missing evidence, malformed records and inherited fields cannot authorize reuse', () => {
  for (const invalid of [null, undefined, 1, true, [], {}, Object.create(original)]) {
    assert.equal(classifyReuse(invalid, policy).reuse, false);
  }
  for (const field of Object.keys(original)) {
    const missing = {...original, listing};
    delete missing[field];
    assert.equal(classifyReuse(missing, policy).reuse, false, field);
  }
});

test('private orders, withdrawal, new terms and retroactive acceptance override a listing', () => {
  for (const value of [true, null, 0, 'false']) denied({private: value}, 'private');
  for (const patch of [{ownerId: 'another'}, {active: false}, {reuse: false}, {reuse: 'true'},
    {termsVersion: 'superseded'}, {acceptedAt: '2026-10-01T09:15:00.001Z'},
    {acceptedAt: '2026-02-30T09:15:00.000Z'}, {acceptedAt: ''}]) {
    denied({acceptance: {...acceptance, ...patch}}, 'no_active_grant');
  }
});

test('the provider and agreement version require an affirmative server allowlist', () => {
  for (const config of [undefined, {}, {...policy, providers: []},
    {...policy, providers: [null, {id: provider.id}]},
    {...policy, providers: [{...provider, termsVersion: 'v4'}]}]) {
    assert.equal(classifyReuse(original, config).reuse, false);
  }
  denied({provider: {...provider, id: 'different-plan'}}, 'provider_not_cleared');
});

test('approval binds to this job and sanitized output and requires rights and moderation', () => {
  for (const patch of [{jobId: 'other-job'}, {digest: 'b'.repeat(64)}, {redistribution: false},
    {moderation: 'pending'}, {moderation: 'blocked'}, {sanitized: false}, {sanitized: 1}]) {
    denied({review: {...review, ...patch}}, 'review_required');
  }
});
