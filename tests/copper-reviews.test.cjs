'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const {fileURLToPath}=require('node:url');
const {Client}=require('@modelcontextprotocol/client');
const {StdioClientTransport}=require('@modelcontextprotocol/client/stdio');
const {game,fixture,hash}=require('./check-fixture.cjs');
const build=require('../plugins/copper/build.cjs');
const {checkLedger,record,projectID}=require('../dist/api/check-ledger');
const {queue,reviewContext}=require('../dist/api/copper-reviews');
const {usageEvidence}=require('../dist/api/copper-assessment');
const {scan}=require('../dist/api/scan');

async function setup(t){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'copper-decisions-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const profile=join(base,'profile'),root=join(base,'game');
  const a=game(root,profile,'Keep the original. The cutout loses its latch');
  fs.writeFileSync(join(root,'main.gd'),'extends Node\nvar model=preload("res://assets/door.glb")\n');
  fs.writeFileSync(join(root,'assets','wall.glb'),fixture(101000));
  const store=await checkLedger(profile,root);
  const {dest}=await build([join(base,'shared'),'--workspace','--checks',profile,'--reviews']);
  async function connect(host,approve){
    const params=JSON.parse(fs.readFileSync(join(dest,host,'plugins/copper/.mcp.json'))).mcpServers.copper;
    assert(!JSON.stringify(params).includes(root));
    const client=new Client({name:'check-test',version:'1.0.0'},approve?{capabilities:{elicitation:{form:{}}}}:{});
    if(approve)client.setRequestHandler('elicitation/create',request=>approve(request.params));
    await client.connect(new StdioClientTransport({...params,cwd:root,env:{CLAUDE_PROJECT_DIR:root}}));
    t.after(()=>client.close());
    const tools=(await client.listTools()).tools;
    assert.equal(tools.length,10);
    assert.deepEqual(tools.filter(x=>!x.annotations.readOnlyHint).map(t=>t.name).sort(),['copper_compare_optimization','copper_decide_check']);
    return async(name,args={},fail=false)=>{
      const r=await client.callTool({name:'copper_'+name,arguments:args});
      assert.equal(!!r.isError,fail,JSON.stringify(r).slice(0,400));
      if(fail)return r.content[0].text;
      assert.deepEqual(r.structuredContent,JSON.parse(r.content[0].text));
      return r.structuredContent;
    };
  }
  return {base,profile,root,a,store,connect};
}
async function review(call){
  const response=await call('review_assets',{query:'door',check:'dense'});
  return response.models[0].propDragonChecks;
}
const action=(d)=>({path:'assets/door.glb',check:'dense',decisionToken:d.decisionToken,
  disposition:'rejected',reason:'The smaller copy loses the latch.'});

test('only a host-confirmed decision updates both sessions, with a real next item and reopening on change',async t=>{
  const {root,store,connect,a}=await setup(t);
  let yes=false,forms=0;
  const ask=await connect('codex',async input=>{
    assert.match(input.message,/assets\/door.glb.*Dense geometry/);
    assert.match(input.message,/loses the latch/);
    forms++;
    return {action:yes?'accept':'decline',...(yes?{content:{confirm:true}}:{})};
  });
  const other=await connect('claude');
  assert.equal((await review(other)).desktop.status,'unavailable');
  await store.commit('',()=>{},true);
  const current=(await review(ask)).desktop;
  assert.equal(current.finding.status,'Open');
  assert.equal(current.next.path,'assets/wall.glb');
  await other('decide_check',action(current),true);
  await ask('decide_check',{...action(current),confirmed:true},true);
  assert.equal((await ask('decide_check',action(current))).status,'unchanged');
  assert.equal((await review(ask)).desktop.finding.reviewed,false);
  yes=true;
  const saved=await ask('decide_check',action(current));
  assert.equal(saved.status,'saved');
  assert.equal(saved.next.path,'assets/wall.glb');
  assert.equal(saved.reviewed,true);
  assert.equal(forms,2);
  const later=(await review(other)).desktop;
  assert.equal(later.finding.status,'Optimization rejected');
  assert.equal(later.history[0].reason,action(current).reason);
  assert.equal((await other('check_queue',{status:'reviewed'})).total,1);
  assert(!(await other('check_queue')).items.some(f=>f.path===a.file));
  await ask('decide_check',action(current),true);
  fs.writeFileSync(join(root,a.file),fixture(120000));
  const changed=await review(other);
  assert.equal(changed.desktop.finding.status,'Reopened');
  assert.equal(changed.desktop.history[0].earlierEvidence,true);
  assert.equal(changed.desktop.finding.reviewed,false);
  assert(!JSON.stringify(changed).includes('private-canary'));
});
test('changed decisions during confirmation, unsupported hosts and replaced candidates cannot authorize an action',async t=>{
  const {store,a,connect}=await setup(t);
  const state=await store.commit('',()=>{},true);
  const ask=await connect('claude',async()=>{
    await store.commit(state.revision,()=>{});
    return {action:'accept',content:{confirm:true}};
  });
  const current=await review(ask);
  await ask('decide_check',action(current.desktop),true);
  const next=await review(ask);
  assert.notEqual(next.desktop.decisionToken,current.desktop.decisionToken);
  const no=await connect('codex');
  assert.equal((await no('decide_check',action((await review(no)).desktop))).status,'confirmation-unavailable');
  fs.appendFileSync(join(a.dir,a.pair.digest+'.glb'),'!');
  await ask('decide_check',action(next.desktop),true);
  assert.deepEqual((await store.read()).choices,{});
});
test('queue orders overrides and keeps measurement and engineering decisions open without replaying private notes',async t=>{
  const {profile,store,root}=await setup(t);
  const assets=(await scan(root)).assets;
  await store.commit('',()=>{},true);
  let q=await queue(profile,root,assets);
  const f=q.rows.find(f=>f.a.path==='assets/door.glb');
  for(const disposition of ['measure','engineering','accepted','reopen','resolved']){
    const old=q.state.revision;
    await store.commit(old,c=>record(c,f,{disposition}));
    await assert.rejects(store.commit(old,()=>{}));
    q=await queue(profile,root,assets);
    const r=reviewContext(q,'rev',f.a,hash('model'));
    assert.equal(r.finding.reviewed,['accepted','resolved'].includes(disposition));
  }
  await store.commit(q.state.revision,c=>{c[f.key].priority='Critical';});
  q=await queue(profile,root,assets);
  assert.equal(q.rows[0].key,f.key);
  assert.equal(q.state.choices[f.key].history.length,5);
  const file=join(profile,'checks-'+projectID(root)+'.json');
  fs.renameSync(file,file+'.original');fs.symlinkSync(file+'.original',file);
  await assert.rejects(store.read());
});
test('the viewer is local, scoped, exact and rejects stale candidates and arbitrary paths',async t=>{
  const {a,connect,profile}=await setup(t);
  const call=await connect('claude');
  const args={path:a.file,source:a.pair.source,candidate:a.pair.digest,focus:'Latch'};
  await call('compare_optimization',{...args,path:'../door.glb'},true);
  await call('compare_optimization',{...args,focus:'Unknown'},true);
  const {viewer}=await call('compare_optimization',args);
  const file=fileURLToPath(viewer);
  assert(file.startsWith(profile+'/'));
  assert.equal(fs.statSync(file).mode&0o077,0);
  const html=fs.readFileSync(file,'utf8');
  assert(html.includes('Content-Security-Policy')&&html.includes('"focus":"Latch"'));
  assert(!html.includes('private-canary'));
  fs.appendFileSync(join(a.dir,a.pair.digest+'.glb'),'!');
  await call('compare_optimization',args,true);
});
test('part evidence counts simple nested loops, excludes comments and leaves runtime count unknown',()=>{
  const e=usageEvidence('assets/door.glb',[{name:'Latch',triangles:7}],new Map([['scene.gd',
    '# S.place("door","Latch")\nfor side in [-1,1]:\n  for index in range(6):\n    S.batch("door",index,"Latch")\nfor v in dynamic:\n  S.place("door",v,"Latch")']]));
  assert.deepEqual(e.calls.map(c=>c.perPass),[12,undefined]);
  assert.equal(e.calls[0].line,4);
});

test('a replacement copy reopens its predecessor’s rejection without applying it to the new candidate',async t=>{
  const {a,root,store,connect}=await setup(t);
  const state=await store.commit('',()=>{},true);
  const {findings}=require('../dist/api/finding-queue');
  const f=findings((await scan(root)).assets,{}).find(f=>f.rule==='dense'&&f.a.path===a.file);
  await store.commit(state.revision,c=>record(c,f,{disposition:'rejected',source:a.pair.source,candidate:a.pair.digest}));
  const call=await connect('claude');
  assert.equal((await review(call)).desktop.finding.reviewed,true);
  const copy=fixture(5000);
  const next={...a.pair,triangles:5001,digest:hash(copy),optimized:copy.length,supersedes:a.pair.digest,caution:'Candidate two requires its own review.'};
  fs.writeFileSync(join(a.dir,next.digest+'.glb'),copy);
  fs.writeFileSync(a.index,JSON.stringify({game:'Workshop',items:[a.pair,next]}));
  const check=await review(call);
  assert.equal(check.desktop.finding.reviewed,false);
  assert.equal(check.desktop.finding.status,'Reopened');
  assert.equal(check.desktop.history[0].differentCandidate,true);
  assert.equal(check.comparison.candidate.review,next.caution);
});

test('a small unreferenced model keeps its Desktop review context without optimization signals',async t=>{
  const {root,store,connect}=await setup(t);
  fs.writeFileSync(join(root,'assets','lantern.glb'),fixture(25));
  await store.commit('',()=>{},true);
  const call=await connect('codex');
  const result=await call('review_assets',{query:'assets/lantern.glb',check:'link'});
  const checks=result.models[0].propDragonChecks;
  assert.deepEqual(checks.checks,[]);
  assert.equal(checks.desktop.finding.rule,'link');
  assert.ok(checks.desktop.decisionToken);
  await call('review_assets',{query:'assets/lantern.glb',check:'dense'},true);
});

test('triangle evidence is stable on a non-English host',()=>{
  const {execFileSync}=require('node:child_process');
  const source="process.stdout.write(require('./dist/api/asset-checks').optimizationSignals({kind:'model',bytes:0,facts:{triangles:110000,instances:1250}})[0].evidence)";
  const text=execFileSync(process.execPath,['-e',source],{encoding:'utf8',env:{...process.env,LC_ALL:'de_DE.UTF-8',LANG:'de_DE.UTF-8'}});
  assert.equal(text,'110,000 triangles across 1,250 mesh nodes');
});
