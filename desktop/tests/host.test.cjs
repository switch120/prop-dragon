const test = require('node:test');
const assert = require('node:assert/strict');
const {host,origin,environment,completed,parseReport} = require('../host.cjs');

test('Desktop only connects to two explicit loopback targets',()=>{
  assert.equal(origin('desktop'),'http://127.0.0.1:19149');
  assert.equal(origin('existing'),'http://127.0.0.1:9147');
  for (const value of ['http://localhost','existing/','__proto__','toString']) assert.throws(()=>origin(value));
});

test('Isolate the self-hosted services, image tags and installer secrets',()=>{
  const env = environment('/tmp/example','/home/example','/tmp');
  assert.equal(env.GAM_DESKTOP_STATE,'/tmp/example');
  assert.equal(env.GAM_IMAGE_PREFIX,'local/prop-dragon');
  assert.equal(env.COMPOSE_PROJECT_NAME,'prop-dragon-desktop');
  assert.equal(env.GAM_PORT,'19149');
  assert.equal(env.DOCKER_HOST,'unix:///home/example/.docker/run/docker.sock');
  assert.equal(env.BUILDX_BUILDER,'default');
  for (const key of ['DOCKER_CONTEXT','OPENAI_API_KEY','CODEX_HOME','NODE_OPTIONS','PYTHONPATH','GAM_DB_PASSWORD'])
    assert.equal(Object.hasOwn(env,key),false);
});

test('Refuse unknown launch commands and comparison scripts',async()=>{
  const local=host('/tmp','/tmp','/tmp','/tmp');
  await assert.rejects(local.gam('stage-lod','example'),/Unknown action/);
  await assert.rejects(local.compare('../render'),/Unknown tool/);
});

test('Only announce reviews seen in progress, not historical items or replies',()=>{
  const prior=new Set(['a']);
  const entry={id:'a',working:false,review:true};
  assert.equal(completed(undefined,[entry]),false);
  assert.equal(completed(prior,[{...entry,working:true}]),false);
  assert.equal(completed(prior,[{...entry,review:false}]),false);
  assert.equal(completed(prior,[{...entry,id:'b'}]),false);
  assert.equal(completed(prior,[entry]),true);
});

test('Reject incomplete, mismatched or nonpositive timing data',()=>{
  const row={backend:'Docker CPU',median:2,samples:[2,1,3]};
  const report={tool:'Godot',unit:'ms',runs:3,results:[row,{...row,backend:'Native GPU'}]};
  const read=value=>parseReport(JSON.stringify(value),'Godot');
  assert.deepEqual(read(report),report);
  for(const bad of [{tool:'Blender'},{runs:2},{unit:'s'},{results:[row]},{results:[row,{...row,median:0}]},
      {results:[row,{...row,samples:[1,0,2]}]}]) assert.throws(()=>read({...report,...bad}));
});
