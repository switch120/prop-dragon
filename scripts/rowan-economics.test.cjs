'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {economics,paidPlans}=require('./rowan-economics.cjs');
const {runs}=require('../docs/benchmarks/rowan.json');
const plans=paidPlans();
const full={downloadShare:1,unitMicros:1000,margin:.70};
const proposed=plans.map((p,i)=>{
  const monthly=[25,79,189][i];
  return {...p,monthly,annual:10*monthly};
});

test('matched first builds count reasoning once and preserve cleanup receipts',()=>{
  assert.deepEqual(runs.map(r=>r.effort),['low','medium','high','max']);
  const {jobs}=economics(plans,runs);
  for(const j of jobs){
    assert(j.deleted);
    assert.equal(j.limit,65536);
    assert.equal(j.hold,2823040);
    assert(j.input>0 && j.reasoning<=j.output && j.output<=j.limit);
    assert.equal(j.cost,j.costMicros);
    assert.equal(j.cost,j.input*10+j.output*40);
    assert(j.cost<=j.hold);
    if(j.valid){
      assert(j.triangles>0 && j.bytes>0 && j.glbSHA256.length===64);
      assert.equal(j.expectedMeshes-j.meshes,j.missingFeatures.length);
      assert.equal(j.completeExport,j.missingFeatures.length===0);
    }
  }
  assert.equal(jobs[1].observed,1);
});

test('job ceilings fund worst-case provider holds at every selectable reserve',()=>{
  for(const unitMicros of [50,300,1000,1250,2500])for(let pct=0;pct<=50;pct+=5){
    const {jobs}=economics(plans,runs,{unitMicros,risk:pct/100});
    for(const j of jobs){
      assert.equal(j.reserve,20160*10+j.cap*40);
      assert((4+2*j.quote)*unitMicros*100>=j.reserve*(100+pct));
      if(j.valid && j.output<=j.cap){
        assert(j.render<=j.quote);
        assert((4+2*j.render)*unitMicros*100>=j.cost*(100+pct));
      }
    }
  }
  const {jobs}=economics(plans,runs);
  assert.deepEqual(jobs.map(j=>j.quote),[300,400,600,1500]);
  assert.deepEqual(jobs.map(j=>j.capacity),[[1,5,13],[1,3,10],[0,2,6],[0,1,2]]);
});

test('full utilization spends each pool independently and includes weekly bonuses',()=>{
  for(const [billing,discount] of [['monthly',0],['annual',0],['annual',.2]]){
    const {rows}=economics(proposed,runs,{...full,billing,discount});
    for(const p of rows){
      assert.equal(p.agents,p.agent+6*p.bonus);
      assert.equal(p.ai,(p.agents+2*p.render)/1000);
      assert(p.margin>=.70);
      assert(Math.abs(p.gross*(1-p.margin)-p.other-p.ai)<1e-10);
      assert(Math.abs(p.stripe-p.gross*.036-.30/(billing==='annual'?12:1))<1e-10);
    }
  }
});

test('current plan prices have a binding transfer constraint',()=>{
  const {rows,ceiling}=economics(plans,runs,full);
  assert.equal(ceiling,316);
  assert(rows.every(p=>p.margin<.70));
  assert.deepEqual(rows.map(p=>p.sticker),[24,72,178]);
  for(const p of rows){
    for(const change of [-1,0]){
      const monthly=p.sticker+change;
      const candidate=economics([{...p,monthly,annual:10*monthly}],runs,full).rows[0];
      assert.equal(candidate.margin>=.7,change===0);
    }
  }
  assert(economics(plans,runs,{...full,margin:.8}).ceiling<0);
  assert(economics(plans,runs,{...full,unitMicros:300}).rows.every(p=>p.margin>=.7));
  assert(economics(plans,runs,{...full,downloadShare:.2}).rows.every(p=>p.margin>=.7));
});

test('beta covers 50% at peak and break-even always rounds up',()=>{
  const {rows,ceiling}=economics(plans,runs);
  assert.equal(ceiling,1433);
  assert.deepEqual(rows.map(p=>p.breakEven),[14,6,3]);
  for(const p of rows){
    assert(p.margin>=.50 && p.exampleMargin>.70);
    assert(p.contribution*p.breakEven>=100);
    assert(p.contribution*(p.breakEven-1)<100);
    assert(Math.abs(p.contribution-p.gross*p.margin)<1e-9);
  }
  assert(economics(plans,runs,{fixed:200}).rows.every(p=>p.breakEven===null));
});
