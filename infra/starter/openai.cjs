'use strict';
// Prices in microdollars per token, standard service. Bound uncached input
// at the higher cache-write rate. Count cached input at full price too.
const astra='gpt-6.3-astra',sol='gpt-6.2-sol',luna='gpt-6-luna';
const rates={[astra]:[10,40],[sol]:[2.5,10],[luna]:[.125,.5]};
const stages={
  refine:[astra,4,2,24576],mesh:[astra,4,2,24576],comparison:[astra,2,0,4096],
  discuss:[sol,2,0,1500],deep:[astra,4,0,2048],performance:[astra,4,0,2048],
  plan:[astra,4,2,4096],review:[astra,3,3,3072],labels:[luna,1,1,1200],model:[astra,4,2,2100]
};
const {SSMClient,GetParameterCommand}=require('@aws-sdk/client-ssm');
const ssm=new SSMClient({maxAttempts:1});
function quote(task,body,maximum=false){
  const [model,agent,index,standard]=stages[task];
  const [input,output]=rates[model];
  const visual=['mesh','refine','comparison'].includes(task);
  const useMax=visual&&maximum===true;
  const max=useMax?(task==='comparison'?16384:65536):standard;
  const effort=useMax?'max':task==='mesh'?'medium':visual?'high':'low',detail=visual?'high':'low';
  // Worst case one text token per UTF-8 byte, plus wrapper and
  // a larger allowance for high-detail images. No tools, history retrieval or retries.
  const overhead=4096+(visual?8192:4096)*body.images.length;
  const tokens=overhead+Buffer.byteLength(body.prompt)+Buffer.byteLength(body.instructions)+Buffer.byteLength(JSON.stringify(body.schema||{}));
  if(tokens>(task==='refine'?96000:64000))throw Error('Too much input');
  return {model,agent,index,max,input,output,effort,detail,hold:Math.ceil(input*tokens+output*max)};
}
async function providerKey(){
  return (await ssm.send(new GetParameterCommand({Name:'/prop-dragon/starter/openai',WithDecryption:true}),{abortSignal:AbortSignal.timeout(7000)})).Parameter.Value;
}
function payload(body,price){
  return {model:price.model,store:false,service_tier:'default',max_output_tokens:price.max,
    reasoning:{effort:price.effort},instructions:body.instructions,input:[{role:'user',content:[
      {type:'input_text',text:body.prompt},...body.images.map(image_url=>({type:'input_image',image_url,detail:price.detail}))
    ]}],...(body.schema?{text:{format:{type:'json_schema',name:'copper',strict:true,schema:body.schema}}}:{})};
}
async function infer(body,price,meter,timeout=23000){
  const signal=AbortSignal.timeout(timeout),key=await providerKey();
  const request=payload(body,price);
  meter.sent=true;
  const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',redirect:'error',signal,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(request)});
  if(!response.ok){
    meter.status=response.status;
    throw Error('Provider rejected request');
  }
  return parseResponse(await response.json(),price,meter);
}
function parseResponse(data,price,meter){
  const usage=data.usage;
  if(!Number.isSafeInteger(usage?.input_tokens)||usage.input_tokens<=0||!Number.isSafeInteger(usage.output_tokens)||usage.output_tokens<0)
    throw Error('Unconfirmed usage');
  const {input_tokens:input,output_tokens:output}=usage;
  meter.usage={input,output,cached:usage.input_tokens_details?.cached_tokens||0,reasoning:usage.output_tokens_details?.reasoning_tokens||0};
  meter.total=Math.ceil(input*price.input+output*price.output);
  if(meter.total>price.hold)throw Error('Pricing anomaly');
  const text=data.output?.find(item=>item.type==='message')?.content?.find(item=>item.type==='output_text')?.text;
  if(data.status!=='completed'||!text?.trim())throw Error('Incomplete answer');
  return text.trim();
}
// A failed POST must never be retried blindly. Only poll a saved provider ID.
async function background(method,id,request,meter){
  if(id&&!/^resp_[a-zA-Z0-9_-]{1,192}$/.test(id))throw Error('Invalid response ID');
  const key=await providerKey();
  if(meter)meter.sent=true;
  const res=await fetch('https://api.openai.com/v1/responses'+(id?'/'+id:''),{
    method,redirect:'error',signal:AbortSignal.timeout(22000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    ...(request?{body:JSON.stringify(request)}:{})
  });
  if(!res.ok){
    if(meter)meter.status=res.status;
    if(method==='DELETE'&&res.status===404)return;
    throw Object.assign(Error('Background API '+res.status),{status:res.status});
  }
  const data=await res.json();
  if(method==='DELETE'){
    if(!data.deleted)throw Error('Deletion unconfirmed');
    return;
  }
  if(!/^resp_[a-zA-Z0-9_-]{1,192}$/.test(data.id)||id&&data.id!==id)throw Error('Unexpected response ID');
  return data;
}
const submit=(body,price,meter)=>background('POST',null,{...payload(body,price),store:true,background:true},meter);
const poll=id=>background('GET',id);
const discard=id=>background('DELETE',id);
module.exports={quote,infer,providerKey,submit,poll,discard,parseResponse};
