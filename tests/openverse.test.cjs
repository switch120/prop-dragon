const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HttpException } = require('@nestjs/common');
const { searchOpenverse } = require('../dist/api/openverse');

const audio = 'https://api.openverse.org/v1/audio/';
const login = 'https://api.openverse.org/v1/auth_tokens/token/';
const source = {
  id: '12345678-1234-1234-1234-123456789abc',
  provider: 'freesound', source: 'freesound', license: 'cc0', license_version: '1.0',
  mature: false, title: '  Short chime  ', creator: 'Maker One', duration: 1250,
  foreign_landing_url: 'https://freesound.org/people/Maker%20One/sounds/12345/',
  url: 'https://cdn.freesound.org/previews/12/12345_127-hq.mp3',
};
const json = (data, headers = {}) => Response.json(data, { headers });
const issued = (token, seconds = 3600) => json({ access_token: token, token_type: 'Bearer', expires_in: seconds });

function setup(t, replies, id) {
  const names = ['OPENVERSE_CLIENT_ID', 'OPENVERSE_CLIENT_SECRET', 'GAM_FREESOUND_PREVIEWS'];
  for (const name of names) {
    const previous = process.env[name];
    delete process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  if (id) {
    process.env.OPENVERSE_CLIENT_ID = id;
    process.env.OPENVERSE_CLIENT_SECRET = 'fixture-secret';
  }
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: new URL(url), ...options });
    const response = replies.shift();
    if (!response || response instanceof Error) throw response ?? new Error('Unexpected request');
    return response;
  });
  t.after(() => {
    assert.equal(replies.length, 0);
    for (const call of calls) {
      assert.ok([audio, login].includes(call.url.origin + call.url.pathname));
      assert.ok(!call.url.href.includes('fixture-secret'));
      assert.equal(call.redirect, 'error');
      assert.ok(call.signal instanceof AbortSignal);
    }
  });
  return calls;
}

function safeError(status) {
  return err => {
    assert.ok(err instanceof HttpException);
    assert.equal(err.getStatus(), status);
    assert.doesNotMatch(JSON.stringify(err.getResponse()), /fixture-secret|fixture-token|upstream-body/);
    return true;
  };
}

test('anonymous CC0 metadata uses one fixed request and never exposes a preview by default', async t => {
  const calls = setup(t, [json({results: [source, {...source, title:'duplicate'}], page_count: 3},
    {'X-RateLimit-Available-anon_search':'7'})]);
  const result = await searchOpenverse(' rain   & wind?source=other ', 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.deepEqual(Object.fromEntries(calls[0].url.searchParams), {
    q: 'rain & wind?source=other', page: '2', page_size: '20',
    source: 'freesound', license: 'cc0', mature: 'false',
  });
  assert.match(result.results[0].indexed, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(result, {
    authenticated: false, remaining: 7, more: true, results: [{
      id:12345, creator:source.creator, title:'Short chime', seconds:1.25, license:'CC0',
      url:source.foreign_landing_url, openverseId:source.id, indexed:result.results[0].indexed,
    }],
  });
});

test('empty sensitivity arrays and canonical source paths without trailing slashes are clean', async t => {
  setup(t,[json({results:[{...source,unstable__sensitivity:[],foreign_landing_url:source.foreign_landing_url.slice(0,-1)}]})]);
  assert.equal((await searchOpenverse('wood footsteps',1)).results[0].url,source.foreign_landing_url);
});

test('only explicit approval enables a complete, validated preview URL', async t => {
  setup(t, [json({results:[source]}), json({results:[source]})]);
  process.env.GAM_FREESOUND_PREVIEWS = 'true';
  assert.ok(!('preview' in (await searchOpenverse('chime', 1)).results[0]));
  process.env.GAM_FREESOUND_PREVIEWS = 'approved';
  assert.equal((await searchOpenverse('chime', 1)).results[0].preview, source.url);
});

test('exclude unsafe or unmatched source, preview, rights, duration and text metadata', async t => {
  const invalid = [
    {source:'other'}, {provider:'other'}, {license:'by'}, {license_version:'0.9'}, {mature:true},
    {mature:null}, {sensitive:true}, {unstable__sensitivity:['flag']}, {creator:'../maker'},
    {creator:'Impostor'}, {id:'12345'}, {title:'hidden\u202e'}, {duration:0}, {duration:86400001},
    {url:source.url + '?redirect=remote'}, {url:source.url.replace('/12/', '/11/')},
    {url:source.url.replace('12345_', '12346_')}, {url:source.url.replace('.org/', '.org.invalid/')},
    {foreign_landing_url:source.foreign_landing_url.replace('%20','%z')},
    {foreign_landing_url:source.foreign_landing_url.replace('.org/', '.org.invalid/')},
  ];
  setup(t, [json({results:[...invalid.map(fields => ({...source, ...fields})), source], page_count:23})]);
  process.env.GAM_FREESOUND_PREVIEWS = 'approved';
  const result = await searchOpenverse('chime',12);
  assert.deepEqual(result.results, []); // A 21st result must be ignored.
  assert.equal(result.more, false);
  assert.equal(result.remaining, null);
});

test('invalid terms, pages or incomplete credentials cannot trigger network calls', async t => {
  const calls = setup(t, []);
  for (const args of [['  ',1],['x'.repeat(101),1],['a\nb',1],[42,1],['bird',0],['bird',13],['bird',1.5]]) {
    await assert.rejects(searchOpenverse(...args), safeError(400));
  }
  process.env.OPENVERSE_CLIENT_ID = 'partial';
  await assert.rejects(searchOpenverse('bird',1), safeError(503));
  assert.equal(calls.length, 0);
});

test('bearer searches refresh once after 401 and reuse the new token', async t => {
  const calls = setup(t, [
    issued('old'), new Response(null, {status:401}), issued('fresh'),
    json({results:[]}, {'X-RateLimit-Available-oauth2_client_credentials_sustained':'0'}),
    json({results:[]}),
  ], 'refresh');
  const result = await searchOpenverse('rain', 1);
  assert.equal(result.authenticated, true);
  assert.equal(result.remaining, 0);
  await searchOpenverse('rain', 2);
  assert.equal(calls.length, 5);
  for (const i of [0,2]) {
    assert.equal(calls[i].url.href, login);
    assert.equal(calls[i].method, 'POST');
    assert.equal(calls[i].body.get('grant_type'), 'client_credentials');
    assert.equal(calls[i].body.get('client_secret'), 'fixture-secret');
  }
  assert.deepEqual(calls.map(c => c.headers.Authorization), [undefined, 'Bearer old', undefined, 'Bearer fresh', 'Bearer fresh']);
});

test('failed authorization never retries anonymously or leaks upstream messages', async t => {
  const denied = () => new Response('fixture-secret', {status:401});
  const calls = setup(t, [issued('first'), denied(), issued('second'), denied()], 'denied');
  await assert.rejects(searchOpenverse('rain',1), safeError(502));
  assert.equal(calls.length, 4);
  assert.equal(calls[3].headers.Authorization, 'Bearer second');
});

test('short-lived tokens expire early, invalid responses clear the cache', async t => {
  const calls = setup(t, [issued('short',10), json({results:[]}), issued('bad token'), issued('ok'), json({results:[]})], 'short');
  await searchOpenverse('sound', 1);
  await assert.rejects(searchOpenverse('sound', 2), safeError(502));
  await searchOpenverse('sound', 2);
  assert.equal(calls.length, 5);
});

test('concurrent tabs reuse the pending token exchange', async t => {
  const calls = setup(t, [issued('shared'), json({results:[]}), json({results:[]})], 'tabs');
  await Promise.all([searchOpenverse('one', 1), searchOpenverse('two', 1)]);
  assert.equal(calls.filter(c => c.url.href === login).length, 1);
  assert.equal(calls.length, 3);
});

test('handle upstream throttling, redirects, malformed data and connection errors safely', async t => {
  const replies = [
    new Response('upstream-body', {status:429}), new Response('upstream-body', {status:302}),
    new Response('upstream-body'), json({results:'upstream-body'}), json({results:[],text:'x'.repeat(1024*1024)}),
    new Error('fixture-secret'), new Response(null, {status:401}),
  ];
  const calls = setup(t, replies);
  for (const status of [429,502,502,502,502,502,502]) {
    await assert.rejects(searchOpenverse('safe', 1), safeError(status));
  }
  assert.equal(calls.length, 7);
});
