'use strict';

// Offline planning model only. No API keys, provider calls, wallet access or checkout.
function economics(plans, runs, {
  margin=.50, discount=.20, downloadShare=1, billing='annual', risk=.25,
  fixed=.50, variable=.015, bonusWindows=6, unitMicros=1250, overhead=100
}={}) {
  const annual=billing==='annual', gb=2**30/1e9;
  const rows=plans.map(p=>{
    const gross=annual?p.annual*(1-discount)/12:p.monthly;
    const stripe=gross*.036+.30/(annual?12:1);
    const download=p.downloadGiB*downloadShare;
    const egress=download*gb*4/3*.09;
    // Seven days of noncurrent data at an even maximum upload pace in February.
    const storage=(p.storageGiB+p.uploadGiB*7/28)*gb*.023;
    const operations=fixed+gross*variable;
    const other=stripe+egress+storage+operations;
    const available=gross*(1-margin)-other;
    const agents=p.agent+p.bonus*bonusWindows;
    const units=agents+2*p.render;
    const ai=units*unitMicros/1e6;
    const stickerDenominator=(1-margin-.036-variable)*(annual?10*(1-discount)/12:1);
    const contribution=gross-other-ai;
    const breakEven=contribution>0?Math.ceil(overhead/contribution):null;
    const exampleMargin=1-(other-.75*egress+.50*ai)/gross;
    return {...p,agents,download,gross,stripe,egress,storage,operations,other,available,ai,
      contribution,breakEven,exampleMargin,
      ceiling:Math.floor(1e6*available/units),margin:1-(other+ai)/gross,
      sticker:stickerDenominator>0?Math.ceil((ai+other-gross*(.036+variable))/stickerDenominator):null};
  });
  // Microdollars throughout job calculations. Count reasoning exactly once.
  const ceiling=Math.min(...rows.map(p=>p.ceiling));
  const reserveBp=Math.round(10000*risk);
  const renderFor=cost=>Math.max(0,Math.ceil((cost*(10000+reserveBp)-40000*unitMicros)/(20000*unitMicros)));
  // Proposed caps for this brief. Higher input bounds require a fresh quote.
  const limits={low:9600,medium:14336,high:24576,max:65536};
  const weights={low:.75,medium:1,high:1.5,max:3.75};
  const worst=r=>r.hold-40*(r.limit-limits[r.effort]);
  const baseline=25*Math.ceil(Math.max(0,...runs.map(r=>renderFor(worst(r))/weights[r.effort]))/25);
  const standard=runs.find(r=>r.effort==='medium');
  const jobs=runs.map(r=>{
    const cost=r.input*10+r.output*40;
    const render=renderFor(cost);
    const rate=weights[r.effort], quote=Math.ceil(baseline*rate);
    const capacity=rows.map(p=>Math.min(Math.floor(p.agents/4),Math.floor(p.render/quote)));
    return {...r,cost,render,quote,capacity,rate,cap:limits[r.effort],reserve:worst(r),
      observed:cost/(standard.input*10+standard.output*40)};
  });
  return {rows,jobs,ceiling,unitMicros};
}

function paidPlans(){
  const {limits}=require('../infra/community/folders.cjs');
  return require('../shared/memberships.json').plans.filter(p=>p.monthly).map(p=>{
    const {storage,upload,download}=limits(p.name);
    return {name:p.name,agent:p.agent,render:p.render,bonus:p.bonus,annual:p.annual,
      monthly:p.monthly,storageGiB:storage/2**30,uploadGiB:upload/2**30,downloadGiB:download/2**30};
  });
}
module.exports={economics,paidPlans};
if(require.main===module){
  const runs=require('../docs/benchmarks/rowan.json').runs;
  const plans=paidPlans();
  const revised=plans.map((p,i)=>{
    const monthly=[25,79,189][i];
    return {...p,monthly,annual:10*monthly};
  });
  for(const [catalog,downloadShare,unitMicros] of [
    [plans,1,1250],[plans,1,1000],[plans,1,300],[plans,.2,1000],[revised,1,1000]
  ]){
    for(const margin of [.40,.50,.60,.70,.75,.80]){
      const {rows,jobs,ceiling}=economics(catalog,runs,{margin,downloadShare,unitMicros});
      console.log({prices:catalog.map(p=>p.monthly),downloadShare,unitMicros,margin,ceiling});
      if(margin!==(unitMicros===1250 ? .50 : .70))continue;
      console.table(rows.map(({name,gross,other,available,ai,margin,ceiling,sticker,contribution,breakEven})=>
        ({name,gross,other,available,ai,margin,ceiling,sticker,contribution,breakEven})));
      console.table(jobs.map(({effort,cost,render,quote,capacity})=>
        ({effort,cost,render,quote,capacity:capacity.join(' / ')})));
    }
  }
}
