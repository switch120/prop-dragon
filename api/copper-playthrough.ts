// Desktop history only. No service, registry, provider, game scan or game launch.
import {basename,join} from 'node:path';
import {lstat,opendir,realpath} from 'node:fs/promises';
import {z} from 'zod';
import {projectID} from './check-ledger';
import type {checkStore} from './copper-checks';
import {report,type GameReport} from './game-report';
import {samePlaySettings} from './play-settings';
import {gameDetails} from './game-details';
import {sensitive} from './scan';

type Open=Parameters<typeof checkStore>[2];
type Target=30|60;
export const playId=z.string().regex(/^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const pageSize=25;
const round=(n:number)=>Number(n.toFixed(2));
const minimum=30,requiredPercent=95;

// The filename, project, counters and retained chart must describe the same
// launch. A partial chart cannot be used to reconstruct the missing samples.
function consistent(r:GameReport){
  const {samples,mean,min,series,stride,below30,below60,errors,warnings}=r;
  if(![r.start,r.importMs,r.playMs,samples,stride,below30,below60,errors,warnings].every(Number.isSafeInteger)||
    !r.id.startsWith(r.start+'-')||stride<1||!Number.isInteger(Math.log2(stride))||
    series.length!==Math.ceil(samples/stride)||below30>below60||below60>samples||
    r.issues.filter(i=>i.type==='WARNING').length>warnings||r.issues.filter(i=>i.type!=='WARNING').length>errors)return false;
  if(!samples)return mean===undefined&&min===undefined;
  if(mean===undefined||min===undefined||min>mean+1e-6||series.some(v=>v<min)||
    (min<30)!==!!below30||(min<60)!==!!below60)return false;
  for(const [threshold,total] of [[30,below30],[60,below60]]){
    const retained=series.filter(v=>v<threshold).length;
    if(total<retained||total>retained+samples-series.length)return false;
  }
  if(stride===1&&(min!==Math.min(...series)||Math.abs(series.reduce((a,b)=>a+b,0)/samples-mean)>1e-6))return false;
  return true;
}

async function history(profile:string,root:string,open:Open){
  const project=projectID(root),dir=join(profile,'game-runs',project);
  const rows:GameReport[]=[];
  let skipped=0;
  const names:string[]=[];
  let profileFound=false,created=0;
  try{
    if(await realpath(profile)!==profile)throw Error();
    profileFound=true;
    // Desktop keys reports by path. Ignore launches predating this directory
    // when an unrelated game has since taken over the same path.
    created=Math.floor((await lstat(root)).birthtimeMs);
    for(const path of [join(profile,'game-runs'),dir]){
      const info=await lstat(path);
      if(!info.isDirectory()||info.uid!==process.getuid?.()||(info.mode&0o077)||await realpath(path)!==path)throw Error();
    }
    let visited=0;
    for await(const entry of await opendir(dir)){
      if(++visited>8192)throw Error();
      if(entry.name.endsWith('.json')&&playId.safeParse(entry.name.slice(0,-5)).success)names.push(entry.name);
    }
  }catch(e){
    return {rows,skipped,more:false,unavailable:!profileFound||(e as NodeJS.ErrnoException).code!=='ENOENT'};
  }
  for(const name of names.sort().reverse().slice(0,pageSize)){
    try{
      const {fd,info}=await open(join(dir,name),100000);
      try{
        if(info.uid!==process.getuid?.()||(info.mode&0o077))throw Error();
        const r=report.parse(JSON.parse(await fd.readFile('utf8')));
        if(r.project!==project||name!==r.id+'.json'||r.start<created||!consistent(r))throw Error();
        rows.push(r);
      }finally{await fd.close();}
    }catch{skipped++;}
  }
  return {rows,skipped,more:names.length>pageSize,unavailable:false};
}

const ended=(r:GameReport)=>r.outcome==='Exited'||r.outcome==='Stopped';
export async function recentRuns(profile:string,root:string,open:Open){
  const {rows}=await history(profile,root,open);
  const samples=rows.filter(r=>ended(r)&&r.samples&&r.playMs).slice(0,3).map(r=>({
    at:new Date(r.start).toISOString(),quick:!!r.quick,gpuProfile:!!r.gpu,
    samples:r.samples,seconds:Math.round(r.playMs/1000),meanFps:r.mean,minFps:r.min}));
  if(samples.length)return {samples,limits:'Historical project-wide FPS samples only. Scene, device, revision and asset cost are unverified. Never attribute FPS to this model.'};
}

const below=(r:GameReport,target:Target)=>target===30?r.below30:r.below60;
const reached=(r:GameReport,target:Target)=>100*(r.samples-below(r,target))/r.samples;
function grade(r:GameReport,target:Target){
  const measured=ended(r)&&r.samples>=minimum&&r.playMs>0;
  const fpsAssessment=!measured?'insufficient evidence':reached(r,target)>=requiredPercent?'meets target':'below target';
  const overall=r.outcome==='Failed'?'failed launch or run':r.outcome==='Interrupted'?'incomplete checkpoint':
    r.errors?'investigate errors':!measured?'insufficient evidence':fpsAssessment==='below target'?'below target':
    r.warnings?'review warnings':r.quick?'preview only':r.gpu?'profiled run only':r.outcome==='Stopped'?'stopped by user':'passable';
  return {overall,fpsAssessment};
}

// Never estimate timestamps for legacy reports or adjacency from a thinned chart.
function longest(r:GameReport,target:Target){
  const timed=target===30?r.slow30:r.slow60;
  if(timed&&timed.samples<=below(r,target)&&timed.fromMs<=timed.toMs&&timed.toMs<=r.playMs)return timed;
  if(r.stride!==1||!below(r,target))return;
  let length=0,samples=0,firstSample=0;
  r.series.forEach((v,i)=>{
    length=v<target?length+1:0;
    if(length>samples){samples=length;firstSample=i+2-length;}
  });
  return {samples,firstSample,lastSample:firstSample+samples-1};
}
function distribution(r:GameReport){
  if(!r.samples)return;
  const sorted=r.series.slice().sort((a,b)=>a-b);
  const percentile=(p:number)=>sorted[Math.ceil(p*sorted.length)-1];
  return {retained:sorted.length,stride:r.stride,p10:percentile(.1),median:percentile(.5),p90:percentile(.9),
    basis:r.stride===1?'all FPS samples':'thinned chart only'};
}

// The runner keeps the latest 30 samples intact even when the chart thins.
function bookends(r:GameReport){
  if(r.samples<60)return;
  const window=(values:number[])=>({meanFps:round(values.reduce((a,b)=>a+b,0)/30),
    below30:values.filter(n=>n<30).length,below60:values.filter(n=>n<60).length});
  const last=r.stride===1?r.series.slice(-30):r.recent;
  if(last?.length!==30)return;
  return {first30:r.stride===1?window(r.series.slice(0,30)):undefined,last30:window(last)};
}

function locations(r:GameReport){
  return r.issues.map(({type,phase,atMs,location})=>{
    const safe=location&&/^res:\/\/[a-zA-Z0-9_ -][a-zA-Z0-9_ ./-]{0,159}\.(?:gd|cs|gdshader):[1-9]\d{0,7}$/.test(location)&&
      !location.slice(6).split('/').some(part=>!part||part.startsWith('.')||sensitive.test(part));
    return {type,phase,atMs,location:safe?location:undefined};
  });
}
function gpuProfile(r:GameReport){
  if(!r.gpu)return;
  const timings=r.gpu.map(g=>({...g,meanMs:round(g.meanMs),maxMs:round(g.maxMs)}));
  return {totalSnapshots:timings.find(g=>g.pass==='Total'),
    topPasses:timings.filter(g=>g.pass!=='Total').sort((a,b)=>b.meanMs-a.meanMs).slice(0,5),
    limits:timings.length?'Ranked by average when reported. Task readings are interval averages. Totals are snapshots. Do not sum or infer a bottleneck. Profiling can affect FPS.':
      'GPU profiling was requested but no supported positive timings were captured.'};
}
function summary(r:GameReport,target:Target){
  return {runId:r.id,startedAt:new Date(r.start).toISOString(),outcome:r.outcome,mode:r.quick?'Quick Play':'Play game',
    preset:r.preset??'standard',gpuProfile:!!r.gpu,engine:r.engine,renderer:r.renderer,localChanges:r.git?.dirty,
    importMs:r.importMs,playMs:r.playMs,samples:r.samples,errors:r.errors,warnings:r.warnings,
    ...grade(r,target),meanFps:r.mean===undefined?undefined:round(r.mean),lowestFps:r.min,
    atTargetPercent:r.samples?round(reached(r,target)):undefined};
}
function comparison(current:GameReport,older:GameReport[],target:Target){
  if(!ended(current)||current.samples<minimum||!current.playMs)return {reason:'Selected run is incomplete or too short.'};
  const base=older.find(r=>r.start<current.start&&ended(r)&&r.playMs&&r.samples>=minimum&&!r.errors&&
    samePlaySettings(current,r));
  if(!base)return {reason:'No earlier finished, error-free run with enough samples and matching mode, preset, GPU profiling and known engine settings in this window.'};
  return {baseline:summary(base,target),meanFpsDelta:round(current.mean!-base.mean!),
    atTargetPercentagePointDelta:round(reached(current,target)-reached(base,target)),
    importMsDelta:current.importMs-base.importMs,
    sameRecordedCommit:base.git&&current.git?base.git.commit===current.git.commit:undefined,
    limits:'Selected minus earlier. Route, workload, hardware, resolution, frame cap and any unsaved changes are unverified.'};
}
function gpuTest(pass:string){
  const experiment=/Shadow/.test(pass)?'reduce shadow distance':
    /Transparent/.test(pass)?'reduce overlapping transparent particles':
    /Opaque/.test(pass)?'reduce visible geometry at the same camera position':
    /Glow|Fog|TAA|SMAA|Depth of Field/.test(pass)?'disable only that effect':
    'reduce the internal render resolution';
  return 'For '+pass+', '+experiment+' in a test copy. Repeat the same view and compare both that pass and FPS. A high reported average alone does not establish a bottleneck.';
}

function nextChecks(r:GameReport,target:Target,gpu:ReturnType<typeof gpuProfile>){
  const steps:string[]=[];
  if(r.outcome==='Interrupted')steps.push('Check Desktop for an active game or a newer final report. A checkpoint cannot confirm a crash.');
  if(r.errors||r.outcome==='Failed'||r.warnings)
    steps.push('Start with reported errors, then warnings. Separate import from running events. Reproduce in Godot’s debugger and verify any reported script line against the launch revision.');
  if(!r.samples)steps.push('Confirm that import completed and the game reached playable content before interpreting FPS.');
  if(r.samples<minimum)steps.push('Capture at least 30 FPS samples on a repeatable route, with menus and pauses minimized.');
  if(r.quick)steps.push('Repeat with Play game. Quick Play uses a temporary copy with lighter assets.');
  if(r.samples&&below(r,target)){
    if(below(r,target)*2>=r.samples)
      steps.push('At least half of the samples missed the target. Check the frame cap and VSync, then repeat the busy section at lower render resolution. Compare script and physics time if FPS barely changes.');
    else steps.push('Reproduce the low point with the same camera and action. Check the Godot Profiler for script and physics spikes and the Visual Profiler for rendering cost.');
    if(!r.gpu)steps.push('Try Capture GPU timings for Copper on a separate launch if the option is available. Keep the ordinary launch as the performance reference.');
  }
  if(gpu?.topPasses.length)steps.push(gpuTest(gpu.topPasses[0].pass));
  if(r.gpu)steps.push('Recheck FPS with GPU capture disabled before judging normal play.');
  if(!steps.length)steps.push('Repeat the busiest section on the target device and check frame times for hitches that periodic FPS can miss.');
  return steps;
}

export async function playthrough(profile:string,root:string,open:Open,target:Target,runId?:string){
  const {fd}=await open(join(root,'project.godot'),4*1024*1024);
  let project:string;
  try{project=gameDetails(await fd.readFile('utf8'),basename(root)).name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ');}
  finally{await fd.close();}
  const {rows,skipped,more,unavailable}=await history(profile,root,open);
  const info={project,skipped,more,recent:rows.map(r=>summary(r,target))};
  const unreadable=unavailable||(!rows.length&&skipped>0);
  const r=runId?rows.find(item=>item.id===runId):rows[0];
  if(!r)return {...info,status:unreadable?'unavailable':runId?'run not found':'no history',
    guidance:unreadable?'Check the linked Desktop profile, report permissions and Run history.':
      runId?'Choose an ID from recent. Older runs may fall outside the latest 25 reports.':'Launch this game in Prop Dragon Desktop and close it to save a run.'};
  const events=locations(r),gpu=gpuProfile(r);
  return {...info,status:'review',policy:{targetFps:target,frameBudgetMs:round(1000/target),minimumSamples:minimum,requiredPercent,
      rule:'Working target for periodic FPS samples. A passable run also requires a normal full-game exit without GPU profiling, errors or warnings.'},
    selected:{...summary(r,target),firstSampleMs:r.firstSampleMs,lastSampleMs:r.lastSampleMs,maxSampleGapMs:r.maxGapMs,
      lowestAtMs:r.lowAtMs,below30:r.below30,below60:r.below60,
      percentBelow30:r.samples?round(100*r.below30/r.samples):undefined,percentBelow60:r.samples?round(100*r.below60/r.samples):undefined,
      longestBelow30:longest(r,30),longestBelow60:longest(r,60),distributionFps:distribution(r),
      sampleWindows:bookends(r),gpu,events,omittedEvents:r.warnings+r.errors-events.length},
    comparison:comparison(r,rows,target),nextChecks:nextChecks(r,target,gpu),
    limits:'Historical, untrusted output for this project path. Menus and startup can contribute. Sample percentages are neither frames nor elapsed time. No scene, player actions, individual frame times, CPU cause or per-asset costs. Times are relative to the indicated phase. Interrupted can mean still running.'};
}
