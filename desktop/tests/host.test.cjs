const test = require('node:test');
const assert = require('node:assert/strict');
const {host,environment,completed,parseReport} = require('../host.cjs');

test('tool subprocesses only receive the explicit native environment',()=>{
  assert.deepEqual(Object.keys(environment('/home/example','/tmp')).sort(),['HOME','LANG','PATH','TMPDIR']);
});

test('Refuse unknown launch commands and comparison scripts',async()=>{
  const local=host('/tmp','/tmp','/tmp','/tmp');
  assert.equal(local.gam,undefined);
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
  const row={backend:'Native CPU',median:2,samples:[2,1,3]};
  const report={tool:'Godot',unit:'ms',runs:3,results:[row,{...row,backend:'Native GPU'}]};
  const read=value=>parseReport(JSON.stringify(value),'Godot');
  assert.deepEqual(read(report),report);
  assert.equal(read({...report,results:[row]}).results.length,1);
  for(const bad of [{tool:'Blender'},{runs:2},{unit:'s'},{results:[]},{results:[row,{...row,median:0}]},
      {results:[row,{...row,samples:[1,0,2]}]}]) assert.throws(()=>read({...report,...bad}));
});

test('desktop actions are bound to exact pages, service state and allowed arguments',()=>{
  const {permits}=require('../host.cjs');
  const boot='file:///app/index.html',studio='http://127.0.0.1:19150/';
  const allow=(page,action,arg,online=true)=>permits(page,boot,studio,online,action,arg);
  assert.ok(allow(boot,'start',undefined,false));
  assert.ok(!allow(boot,'render'));
  assert.ok(!allow(studio,'start'));
  for(const action of ['status','render','export','stop','add']){
    assert.ok(allow(studio,action));
    assert.ok(!allow(studio,action,'/private/file'));
    assert.ok(!allow(studio+'api/',action));
    assert.ok(!allow('https://example.org/',action));
  }
  assert.ok(allow(studio,'compare','Blender') && allow(studio,'compare','Godot'));
  assert.ok(!allow(studio,'compare','../other'));
  assert.ok(!allow(studio,'compare','Blender',false));
  assert.ok(!allow(studio,'add',undefined,false));
  assert.ok(!allow(studio,'recover'));
  assert.ok(allow(studio,'recover',undefined,false));
});
