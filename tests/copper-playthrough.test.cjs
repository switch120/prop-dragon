'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const {randomUUID}=require('node:crypto');
const {Client}=require('@modelcontextprotocol/client');
const {StdioClientTransport}=require('@modelcontextprotocol/client/stdio');
const {projectID}=require('../dist/api/check-ledger');
const {metrics}=require('../dist/api/game-runs');
const build=require('../plugins/copper/build.cjs');

async function setup(t){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'test-playthrough-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const profile=join(base,'profile'),games=join(base,'games');
  fs.mkdirSync(profile,{mode:0o700});
  const {dest}=await build([join(base,'integrated'),'--workspace','--checks',profile,'--reviews']);
  const roots=['A','B'].map(label=>{
    const root=join(games,label);
    fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(join(root,'project.godot'),'[application]\nconfig/name="Same game"\n');
    return root;
  });
  let start=Date.now()+1000;
  const dir=root=>join(profile,'game-runs',projectID(root));
  function save(series,fields={},root=roots[0]){
    start+=100;
    const id=start+'-'+randomUUID(),samples=series.length;
    const report={project:projectID(root),id,start,outcome:'Exited',playMs:samples*1000+1000,importMs:3000,
      errors:0,warnings:0,issues:[],series,stride:1,samples,below30:series.filter(n=>n<30).length,below60:series.filter(n=>n<60).length,
      ...(samples?{min:Math.min(...series),mean:series.reduce((a,b)=>a+b,0)/samples,
        lowAtMs:(series.indexOf(Math.min(...series))+1)*1000,firstSampleMs:1000}:{}),...fields};
    fs.mkdirSync(dir(root),{recursive:true,mode:0o700});
    const file=join(dir(root),id+'.json');
    fs.writeFileSync(file,JSON.stringify(report),{mode:0o600});
    return {file,id,report};
  }
  async function connect(host='codex',root=roots[0]){
    const folder=join(dest,host,'plugins','copper');
    const skill=fs.readFileSync(join(folder,'skills','copper-playthrough','SKILL.md'),'utf8');
    assert.match(skill,/^---\nname: copper-playthrough\n/);
    assert.match(skill,/copper_review_playthroughs/);
    const command=JSON.parse(fs.readFileSync(join(folder,'.mcp.json'))).mcpServers.copper;
    assert(!JSON.stringify(command).includes(games));
    const client=new Client({name:'playthrough-test',version:'1'});
    await client.connect(new StdioClientTransport({...command,cwd:host==='codex'?root:base,env:{CLAUDE_PROJECT_DIR:root}}));
    t.after(()=>client.close());
    const name='copper_review_playthroughs';
    assert.equal((await client.listTools()).tools.find(x=>x.name===name).annotations.readOnlyHint,true);
    return async(args={},error=false)=>{
      const reply=await client.callTool({name,arguments:args});
      const text=reply.content[0].text;
      assert.equal(!!reply.isError,error,text.slice(0,300));
      if(error)return text;
      assert.deepEqual(reply.structuredContent,JSON.parse(text));
      assert.doesNotMatch(text,/private-canary|test-playthrough-/);
      assert(Buffer.byteLength(text)<48000);
      return reply.structuredContent;
    };
  }
  return {save,connect,roots,dir,profile,base,games};
}
const series=(n,fps=60)=>Array(n).fill(fps);

for(const host of ['codex','claude'])test(host+' reviews only the active game without a model, registered projects or decisions',async t=>{
  const {save,connect,roots,profile,games}=await setup(t);
  const review=await connect(host);
  assert.equal((await review()).status,'no history');
  const other=save(series(40,10),{},roots[1]);
  const old=save(series(40,30));
  const newest=save([9,25,...series(38)],{git:{branch:'private-canary',commit:'private-canary',dirty:true},
    presetName:'private-canary',raw:'private-canary',exit:'private-canary'});
  const data=await review();
  assert.equal(data.project,'Same game');
  assert.equal(data.recent.length,2);
  assert.equal(data.selected.runId,newest.id);
  assert.equal(data.selected.overall,'passable');
  assert.equal(data.selected.atTargetPercent,95);
  assert.equal(data.selected.percentBelow30,5);
  assert.equal(data.selected.distributionFps.median,60);
  assert.deepEqual(data.selected.longestBelow30,{samples:2,firstSample:1,lastSample:2});
  assert.equal(data.comparison.baseline.runId,old.id);
  assert.equal(data.comparison.atTargetPercentagePointDelta,-5);
  assert.equal(data.comparison.meanFpsDelta,27.85);
  const earlier=await review({runId:old.id,targetFps:60});
  assert.equal(earlier.selected.overall,'below target');
  assert.equal(earlier.comparison.baseline,undefined);
  assert.equal((await review({runId:other.id})).status,'run not found');
  await review({runId:'../private-canary'},true);
  await review({profile,project:other.report.project},true);
  await review({targetFps:0},true);
  const parent=await connect(host,games);
  assert.match(await parent({},true),/choose a gameFolder/);
  assert.equal((await parent({gameFolder:'B'})).selected.runId,other.id);
  await parent({gameFolder:'A'},true);
  fs.renameSync(roots[0],roots[0]+'-old');fs.mkdirSync(roots[0]);
  fs.writeFileSync(join(roots[0],'project.godot'),'[application]');
  await review({},true);
});

test('short, stopped, failed and interrupted launches remain visible and cannot pass',async t=>{
  const {save,connect}=await setup(t);
  const review=await connect();
  save(series(100));
  save(series(29));
  save(series(40),{outcome:'Stopped'});
  save(series(40),{quick:true});
  save(series(40),{outcome:'Interrupted'});
  save([],{playMs:0,outcome:'Failed',errors:2,warnings:1,issues:[
    {type:'SCRIPT ERROR',phase:'importing',atMs:1000,location:'res://game/menu.gd:21'},
    {type:'WARNING',phase:'importing',atMs:11,location:'res://../private-canary.gd:123'}]});
  const data=await review();
  assert.deepEqual(data.recent.map(x=>x.overall),['failed launch or run','incomplete checkpoint','preview only','stopped by user','insufficient evidence','passable']);
  assert.equal(data.selected.events[0].location,'res://game/menu.gd:21');
  assert.equal(data.selected.omittedEvents,1);
  assert.equal(data.selected.distributionFps,undefined);
  assert.equal(data.selected.atTargetPercent,undefined);
  assert.equal(data.comparison.baseline,undefined);
  save(series(80),{errors:1,issues:[{type:'ERROR',phase:'running',atMs:555}]});
  assert.equal((await review()).selected.overall,'investigate errors');
  save(series(80),{warnings:1});
  assert.equal((await review()).selected.overall,'review warnings');
});

test('exclude mismatched capture, play mode, preset, engine and error runs from the baseline',async t=>{
  const {save,connect}=await setup(t);
  const review=await connect();
  const common={engine:'4.7.2',renderer:'Metal Forward+',preset:'unlocked'};
  const first=save(series(40,55),common);
  for(const fields of [{gpu:[]},{quick:true},{preset:'standard'},{renderer:'Metal Mobile'},{engine:'4.6'},
    {errors:1},{outcome:'Failed'},{outcome:'Interrupted'}])save(series(50),{...common,...fields});
  save(series(30,29),common);
  const data=await review({targetFps:60});
  assert.equal(data.comparison.baseline.runId,first.id);
  assert.equal(data.comparison.meanFpsDelta,-26);
  assert.equal(data.selected.below30,30);
  assert.equal(data.selected.overall,'below target');
});

test('thinned charts keep exact totals, suppress inferred streaks and retain new timed stretches',async t=>{
  const {save,connect}=await setup(t);
  const review=await connect();
  const fields={samples:602,playMs:604000,stride:2,below30:301,below60:301,min:15,mean:37.5};
  save(series(301),fields);
  const {selected}=await review();
  assert.equal(selected.distributionFps.basis,'thinned chart only');
  assert.equal(selected.percentBelow30,50);
  assert.equal(selected.longestBelow30,undefined);
  const slow30={samples:2,fromMs:1000,toMs:2000};
  const gpu=[{pass:'Total',count:500,meanMs:30,maxMs:50,peakAtMs:3000},
    {pass:'Glow',count:15,meanMs:1,maxMs:3,peakAtMs:4000},{pass:'Render Shadows',count:30,meanMs:6,maxMs:8,peakAtMs:2000}];
  const next=save([15,...series(300)],{...fields,slow30,gpu,recent:Array(15).fill([60,15]).flat()});
  const result=await review();
  assert.deepEqual(result.selected.longestBelow30,slow30);
  assert.equal(result.selected.gpu.topPasses[0].pass,'Render Shadows');
  assert.equal(result.selected.gpu.totalSnapshots.meanMs,30);
  assert.deepEqual(result.selected.sampleWindows,{last30:{meanFps:37.5,below30:15,below60:15}});
  assert.match(result.nextChecks.join(' '),/reduce shadow distance/);
  assert.equal(result.comparison.baseline,undefined);
  assert.deepEqual(metrics(next.report),{outcome:'Exited',importMs:3000,playMs:604000,samples:602,averageFps:37.5,
    lowestFps:15,lowestAtMs:1000,samplesBelow30:301,samplesBelow60:301,warnings:0,errors:0});
});

test('only the most recent window of private, regular, bounded and consistent reports is available',async t=>{
  const {save,connect,roots,dir,base}=await setup(t);
  const review=await connect();
  const valid=save(series(45));
  save(series(45),{project:projectID(roots[1])});
  save(series(45),{below30:10});
  save(series(45),{stride:0});
  save(series(45),{id:valid.id.replace(/^./,'2')});
  save(series(45),{gpu:[{pass:'private-canary',count:1,meanMs:1,maxMs:1,peakAtMs:1}]});
  fs.chmodSync(save([]).file,0o644);
  fs.writeFileSync(save([]).file,'{');
  fs.writeFileSync(save([]).file,' '.repeat(100001));
  fs.linkSync(save([]).file,join(base,'hard'));
  const link=save([]).file;
  fs.renameSync(link,join(base,'external'));fs.symlinkSync(join(base,'external'),link);
  const result=await review();
  assert.equal(result.skipped,10);
  assert.equal(result.selected.runId,valid.id);
  for(let i=0;i<27;i++)save(series(30));
  const newest=await review();
  assert.equal(newest.recent.length,25);
  assert.equal(newest.more,true);
  assert.equal((await review({runId:valid.id})).status,'run not found');
  const path=dir(roots[0]);
  fs.renameSync(path,path+'-backup');fs.symlinkSync(path+'-backup',path);
  assert.equal((await review()).status,'unavailable');
});

test('plain and saved-comparison installs do not advertise the private history skill',async t=>{
  const {base,profile}=await setup(t);
  for(const opts of [[],['--checks',profile]]){
    const {dest}=await build([join(base,'plain'+opts.length),'--workspace',...opts]);
    for(const host of ['codex','claude'])assert(!fs.existsSync(join(dest,host,'plugins/copper/skills/copper-playthrough')));
  }
});

test('a launch captured by Desktop reaches the review with only bounded evidence',async t=>{
  const {connect,roots:[root],profile}=await setup(t);
  const {gameRunner}=require('../desktop/game-runner.cjs');
  const {EventEmitter,once}=require('node:events'),{PassThrough}=require('node:stream');
  const project=projectID(root);
  const events=new EventEmitter(),children=[];
  const runner=gameRunner(state=>events.emit('change',state),{available:async()=>{},launch:()=>{
    const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough()});
    children.push(child);
    return child;
  }});
  fs.writeFileSync(join(profile,'projects.json'),JSON.stringify({[project]:root}));
  const state=await runner.start(profile,project,async()=> 'gpu',()=>true);
  const started=once(events,'change');
  children[0].stderr.write('WARNING: private-canary\n');
  children[0].emit('close',0);await started;
  children[1].stdout.write('Godot Engine v4.7.2.stable.official\nMetal 3.0 - Forward+ - Using Device private-canary\n');
  children[1].stdout.write('GPU PROFILE (total 25ms): \n\t-Glow: 4.2ms\n\t-private-canary: 20ms\n');
  children[1].stdout.write('Project FPS: 65\n'.repeat(30)+'Project FPS: 23\n'.repeat(30));
  children[1].stderr.write('SCRIPT ERROR: private-canary\n   at: tick (res://controller.gd:41)\n');
  children[1].emit('close',0);
  const review=await connect();
  const {selected}=await review();
  assert.equal(selected.runId,state.report.id);
  assert.deepEqual(selected.events.map(e=>[e.phase,e.location]),[['running','res://controller.gd:41'],['importing',undefined]]);
  assert.equal(selected.renderer,'Metal Forward+');
  assert.equal(selected.engine,'4.7.2');
  assert.equal(selected.gpu.topPasses[0].pass,'Glow');
  assert.equal(selected.longestBelow30.samples,30);
  assert.equal(selected.sampleWindows.first30.meanFps,65);
  assert.equal(selected.sampleWindows.last30.meanFps,23);
  assert.doesNotMatch(JSON.stringify(runner.state()),/private-canary/);
});
