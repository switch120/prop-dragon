const {test} = require('node:test');
const {EventEmitter} = require('node:events');
const assert = require('node:assert/strict');
const {ProjectQueue} = require('../dist/api/queue.js');
const {MountMonitor,catalogChange} = require('../dist/api/monitor.js');

test('a failed or unavailable watcher still refreshes every inactive project in five polls', async () => {
  const checked=[];
  const ids=Array.from({length:17},(_,i)=>'game-'+i);
  const queue=new ProjectQueue(async id=>{checked.push(id);},new Set(['pinned']),()=>0);
  const monitor=new MountMonitor(queue,ids,()=>{throw Error('Unsupported volume');});
  for(const id of ids)monitor.ready(id,'unused');
  for(let tick=0;tick<5;tick++){
    monitor.poll();
    await queue.idle();
    assert.equal(checked.filter(id=>id==='pinned').length,tick+1);
  }
  assert.deepEqual(checked.filter(id=>id!=='pinned').sort(),ids.sort());
  monitor.stop();
  monitor.poll();
  await queue.idle();
  assert.equal(checked.length,ids.length+5);
});

test('a burst during an in-flight scan causes one more scan behind waiting projects',async()=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const reads=[];
  const queue=new ProjectQueue(async id=>{reads.push(id);await gate;},new Set());
  for(const id of ['a','b','c'])queue.enqueue(id);
  await Promise.resolve();
  for(let i=0;i<100;i++)queue.changed('a');
  assert.deepEqual(reads,['a','b']);
  release();
  await queue.idle();
  assert.deepEqual(reads,['a','b','c','a']);
});

test('watcher bursts coalesce, errors detach, retries reattach and shutdown cancels pending work', t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const events=[],watchers=[];
  const monitor=new MountMonitor({changed:id=>events.push(id)},['game'],(root,trigger)=>{
    const watcher=Object.assign(new EventEmitter(),{trigger,close(){this.closed=true;this.emit('close');}});
    watchers.push(watcher);
    return watcher;
  });
  monitor.ready('game','unused');
  monitor.ready('game','unused');
  assert.equal(watchers.length,1);
  for(let i=0;i<300;i++)watchers[0].trigger();
  assert.deepEqual(events,[]);
  t.mock.timers.tick(800);
  assert.deepEqual(events,['game']);
  watchers[0].trigger();
  watchers[0].emit('error',Error('Unavailable'));
  assert.equal(watchers[0].closed,true);
  monitor.ready('game','unused');
  watchers[1].trigger();
  monitor.stop();
  t.mock.timers.tick(3000);
  assert.equal(watchers[1].closed,true);
  assert.deepEqual(events,['game']);
});

test('notices describe additions, link changes, removals and replacements without leaking paths',()=>{
  const first={id:'a',name:'Radio',path:'private/radio.glb',version:'v1',uses:[]};
  const second={id:'b',name:'Ship',path:'private/ship.glb',version:'v1',uses:[]};
  const added=catalogChange('demo',[],[first]);
  assert.equal(added.asset,'a');
  assert.equal(added.name,'Radio');
  assert.equal(added.message,'1 added');
  assert.equal(added.review,false);
  assert.equal(added.working,false);
  const removed=catalogChange('demo',[first],[]);
  assert.equal(removed.asset,'');
  assert.equal(removed.name,'Radio');
  assert.equal(removed.message,'1 removed');
  const update=catalogChange('demo',[first,second],[{...first,uses:['private/caller.gd']},{...second,id:'replacement'}]);
  assert.equal(update.asset,'a');
  assert.equal(update.message,'1 added · 1 updated · 1 removed');
  assert.doesNotMatch(JSON.stringify(update),/private/);
  const replaced=catalogChange('demo',[first],[{...first,version:'v2'}]);
  assert.equal(replaced.message,'1 updated');
  assert.notEqual(replaced.key,added.key);
});
