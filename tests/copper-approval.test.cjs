const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const media = require('../dist/api/media.js');
const paths=require('../dist/api/paths');
const { Copper } = require('../dist/api/copper.js');

const scope = {project:'aaaaaaaaaaaaaaaa', asset:'robot', id:'11223344-0000-4000-8000-000000000001'};
const approve = {index:1, decision:'approved'};
const reject = {index:1, decision:'rejected'};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const denied = (action, status) => assert.rejects(action, error => error.getStatus?.() === status);

// Execute the compiled controller methods without constructing a pool or a provider.
// Reads return independent snapshots so simultaneous requests have to compare and swap.
function fixture(t) {
  const asset = {id:scope.asset, kind:'model', path:'models/robot.glb', uses:['hangar','workshop'], version:'v1'};
  const catalog = {
    failures:new Set(),
    get(project) {
      // Both projects have identically named models. Only one owns this review.
      return [scope.project, 'bbbbbbbbbbbbbbbb'].includes(project)
        ? {assets:[asset,{...asset,id:'other'}]} : undefined;
    },
  };
  const data = {source:Buffer.from('source'), draft:Buffer.from('candidate'), blend:Buffer.from('native')};
  const attempt = {
    index:1, accepted:true, safe:true, digest:digest(data.draft),nativeDigest:digest(data.blend), reason:'Checks passed',
    idea:{title:'Smaller',edits:[{kind:'scale',factor:.85}]},
    review:{decision:'ready',critique:'Fits',revision:{title:'',edits:[]}},
  };
  const job = {...scope, version:asset.version, uses:[...asset.uses], digest:digest(data.source),
    phase:'done', attempts:[attempt], hasOriginal:true};
  const updates = [], served = [], attachments = [];
  const db = {
    async query(sql, params) {
      if (/^SELECT job FROM copper_runs/.test(sql)) {
        assert.match(sql, /WHERE project=\$1 AND asset=\$2 AND id=\$3/);
        const [project, model, id] = params;
        const matches = project===job.project && model===job.asset && id===job.id;
        return {rows:matches ? [{job:structuredClone(job)}] : []};
      }
      assert.match(sql, /^UPDATE copper_runs SET job=\$1::jsonb WHERE id=\$2 AND job=\$3::jsonb/);
      const [next, id, expected] = params;
      if (id!==job.id || expected!==JSON.stringify(job)) return {rowCount:0};
      updates.push(JSON.parse(next));
      Object.assign(job, JSON.parse(next));
      return {rowCount:1};
    },
  };
  const controller = Object.assign(Object.create(Copper.prototype), {db,catalog});
  t.mock.method(paths,'gameRoot',id=>'/projects/'+id);
  const folder = paths.jobs+'/' + scope.id + '/take-1';
  const draftBytes = path => {
    if (path===folder+'/output.glb') return data.output;
    if (path===folder+'/model.glb') return data.draft;
    if (path===folder+'/model.blend') return data.blend;
    assert.fail('unexpected draft read ' + path);
  };
  t.mock.method(fs, 'readFile', async path => draftBytes(path));
  t.mock.method(media, 'assetFile', async (root, name) => {
    const bytes = root==='/projects/'+scope.project && name===asset.path ? data.source : draftBytes(root+'/'+name);
    return {size:bytes.length, fd:{readFile:async () => bytes, close:async () => {}}};
  });
  t.mock.method(media, 'serveMedia', async (root,name) => { served.push(root+'/'+name); });
  const response = {attachment:name => { attachments.push(name); }};
  const file = (name, subdir='take-1', route=scope) =>
    controller.file({...route, folder:subdir, file:name}, {headers:{}}, response);
  return {controller, catalog, data, asset, job, attempt, file, folder, updates, served, attachments};
}

test('approval and downloads require the same project, model and review id', async t => {
  const f = fixture(t);
  f.attempt.decision='approved';
  for (const change of [{project:'bbbbbbbbbbbbbbbb'}, {asset:'other'}, {id:'another-review'}]) {
    const route = {...scope, ...change};
    await denied(f.controller.decide(route, approve), 404);
    await denied(f.file('model.glb', 'take-1', route), 404);
  }
  f.catalog.failures.add(scope.project);
  await denied(f.controller.decide(scope, approve), 404);
  await denied(f.file('model.glb'), 404);
  assert.deepEqual([f.updates,f.served,f.attachments], [[],[],[]]);
});

test('malformed decisions and missing takes cannot update a review', async t => {
  const f = fixture(t);
  for (const body of [null, {}, {...approve,index:0}, {...approve,index:4}, {...approve,index:'1'},
    {...approve,decision:'ready'}, {...approve,safe:true}]) {
    await denied(f.controller.decide(scope, body), 400);
  }
  await denied(f.controller.decide(scope, {...approve,index:2}), 409);
  assert.deepEqual(f.updates, []);
});

test('unfinished, cancelled and failed reviews cannot approve or download a candidate', async t => {
  const f = fixture(t);
  for (const phase of ['working','cancelled','failed']) {
    f.job.phase=phase;
    await denied(f.controller.decide(scope, approve), 409);
    f.attempt.decision='approved';
    await denied(f.file('model.glb'), 404);
    delete f.attempt.decision;
  }
  assert.deepEqual([f.updates,f.served,f.attachments], [[],[],[]]);
});

test('a candidate rejected by the review loop remains unavailable even with a ready verdict', async t => {
  const f = fixture(t);
  Object.assign(f.attempt, {accepted:false,safe:false,reason:'Clipped'});
  await denied(f.controller.decide(scope, approve), 409);
  await denied(f.file('front.png'), 404);
  await denied(f.file('model.glb'), 404);
  assert.deepEqual([f.updates,f.served,f.attachments], [[],[],[]]);
});

test('approval binds the catalog version, actual source bytes, affected uses and draft bytes', async t => {
  const f = fixture(t);
  f.asset.version='v2';
  await denied(f.controller.decide(scope, approve), 409);
  f.asset.version='v1';
  f.data.source=Buffer.from('SOURCE');
  await denied(f.controller.decide(scope, approve), 409);
  f.data.source=Buffer.from('source');
  f.asset.uses[1]='new-room';
  await denied(f.controller.decide(scope, approve), 409);
  f.asset.uses[1]='workshop';
  f.data.draft=Buffer.from('CANDIDATE');
  await denied(f.controller.decide(scope, approve), 409);
  assert.deepEqual(f.updates, []);
  assert.equal(f.attempt.decision, undefined);
});

test('previews are separate from downloads and approval is limited to a single candidate', async t => {
  const f = fixture(t);
  f.job.attempts.push({...f.attempt,index:2});
  const before = structuredClone(f.job);
  await f.file('front.png');
  await f.file('side.png', 'original');
  for (const name of ['model.glb','model.blend']) await denied(f.file(name), 404);
  assert.deepEqual(f.served, [f.folder+'/front.png',paths.jobs+'/'+scope.id+'/original/side.png']);
  assert.deepEqual(f.attachments, []);
  assert.deepEqual(await f.controller.decide(scope, approve), {decision:'approved'});
  before.attempts[0].decision='approved';
  assert.deepEqual(f.updates, [before]);
  for (const name of ['model.glb','model.blend']) {
    await f.file(name);
    await denied(f.file(name,'take-2'), 404);
    await denied(f.file(name,'original'), 404);
  }
  await denied(f.file('metrics.json'), 404);
  await denied(f.controller.decide(scope, reject), 409);
  assert.deepEqual(f.updates, [before]);
  assert.deepEqual(f.served.slice(2), [f.folder+'/model.glb', f.folder+'/model.blend']);
  assert.deepEqual(f.attachments, ['Copper-11223344-1.glb','Copper-11223344-1.blend']);
});

test('an older GLB-only review cannot approve a newly supplied Blender file',async t=>{
  const f=fixture(t);
  delete f.attempt.nativeDigest;
  await f.controller.decide(scope,approve);
  await f.file('model.glb');
  await denied(f.file('model.blend'),404);
  assert.deepEqual(f.served,[f.folder+'/model.glb']);
});

test('inconsistent verdict, native file substitution and unsafe records fail closed',async t=>{
  const f=fixture(t);
  f.attempt.safe=false;
  await denied(f.controller.decide(scope,approve),409);
  f.attempt.safe=true;
  f.attempt.review.decision='revise';
  await denied(f.controller.decide(scope,approve),409);
  f.attempt.review.decision='ready';
  f.data.blend=Buffer.from('substitution');
  await denied(f.controller.decide(scope,approve),409);
  assert.equal(f.updates.length,0);
});

test('rejection is final and does not grant either download', async t => {
  const f = fixture(t);
  assert.deepEqual(await f.controller.decide(scope, reject), {decision:'rejected'});
  await denied(f.controller.decide(scope, approve), 409);
  await denied(f.controller.decide(scope, reject), 409);
  for (const name of ['model.glb','model.blend']) await denied(f.file(name), 404);
  assert.equal(f.updates.length, 1);
  assert.deepEqual([f.served,f.attachments], [[],[]]);
});

test('two concurrent decisions cannot overwrite each other', async t => {
  const f = fixture(t);
  const results = await Promise.allSettled([f.controller.decide(scope, approve),f.controller.decide(scope, reject)]);
  assert.equal(f.updates.length, 1);
  assert.equal(results.filter(r => r.status==='fulfilled').length, 1);
  assert.equal(results.find(r => r.status==='rejected').reason.getStatus(), 409);
  assert.equal(results.find(r => r.status==='fulfilled').value.decision, f.job.attempts[0].decision);
});

test('Blender approval and download use the verified export, never the original input',async t=>{
  const f=fixture(t);
  f.data.output=Buffer.from('bound mesh');
  Object.assign(f.attempt,{mode:'blender',digest:digest(f.data.output)});
  f.data.output=Buffer.from('replacement');
  await denied(f.controller.decide(scope,approve),409);
  f.data.output=Buffer.from('bound mesh');
  await f.controller.decide(scope,approve);
  await f.file('model.glb');
  assert.deepEqual(f.served,[f.folder+'/output.glb']);
  await denied(f.file('output.glb'),404);
  await denied(f.file('recipe.json'),404);
});

test('held optimization renders can be inspected without unlocking draft downloads',async t=>{
  const f=fixture(t);
  await denied(f.file('front-diff.png'),404);
  f.job.optimization=true;
  Object.assign(f.attempt,{accepted:false,diff:{},safe:false});
  await f.file('front.png');
  await f.file('side-diff.png');
  await denied(f.file('front-diff.png','original'),404);
  await denied(f.file('metrics.json'),404);
  await denied(f.controller.decide(scope,approve),409);
  f.attempt.decision='approved';
  await denied(f.file('model.glb'),404);
  await denied(f.file('model.blend'),404);
});

function staged(t){
  const f=fixture(t), {job,attempt,asset}=f;
  job.optimization=true;
  job.baseline={triangles:100};
  job.attempts=[1,2,3].map(index=>({...attempt,index,profile:{triangles:100-index*20}}));
  job.lod={status:'done',at:'measurement',result:{}};
  job.installation={status:'pending',digest:'a'.repeat(64),expires:Date.now()+60000,
    plan:{source:asset.path,original:job.digest,take:1,candidate:attempt.digest,benchmark:job.lod.at}};
  return {...f,choice:{decision:'approved',digest:job.installation.digest}};
}

test('install is explicit, limited to a measured package and never grants export', async t=>{
  const {controller,job,choice}=staged(t);
  await denied(controller.install(scope,{...choice,files:['other']}),400);
  await denied(controller.install(scope,{...choice,digest:'b'.repeat(64)}),409);
  await denied(controller.install({...scope,project:'bbbbbbbbbbbbbbbb'},choice),404);
  await denied(controller.decide(scope,reject),409);
  assert.equal(job.installation.status,'pending');
  const pair=await Promise.allSettled([controller.install(scope,choice),controller.install(scope,choice)]);
  assert.equal(pair.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(job.installation.status,'approved');
  assert.equal(job.attempts[0].decision,undefined);
  await denied(controller.install(scope,choice),409);
});
test('install fails closed on stale measurement, inputs, use, expiration or rejection',async t=>{
  const {controller,job,asset,data,choice}=staged(t);
  for (const [obj,key,bad] of [[job.lod,'at','later'],[job.installation,'expires',0],[asset,'uses',[]],
    [data,'draft',Buffer.from('other')],[data,'source',Buffer.from('changed')],[job.attempts[0],'decision','rejected']]){
    const old=obj[key];obj[key]=bad;
    await denied(controller.install(scope,choice),409);
    obj[key]=old;
  }
  await controller.install(scope,{...choice,decision:'declined'});
  await denied(controller.install(scope,choice),409);
});

test('remount requires the identical model path, use list and source hash before rebinding',async t=>{
  const {controller,job,asset,data,choice}=staged(t);
  asset.version='volume-remount';
  const original=data.source;
  data.source=Buffer.from('different');
  await denied(controller.install(scope,choice),409);
  assert.equal(job.version,'v1');
  data.source=original;
  await controller.install(scope,choice);
  assert.equal(job.version,asset.version);
  assert.equal(job.installation.status,'approved');
});
