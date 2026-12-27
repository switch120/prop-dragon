const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {desktopCredits}=require('../ui/desktop-credits.ts');

test('Desktop estimates match the hosted tariff, including optional thread advice',()=>{
  // Read the actual server quote function without a provider or AWS SDK.
  const module={exports:{}};
  runInNewContext(readFileSync(require.resolve('../infra/starter/openai.cjs'),'utf8'),{
    module,Buffer,require(name){
      assert.equal(name,'@aws-sdk/client-ssm');
      return {SSMClient:class{}};
    }
  });
  const charge=task=>module.exports.quote(task,{images:[],instructions:'',prompt:''}).agent;
  const quote=desktopCredits();
  assert.equal(quote.chat,charge('discuss'));
  assert.equal(quote.review,charge('review'));
  assert.equal(quote.modelOptimize,3*charge('review'));
  assert.equal(quote.threadOptimize,quote.modelOptimize+charge('performance'));
  assert.equal(quote.edit,charge('plan')+3*charge('review'));
});

test('Additional reviewers multiply only the review portion of the estimate',()=>{
  const one=desktopCredits(),multiple=desktopCredits(3);
  assert.equal(multiple.reviews,9);
  assert.equal(multiple.modelOptimize,3*one.modelOptimize);
  assert.equal(multiple.edit,one.plan+3*one.modelOptimize);
});
