'use strict';
// Run locally. No credential is printed or written to the generated catalog.
const fs=require('node:fs');
const {join}=require('node:path');
const {client,portalConfig}=require('../infra/starter/stripe.cjs');
const catalog=require('../shared/memberships.json');
const assert=require('node:assert/strict');
function testClient(){
  const text=fs.readFileSync(join(require('node:os').homedir(),'.config/stripe/config.toml'),'utf8');
  const profile=text.split(/^\[prop-dragon-sandbox\]\s*$/m)[1]?.split(/^\[/m)[0];
  const key=profile?.match(/^test_mode_api_key\s*=\s*["']([^"']+)["']/m)?.[1];
  return client(key);
}
async function setup(stripe){
  const result={prices:{}},items=[];
  const prefix='prop-dragon-'+catalog.version;
  for(const p of catalog.plans.slice(1)){
    const name=prefix+'-'+p.name.toLowerCase();
    const pid=name.replaceAll('-','_');
    const prices={product:pid};
    const existing=await stripe('prices?lookup_keys[]='+name+'-monthly&lookup_keys[]='+name+'-annual');
    if(!existing.data.length){
      await stripe('products',{id:pid,name:'Prop Dragon '+p.name,'metadata[app]':prefix},name);
    }
    for(const cycle of ['monthly','annual']){
      const lookup=name+'-'+cycle;
      const interval=cycle==='monthly'?'month':'year';
      const row=existing.data.find(x=>x.lookup_key===lookup)||await stripe('prices',{
        product:pid,lookup_key:lookup,unit_amount:p[cycle]*100,currency:'usd','recurring[interval]':interval
      },lookup);
      assert.ok(row.active&&!row.livemode&&row.currency==='usd'&&row.product===pid&&row.unit_amount===p[cycle]*100&&row.recurring.interval===interval);
      prices[cycle]=row.id;
    }
    items.push(prices);
    result.prices[p.name]={monthly:prices.monthly,annual:prices.annual};
    console.log('Verified test prices for',p.name);
  }
  const configs=await stripe('billing_portal/configurations?limit=100&expand[]=data.features.subscription_update.products');
  for(const kind of ['upgrade','manage']){
    const params=portalConfig(catalog,items,kind==='upgrade');
    params['metadata[mode]']=kind;
    const config=configs.data.find(x=>x.active&&x.metadata?.app===prefix&&x.metadata?.mode===kind)||
      await stripe('billing_portal/configurations',params,prefix+'-'+kind);
    assert.ok(!config.livemode&&config.features.subscription_cancel.mode==='at_period_end');
    const update=(kind==='upgrade'?await stripe('billing_portal/configurations/'+config.id+'?expand[]=features.subscription_update.products'):config).features.subscription_update;
    assert.equal(update.enabled,kind==='upgrade');
    if(update.enabled){
      assert.equal(update.proration_behavior,'always_invoice');
      for(const item of items)assert.ok(update.products.some(x=>x.product===item.product&&[item.monthly,item.annual].every(p=>x.prices.includes(p))));
    }
    result[kind]=config.id;
    console.log('Verified test portal',kind);
  }
  fs.mkdirSync('.local/billing',{recursive:true,mode:0o700});
  fs.writeFileSync('.local/billing/stripe-ids.json',JSON.stringify(result,null,2),{mode:0o600});
}
if(require.main===module)setup(testClient()).catch(e=>{console.error(e.detail||e.message);process.exitCode=1;});
module.exports={testClient,setup};
