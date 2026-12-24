const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runLoop, compareMetrics } = require('../dist/api/review-loop.js');
const { cost, CopperError } = require('../dist/api/artist.js');

const scale = (factor, title = 'Scale ' + factor) => ({
  title, edits: [{kind:'scale', target:-1, factor, color:'', metallic:-1, roughness:-1}],
});
const outcome = (decision, revision = {title:'', edits:[]}) => ({
  review: {decision, revision, critique:'Observed ' + decision},
  safe:true, reason:'',
});

// Script the renderer and capture the audit trail without a provider, database or game.
async function exercise(ideas, slots, steps) {
  const recorded = [];
  let renders = 0;
  const attempts = await runLoop(ideas, slots, async (idea, index) => {
    const step = steps[renders++];
    assert.ok(step, 'unexpected extra render');
    assert.equal(index, renders);
    assert.equal(recorded.length, renders - 1, 'persist each attempt before rendering again');
    assert.deepEqual(idea, step.idea);
    return step.result;
  }, async item => {
    await Promise.resolve();
    recorded.push(structuredClone(item));
  }, new AbortController().signal);
  assert.equal(renders, steps.length);
  assert.deepEqual(recorded, attempts);
  for (const [i, {idea, result, accepted}] of steps.entries()) {
    const item = recorded[i];
    assert.equal(item.index, i + 1);
    assert.deepEqual(item.idea, idea);
    assert.deepEqual(item.review, result.review);
    assert.equal(item.safe, result.safe);
    assert.equal(item.reason, result.reason);
    assert.equal(item.accepted, accepted);
  }
}

test('Copper reviews a replacement recipe before the next proposal and keeps both successful candidates', async () => {
  const first = scale(1.4), correction = scale(1.1), second = scale(.8);
  await exercise([first,second], 2, [
    {idea:first, result:outcome('revise', correction), accepted:false},
    {idea:correction, result:outcome('ready'), accepted:true},
    {idea:second, result:outcome('ready'), accepted:true},
  ]);
});

test('a local safety failure overrides ready and leaves the requested slot available', async () => {
  const unsafe = scale(1.5), next = scale(1.05);
  const source = {sourceSha256:'a'.repeat(64), meshes:2, triangles:32, vertices:24, bones:4,
    clips:['Idle','Walk'], materials:['Fabric'], packedImages:1, visible:true, clipped:false, coverage:.42};
  const check = changes => compareMetrics(source, {...source, ...changes});
  for (const changes of [
    {meshes:1}, {triangles:30}, {vertices:23}, {bones:3}, {clips:['Idle']}, {materials:['Metal']},
    {packedImages:0}, {visible:false}, {clipped:true}, {coverage:0}, {coverage:NaN},
  ]) {
    const result = check(changes);
    assert.equal(result.safe, false, Object.keys(changes)[0]);
    assert.ok(result.reason);
  }
  await exercise([unsafe,next,scale(.9)], 1, [
    {idea:unsafe, result:{...outcome('ready'), ...check({clipped:true})}, accepted:false},
    {idea:next, result:{...outcome('ready'), ...check({coverage:.46})}, accepted:true},
  ]);
});

test('three renders is a hard limit even when every review requests a different edit', async () => {
  const ideas = [1.4,1.3,1.2,1.1].map(factor => scale(factor));
  await exercise([ideas[0],scale(.8)], 2, ideas.slice(0,3).map((idea,i) => ({
    idea, result:outcome('revise', ideas[i+1]), accepted:false,
  })));
});

test('a new title cannot retry the same edits or consume another render', async () => {
  const first = scale(1.12), other = scale(.87);
  await exercise([first,other], 1, [
    {idea:first, result:outcome('revise', scale(1.12, 'Same edits, new label')), accepted:false},
    {idea:other, result:outcome('ready'), accepted:true},
  ]);
});

test('a revision cycle cannot resurrect an earlier rejected recipe', async () => {
  const original = scale(1.12), revision = scale(1.08);
  await exercise([original], 1, [
    {idea:original, result:outcome('revise', revision), accepted:false},
    {idea:revision, result:outcome('revise', scale(1.12, 'Back to the first idea')), accepted:false},
  ]);
});

test('an empty plan does no work and a stop verdict never accepts a preview', async () => {
  await exercise([], 1, []);
  const idea = scale(.92);
  await exercise([idea], 1, [{idea, result:outcome('stop'), accepted:false}]);
});

test('empty and oversized recipes are skipped and repeated edits are rendered only once', async () => {
  const first = scale(.9), second = scale(1.1);
  await exercise([{title:'No change', edits:[]}, {title:'Too many', edits:Array(9).fill(first.edits[0])},
    first, scale(.9, 'Duplicate'), second], 2, [
    {idea:first, result:outcome('ready'), accepted:true},
    {idea:second, result:outcome('ready'), accepted:true},
  ]);
});

for (const when of ['before rendering', 'during review']) {
  test('cancellation ' + when + ' prevents acceptance and further renders', async () => {
    const control = new AbortController();
    const recorded = [];
    let renders = 0;
    if (when === 'before rendering') control.abort();
    const attempts = await runLoop([scale(1.2),scale(.9)], 2, async () => {
      renders++;
      control.abort();
      return outcome('ready');
    }, async item => { recorded.push(structuredClone(item)); }, control.signal).catch(error => {
      assert.equal(error.name, 'AbortError');
      return [];
    });
    assert.equal(renders, when === 'before rendering' ? 0 : 1);
    assert.ok([...recorded,...attempts].every(item => item.accepted === false));
    if (!renders) assert.equal(recorded.length, 0);
  });
}

test('failed audit persistence prevents further renders and returning an unrecorded candidate', async () => {
  let renders = 0;
  await assert.rejects(runLoop([scale(.88),scale(1.12)], 2, async () => {
    renders++;
    return outcome('ready');
  }, async () => { throw new Error('Audit unavailable'); }, new AbortController().signal), /Audit unavailable/);
  assert.equal(renders, 1);
});

test('Copper charges whole microdollars, rounding fractional totals up once per request', () => {
  assert.equal(cost('gpt-6-luna', 0, 0), 0);
  assert.equal(cost('gpt-6-luna', 1, 0), 1);
  assert.equal(cost('gpt-6-luna', 1, 1), 1);
  assert.equal(cost('gpt-6-luna', 5, 1), 1);
  assert.equal(cost('gpt-6-luna', 6, 1), 2);
  assert.equal(cost('gpt-6.2-sol', 32000, 2400), 88000);
  assert.equal(cost('gpt-6.3-astra', 1000, 10), 8400);
  for (const name of ['unpriced', 'constructor', '__proto__']) {
    assert.throws(() => cost(name, 1, 1), CopperError);
  }
});
