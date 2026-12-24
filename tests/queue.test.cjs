const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ProjectQueue } = require('../dist/api/queue.js');

test('ten projects get one startup scan, then two active and one pinned keep refreshing', async () => {
  const projects = Array.from({length:10}, (_,i) => 'project-' + i);
  const [a,b,pin] = projects;
  const checked = [];
  let now = 0;
  const queue = new ProjectQueue(async id => { checked.push(id); }, new Set([pin]), () => now);
  for (const id of projects) queue.enqueue(id);
  await queue.idle();
  assert.deepEqual(checked.splice(0), projects);
  for (let tick = 0; tick < 6; tick++) {
    now += 6000;
    queue.touch(a);
    queue.touch(b);
    queue.touch(a);
    queue.poll();
    await queue.idle();
    assert.deepEqual(checked.splice(0), [a,b,pin]);
  }
  now += 16000;
  queue.poll();
  await queue.idle();
  assert.deepEqual(checked.splice(0), [pin]);
  queue.touch(a);
  await queue.idle();
  assert.deepEqual(checked, [a]);
});

test('global scan concurrency is bounded, opened projects jump the queue, and pending work coalesces', async () => {
  const started = [];
  let running = 0;
  let peak = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const queue = new ProjectQueue(async id => {
    started.push(id);
    peak = Math.max(peak, ++running);
    await gate;
    running--;
  }, new Set(['pinned']));
  for (const id of ['a','b','waiting','selected','pinned']) queue.enqueue(id);
  await Promise.resolve();
  assert.deepEqual(started, ['a','b']);
  queue.touch('selected');
  queue.touch('a');
  queue.poll();
  queue.poll();
  release();
  await queue.idle();
  assert.equal(peak, 2);
  assert.deepEqual(started, ['a','b','selected','waiting','pinned']);
});

test('stopping drops pending scans and waits for both running projects', async () => {
  const completed = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const queue = new ProjectQueue(async id => {
    await gate;
    completed.push(id);
  }, new Set());
  for (const id of ['a','b','pending']) queue.enqueue(id);
  await Promise.resolve();
  const stopping = queue.stop();
  queue.touch('late');
  release();
  await stopping;
  assert.deepEqual(completed, ['a','b']);
});
