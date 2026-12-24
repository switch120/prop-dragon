const {test} = require('node:test');
const assert = require('node:assert/strict');
const {ThumbnailQueue, serveThumbnail} = require('../dist/api/thumbnails');

const wanted = () => true;

test('model thumbnails share a render across callers, with project and version isolation and LRU eviction', async () => {
  const queue = new ThumbnailQueue(2);
  let calls = 0;
  const request = key => queue.get(key, async () => Buffer.from([++calls]), wanted);
  const initial = request('a/model/v1');
  assert.equal(initial, request('a/model/v1'));
  const first = await initial;
  await request('b/model/v1');
  assert.equal(await request('a/model/v1'), first);
  assert.notEqual(await request('a/model/v2'), first);
  assert.equal(calls, 3);
  await request('b/model/v1');
  assert.equal(calls, 4);
});

test('a failed model decode is throttled, then retried', async () => {
  let now = 100;
  const queue = new ThumbnailQueue(2, () => now);
  const ok = async () => Buffer.from('new');
  assert.equal(await queue.get('a', async () => {throw new Error();}, wanted), null);
  assert.equal(await queue.get('a', ok, wanted), null);
  now += 30_001;
  assert.deepEqual(await queue.get('a', ok, wanted), await ok());
});

test('at most two thumbnails run together, abandoned requests do not block later visible rows', async () => {
  const queue = new ThumbnailQueue();
  let release;
  const held = new Promise(resolve => {release = resolve;});
  const a = queue.get('a', () => held, wanted);
  const b = queue.get('b', () => held, wanted);
  const rendered = [];
  const load = name => async () => {rendered.push(name); return Buffer.from(name);};
  const c = queue.get('c', load('c'), () => false);
  const d = queue.get('d', load('d'), () => false);
  const otherTab = queue.get('d', load('d'), wanted);
  assert.deepEqual(rendered, []);
  release(null);
  await Promise.all([a, b, c, d, otherTab]);
  assert.deepEqual(rendered, ['d']);
  await queue.get('c', load('c'), wanted);
  assert.deepEqual(rendered, ['d','c']);
});

test('thumbnails require a model and the exact catalog version', async () => {
  const item = {id:'model', kind:'model', version:'updated'};
  for (const v of [undefined, 'stale', ['updated'], 'updated']) {
    const asset = v === 'updated' ? {...item, kind:'sound'} : item;
    await assert.rejects(serveThumbnail({}, 'a', asset, {query:{v}}, {}), e => e.getStatus() === 404);
  }
});
