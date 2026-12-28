const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mentions,notice,threadTurn}=require('../dist/api/threads');
const entry=job=>({id:'a',asset:'b',project:'p',created:new Date(0),job});
test('match model words and handle duplicate model names',()=>{
  const models=['Breaker','Ice-breaker','Breaker','Saw'].map(name=>({name}));
  assert.deepEqual(mentions('optimize BREAKER?',models),[models[0],models[2]]);
  assert.deepEqual(mentions('check Ice breaker',models)[0],models[1]);
  assert.deepEqual(mentions('breakers and saws',models),[]);
});
test('review transitions create distinct alerts, without revealing prompts',()=>{
  const job={phase:'working',prompt:'private',attempts:[{accepted:true,safe:true,review:{decision:'ready'}},{accepted:false}]};
  const running=notice(entry(job));
  job.phase='done';
  const ready=notice(entry(job));
  assert.ok(ready.approval&&running.working&&!ready.working);
  assert.notEqual(running.key,ready.key);
  assert.ok(!JSON.stringify(ready).includes('private'));
  job.attempts[0].decision='approved';
  assert.equal(notice(entry(job)).approval,false);
  job.lod={at:'later',status:'running'};
  assert.ok(notice(entry(job)).working);
  job.lod.status='done';
  assert.match(notice(entry(job)).message,/Benchmark ready/);
  assert.equal(notice(entry({type:'labels'})),null);
});
test('jobs keep their review destination and replies retain scoped model links',()=>{
  const task=threadTurn(entry({fromThread:true,prompt:'reduce',step:'Ready'}));
  assert.equal(task.target,'b');assert.ok(task.review);assert.equal(task.reply,'Ready');
  const answer=threadTurn(entry({type:'thread',question:'who?',data:{links:['b'],reply:'Breaker'}}));
  assert.deepEqual(answer.links,['b']);assert.equal(answer.reply,'Breaker');
  assert.equal(notice(entry({type:'thread'})).thread,true);
});

const {optimizeTarget}=require('../dist/api/intent');
const models=[{id:'a',name:'Breaker'},{id:'b',name:'Beacon'}];
test('only single-target directives can auto-dispatch, no implied work from questions or negative requests',()=>{
  for(const prompt of ['Optimize Breaker','Copper, please optimize Breaker.',
    'Could you optimise Breaker?', 'Optimize Breaker, benchmark in Godot and recommend the best LOD setup.',
    'Optimize Breaker and benchmark it','Hey Copper, can you optimize Breaker for me?',
    'Please optimize the Breaker model, benchmark it in Godot, then recommend the best LOD setup.','Optimize Breaker and recommend the best LOD setup']){
    assert.equal(optimizeTarget(prompt,models)?.id,'a',prompt);
  }
  for(const prompt of ['How do I optimize Breaker?', 'Should we optimize Breaker?', 'Do not optimize Breaker.',
    'Optimize Breaker later','Optimize Breaker and Beacon','Optimize Breaker without benchmarking',
    'Optimize Breaker only if it is free', 'Optimize Breaker and publish it', 'Optimize Breaker? No', 'Optimize Breakers',
    'What does “optimize Breaker” mean?', 'Optimize Breaker for my friend', 'Optimize Breaker and overwrite it']){
    assert.equal(optimizeTarget(prompt,models),undefined,prompt);
  }
  assert.equal(optimizeTarget('Optimize Breaker',models,'b'),undefined);
  assert.equal(optimizeTarget('Optimize this model',models,'b')?.id,'b');
  assert.equal(optimizeTarget('Optimize Breaker',[...models,{id:'c',name:'Breaker'}]),undefined);
});
test('thread retains the measured comparison and written recommendation even after leaving the project',()=>{
  const job={phase:'done',fromThread:true,lod:{status:'done',provider:'codex',analysis:'Try auto at mid range.',recommendation:'Measured medians'}};
  assert.match(threadTurn(entry(job)).reply,/Measured medians.*Try auto/s);
  assert.equal(threadTurn(entry(job)).provider,'codex');
  job.lod.status='running';
  assert.equal(threadTurn(entry(job)).phase,'working');
  assert.ok(!notice(entry(job)).approval);
});

test('project controller dispatches the exact asset once and honors Ask only, version and provider availability',async t=>{
  const {LibraryController}=require('../dist/api/library');
  const {providers}=require('../dist/api/providers');
  const controller=new LibraryController({}, {});
  t.after(()=>controller.onApplicationShutdown());
  const model={...models[0],kind:'model',version:'v2',path:'props/breaker.glb',uses:[]};
  controller.project=()=>({assets:[model],name:'Demo'});
  const jobs=[];
  controller.copper={start:async(scope,request)=>{jobs.push({scope,request});return {id:'run'};}};
  controller.thread=async()=>({turns:[]});
  controller.benchmark=async()=>undefined;
  controller.metered=async()=>({reply:'discussion'});
  let online=true;
  for(const provider of Object.values(providers))t.mock.method(provider,'available',async()=>online);
  const send=extra=>controller.talk('project',{question:'Optimize Breaker',...extra});
  assert.equal((await send({})).id,'run');
  assert.deepEqual(jobs[0],{scope:{project:'project',asset:'a'},request:{prompt:'Optimize Breaker',version:'v2',slots:1,fromThread:true,optimization:true}});
  assert.equal((await send({intent:'ask'})).reply,'discussion');
  await assert.rejects(send({version:'v1'}),/changed/);
  await send({release:'Release targets · iPad',context:'Private catalog notes'});
  assert.equal(jobs[1].request.release,'Release targets · iPad');
  assert.equal(jobs[1].request.context,undefined);
  await assert.rejects(send({release:'x'.repeat(211)}));
  online=false;
  await assert.rejects(send({}),/offline/);
  assert.equal(jobs.length,2);
});

test('installation notifications link the review and separate installation from exports',()=>{
  const job={phase:'done',fromThread:true,installation:{status:'pending',digest:'tag',plan:{evidence:'12 draws',files:['private']}}};
  const pending=notice(entry(job));
  assert.ok(pending.approval);
  assert.match(threadTurn(entry(job)).reply,/12 draws/);
  assert.ok(!JSON.stringify(threadTurn(entry(job))).includes('private'));
  job.installation.status='approved';
  assert.ok(notice(entry(job)).working);
  job.installation.status='installed';
  const applied=notice(entry(job));
  assert.ok(!applied.approval && !applied.working);
  assert.notEqual(pending.key,applied.key);
  assert.match(applied.message,/Restart/);
});

for (const kind of ['asset','project']) test(kind+' replies claim a conversation before reading history and always release it',async t=>{
  const {LibraryController}=require('../dist/api/library');
  const controller=new LibraryController({}, {});
  t.after(()=>controller.onApplicationShutdown());
  const model={id:'a',name:'Beacon',kind:'model',version:'v1',path:'beacon.glb',uses:[],aliases:[]};
  controller.project=()=>({assets:[model],name:'Workshop'});
  controller.cached=async()=>new Map();
  controller.benchmark=async()=>undefined;
  let histories=0, dispatches=0;
  const history=async()=>{histories++;return {turns:[],pending:false};};
  controller.history=controller.thread=history;
  controller.metered=async()=>{dispatches++;return {reply:'ok'};};
  const send=(project='p',topic='Discuss')=>kind==='asset'
    ?controller.message({project,asset:'a'},{version:'v1',topic,question:'Help?'})
    :controller.talk(project,{question:'Help?',intent:'ask'});
  const simultaneous=[send(),send(),send('other')];
  if(kind==='asset')simultaneous.push(send('p','Optimize'));
  const [first,second,...others]=await Promise.allSettled(simultaneous);
  assert.equal(first.status,'fulfilled');
  assert.equal(second.status,'rejected');
  assert.equal(second.reason.getStatus(),409);
  assert.match(second.reason.message,/still answering/);
  assert.ok(others.every(r=>r.status==='fulfilled'));
  assert.equal(histories,simultaneous.length-1);
  assert.equal(dispatches,histories);
  controller.metered=async()=>{throw Error('simulated failure');};
  await assert.rejects(send(),/could not/i);
  controller.metered=async()=>({reply:'recovered'});
  assert.equal((await send()).reply,'recovered');
});

test('external lantern import does not prime Copper with Workshop samples or past asset turns',async t=>{
  const {LibraryController}=require('../dist/api/library');
  const controller=new LibraryController({}, {});
  t.after(()=>controller.onApplicationShutdown());
  const beacon={id:'a',name:'Beacon',kind:'model',version:'v1',path:'rig.glb',uses:[]};
  controller.project=()=>({assets:[beacon],name:'Workshop'});
  controller.thread=async()=>({turns:[{question:'What is Beacon?',reply:'A robot'}]});
  controller.benchmark=async()=>undefined;
  controller.metered=async(_project,_asset,_label,_type,work)=>work('test');
  let context;
  controller.artist={ask:async(_schema,data)=>{context=data;return {reply:'Import the GLB.'};}};
  const ask=question=>controller.talk('workshop',{question,intent:'ask'});
  const reply=await ask('How can I bring a lantern GLB into Godot 4 and add a warm light?');
  assert.deepEqual(reply.links,[]);
  assert.match(context.source,/External/);
  assert.doesNotMatch(JSON.stringify(context),/Beacon|rig.glb/);
  await ask('How do I import Beacon.glb?');
  assert.equal(context.selectedAndLargestModels[0].name,'Beacon');
  await ask('Which models should we check for performance first?');
  assert.equal(context.selectedAndLargestModels[0].name,'Beacon');
});
