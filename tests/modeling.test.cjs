const {test}=require('node:test');
const assert=require('node:assert/strict');
const {splitEdits,modelingChecks}=require('../dist/api/modeling.js');
const {runLoop}=require('../dist/api/review-loop.js');
const {stopReview}=require('../dist/api/copper.js');
const {boundedContext,CopperError}=require('../dist/api/artist.js');
const {cost,tokens,projectLimit}=require('../dist/api/usage.js');
const {report}=require('../dist/api/rollup.js');

const baseline={inventory:{armatures:1,center:[0,0,1],size:[1,1,2],
  meshes:[{name:'Body'}],bones:[{name:'Spine'}]},
  triangles:20,vertices:32,bones:1,meshes:1,materials:['Metal','Trim'],clips:['Wave'],
  packedImages:1,coverage:.4,visible:true,clipped:false};
const joint={kind:'bone',name:'LightSocket',parent:'Spine',head:[0,0,1],tail:[0,-.1,1]};
const part={kind:'add',shape:'sphere',name:'Light',center:[0,-.5,1],size:[.2,.1,.2],material:'Metal',bone:'LightSocket'};
const region={kind:'reshape',name:'Body',material:'Trim',offset:[0,0,0],scale:[1.2,1,1]};
const recipe=[joint,part,region];
const proof={passed:true,nativeReopened:true,maxJointDrift:1e-6,jointSamples:6,added:['Light'],reshaped:['Body'],
  bones:['LightSocket'],bindings:[{mesh:'Light',bone:'LightSocket'}],regions:[{name:'Body',material:'Trim',vertices:12}]};
const take={...baseline,meshes:2,bones:2,vertices:60,triangles:60,verification:proof};

test('Blender recipes are bounded, ordered and restricted to known geometry, joints and materials',()=>{
  assert.deepEqual(splitEdits(recipe,baseline),{blender:recipe,glb:[]});
  assert.doesNotThrow(()=>splitEdits([region,{...region,material:'Metal'}],baseline));
  for(const input of [
    [],[part,joint],[joint,part,part],[joint,{...part,shell:'ignored'}],[{kind:'script'}],
    [joint,{...part,name:'../part'}],[joint,{...part,shape:'torus'}],[joint,{...part,size:[0,1,1]}],
    [joint,{...part,center:[30,1,1]}],[joint,{...part,center:[0,1]}],[joint,{...part,material:'Other'}],
    [{...joint,tail:joint.head}],[{...joint,parent:'missing'}],[{...joint,name:'Spine'}],
    [{...region,scale:[4,1,1]}],[region,region],[region,{...region,material:''}],
    [{...region,scale:[1,1,1]}],[{...region,offset:[0,NaN,0]}],Array(9).fill(region)
  ])assert.throws(()=>splitEdits(input,baseline));
});

test('new topology requires explicit native and exported evidence along with unchanged unrelated features',()=>{
  const check=(overrides={},evidence={})=>modelingChecks(baseline,{...take,verification:{...proof,...evidence},...overrides},recipe).safe;
  assert.equal(check(),true);
  for(const item of [{passed:false},{nativeReopened:false},{added:[]},{bindings:[]},{bones:['Spine']},{regions:[]},
    {bindings:[{mesh:'Light',bone:'Spine'}]},{maxJointDrift:NaN}])assert.equal(check({},item),false);
  for(const item of [{bones:1},{triangles:20},{meshes:3},{materials:[]},{packedImages:0},{clips:[]},{clipped:true},
    {visible:false},{coverage:0},{verification:undefined}])assert.equal(check(item),false);
});

test('a corrected Blender recipe with the same label is dispatched as a revision and must pass independently',async()=>{
  const a={title:'Badge',edits:recipe},b={title:'Badge',edits:[joint,{...part,center:[0,-.45,1]},region]};
  const passes=[];
  const log=await runLoop([a],1,async (idea,index,retry)=>{
    passes.push([index,retry]);
    const evidence=modelingChecks(baseline,{...take,clipped:index===1},splitEdits(idea.edits,baseline).blender);
    return {...evidence,review:{decision:index===1?'revise':'ready',critique:'framing',revision:b}};
  },async()=>{},new AbortController().signal);
  assert.deepEqual(passes,[[1,false],[2,true]]);
  assert.deepEqual(log.map(t=>t.accepted),[false,true]);
});

test('later failures preserve passing candidates but cancellation still suppresses a partial review',()=>{
  const job={attempts:[{safe:true,accepted:true,review:{decision:'ready'}}]};
  stopReview(job,false,new CopperError('Project limit.'));
  assert.equal(job.phase,'done');assert.match(job.step,/1 ready.*Project limit/);
  stopReview(job,true,new Error('private'));assert.equal(job.phase,'cancelled');
  job.attempts[0].safe=false;
  stopReview(job,false,new Error('private'));assert.equal(job.phase,'failed');assert.doesNotMatch(job.step,/private/);
});

test('UTF-8 context trimming preserves the request, latest idea and checks without mutating history',()=>{
  const input={request:'Add a badge',idea:recipe,checks:{safe:false},inventory:{bones:Array(80).fill('🎮'.repeat(120))},
    previousNewestFirst:Array(3).fill('a'.repeat(4500))};
  const result=boundedContext(input);
  assert.ok(Buffer.byteLength(result)<=16000);
  assert.deepEqual(JSON.parse(result).idea,recipe);
  assert.deepEqual(JSON.parse(result).checks,input.checks);
  assert.equal(input.previousNewestFirst.length,3);
  assert.throws(()=>boundedContext({request:'a'.repeat(17000)}),CopperError);
});

test('cached input is discounted once, reasoning stays within output and invalid project limits fail closed',()=>{
  const u=tokens({inputTokens:2000,outputTokens:150,inputTokensDetails:[{cached_tokens:1000}],outputTokensDetails:[{reasoning_tokens:90}]});
  assert.deepEqual(u,{input:2000,cached:1000,output:150,reasoning:90});
  assert.equal(cost('gpt-6.2-sol',u.input,u.output,u.cached),3600);
  assert.equal(cost('gpt-6-luna',1,0,1),1);
  assert.throws(()=>cost('gpt-6-luna',1,0,2),CopperError);
  assert.equal(tokens({inputTokens:0,outputTokens:0}),undefined);
  const old=process.env.COPPER_PROJECT_LIMITS;
  try{
    process.env.COPPER_PROJECT_LIMITS='{"workshop":0.3}';assert.equal(projectLimit('workshop'),.3);
    for(const value of ['{"workshop":-1}','{','[]']){process.env.COPPER_PROJECT_LIMITS=value;assert.equal(projectLimit('workshop'),0);}
  }finally{if(old===undefined)delete process.env.COPPER_PROJECT_LIMITS;else process.env.COPPER_PROJECT_LIMITS=old;}
});

test('a forgotten project’s holds remain anonymous without turning into historical spend',()=>{
  const out=report([],'2026-09',null,new Date('2026-09-14T00:00:00Z'),1,.5,0,.45);
  assert.deepEqual(out.budget,{limit:1,spent:.05,prior:.05,remaining:.5,held:.45});
  assert.deepEqual(out.projects,[]);assert.equal(out.forecast.monthEnd,null);
});
