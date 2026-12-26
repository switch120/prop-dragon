'use strict';
// Only the server speaks Stripe. This integration refuses live credentials.
const version='2025-06-30.basil';
function client(key){
  if(!/^(?:rk|sk)_test_[A-Za-z0-9]+$/.test(key))throw Error('Stripe test credential required');
  return async function stripe(path,params,idempotency){
    const headers={Authorization:'Bearer '+key,'Stripe-Version':version};
    if(idempotency)headers['Idempotency-Key']=idempotency;
    const cleanup=params===null&&/^(?:customers\/cus_|coupons\/)[a-zA-Z0-9]+$/.test(path);
    const response=await fetch('https://api.stripe.com/v1/'+path,{
      method:cleanup?'DELETE':params?'POST':'GET',headers,redirect:'error',signal:AbortSignal.timeout(8000),
      body:params?new URLSearchParams(params):undefined
    });
    const value=await response.json();
    if(!response.ok||value.livemode===true){
      const error=Error('Stripe test request failed');
      error.detail=[response.status,value.error?.type,value.error?.code,value.error?.param].join(' ');
      throw error;
    }
    return value;
  };
}
function portalConfig(catalog,items,updates){
  const params={
    'business_profile[headline]':'Prop Dragon · Test membership',
    'metadata[app]':'prop-dragon-'+catalog.version,
    'features[invoice_history][enabled]':'true',
    'features[payment_method_update][enabled]':'true',
    'features[subscription_cancel][enabled]':'true',
    'features[subscription_cancel][mode]':'at_period_end',
    'features[subscription_update][enabled]':String(updates)
  };
  if(updates){
    const base='features[subscription_update]';
    params[base+'[default_allowed_updates][0]']='price';
    params[base+'[proration_behavior]']='always_invoice';
    items.forEach(({product,monthly,annual},i)=>{
      const row=base+'[products]['+i+']';
      params[row+'[product]']=product;
      params[row+'[prices][0]']=monthly;
      params[row+'[prices][1]']=annual;
    });
  }
  return params;
}
module.exports={client,portalConfig,version};
