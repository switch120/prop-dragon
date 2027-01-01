'use strict';
// Godot's GPU PROFILE header is a snapshot. Its task lines are interval
// averages. Keep separate aggregates, and never copy arbitrary task names.
const passes=new Set([
  'Prepare 3D Scene','Render Shadows','Render OmniLight Shadows','Render Directional/SpotLight Shadows',
  'Render GI','Render GI + Render Directional/SpotLight Shadows (Parallel)','Update Volumetric Fog',
  'Prepare Depth for SSAO/SSIL','Render Opaque Pass','Render Opaque','Render Sky','Render Motion Pass',
  'Render 3D Transparent Pass','Render Transparent','Render Opaque + Transparent + Tonemap',
  'Render Opaque + Transparent','Resolve MSAA','Sub-Surface Scattering','Copy Screen Texture',
  'Depth of Field','Glow','Tonemap','FSR2','TAA','SMAA'
]);

function capture(report){
  const streaks=new Map(),seen=new Set();
  let gpuBlock=false;
  function timing(pass,ms,atMs){
    if(!(ms>0&&ms<=60000))return;
    const gpu=report.gpu;
    let row=gpu.find(item=>item.pass===pass);
    if(!row){
      row={pass,count:0,meanMs:0,maxMs:0,peakAtMs:atMs};
      gpu.push(row);
    }
    row.meanMs+=(ms-row.meanMs)/++row.count;
    if(ms>row.maxMs){row.maxMs=ms;row.peakAtMs=atMs;}
  }
  function output(text,atMs){
    const engine=/^Godot Engine v(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)\b/.exec(text);
    if(engine)report.engine??=engine[1];
    const rendering=/^(Metal|Vulkan|OpenGL|D3D12) [^-]+ - (Forward\+|Mobile|Compatibility) - /.exec(text);
    if(rendering)report.renderer??=rendering[1]+' '+rendering[2];
    if(!report.gpu)return;
    const header=/^GPU PROFILE \(total (\d+(?:\.\d+)?)ms\):$/.exec(text);
    if(header){
      gpuBlock=true;
      seen.clear();
      timing('Total',Number(header[1]),atMs);
    }else if(gpuBlock){
      const task=/^-([^:]{1,128}): (\d+(?:\.\d+)?)ms$/.exec(text);
      if(!task){gpuBlock=false;return;}
      const pass=task[1];
      if(passes.has(pass)&&!seen.has(pass)){
        seen.add(pass);
        timing(pass,Number(task[2]),atMs);
      }
    }
  }
  function sample(n,atMs){
    report.fps=n;
    if(report.min===undefined||n<report.min){report.min=n;report.lowAtMs=atMs;}
    if(!report.samples)report.firstSampleMs=atMs;
    else report.maxGapMs=Math.max(report.maxGapMs||0,atMs-report.lastSampleMs);
    report.lastSampleMs=atMs;
    for(const target of [30,60]){
      if(n>=target){streaks.delete(target);continue;}
      report['below'+target]++;
      const streak=streaks.get(target)??{samples:0,fromMs:atMs};
      streak.samples++;
      streak.toMs=atMs;
      streaks.set(target,streak);
      const key='slow'+target;
      if(streak.samples>(report[key]?.samples||0))report[key]={...streak};
    }
    if(report.samples%report.stride===0)report.series.push(n);
    if(report.series.length===601){
      report.series=report.series.filter((_,i)=>i%2===0);report.stride*=2;
    }
    report.samples++;
    report.mean=(report.mean??0)+(n-(report.mean??0))/report.samples;
    report.recent=[...report.recent.slice(-29),n];
  }
  return {output,sample};
}
module.exports={capture};
