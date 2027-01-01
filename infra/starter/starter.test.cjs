const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {fitted,glb,design}=require('./model.cjs');
const bundle=require('./template.cjs').Resources.Starter.Properties.Code.ZipFile;
const palette='{"body":"E47700","trim":"142536","accent":"FFF551","height":1.2}';
test('a failed gate read returns a neutral denial with no per-address details',async()=>{
  const {denied}=require('./invitations.cjs');
  const reply=await denied({MEMBERS:'fixture',respond:(code,data)=>({code,...data}),
    read:async()=>{throw Error('offline');}});
  assert.deepEqual(reply,{code:403,error:'invitation_required'});
});
test('only bounded geometry data can become GLB',()=>{
  const lamp=fitted('lantern',palette,'A copper lantern with dark teal trim and amber light');
  assert.deepEqual(lamp.parts.slice(0,3).map(p=>p[1]),['104d4f','c96b3c','f6b936']);
  for(const name of ['tree','lantern','potion']){
    const bytes=glb(fitted(name,palette));
    assert.equal(bytes.toString('ascii',0,4),'glTF');
    assert.equal(bytes.readUInt32LE(8),bytes.length);
    const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
    assert.ok(doc.nodes.length>=9);
    assert.equal(doc.buffers[0].uri,undefined);
  }
  for(const shape of ['script','box'])assert.throws(()=>design(JSON.stringify({parts:[[shape,'red',1,2,3,5,1,shape==='box'?100:1]]})));
});
test('offline enrollment, consent, grants, race, rollback, suspension and ceiling',{skip:!process.env.PD_LOCAL_DYNAMO},async()=>{
  const sdk=require('@aws-sdk/client-dynamodb');
  const db=new sdk.DynamoDBClient({endpoint:'http://127.0.0.1:'+(Number(process.env.PD_DYNAMO_PORT)||48181),region:'us-east-1',maxAttempts:1,
    credentials:{accessKeyId:'local',secretAccessKey:'local'}});
  const {publicKey,privateKey}=require('node:crypto').generateKeyPairSync('ed25519');
  const pub=publicKey.export({format:'der',type:'spki'}).toString('base64url');
  const env={DESKTOP_CLIENT:'desktop',DESKTOP_KEYS:pub,PROOFS:'Proofs'+Date.now(),ORIGIN:'https://example.test',ENABLED:'yes',ISSUER:'test',OAUTH_CLIENT:'test',
    MEMBERS:'Members'+Date.now(),CATALOG:'Catalog'+Date.now()};
  for(const [TableName,keys] of [[env.PROOFS,['id']],[env.MEMBERS,['id']],[env.CATALOG,['pk','sk']]]){
    await db.send(new sdk.CreateTableCommand({TableName,BillingMode:'PAY_PER_REQUEST',
      AttributeDefinitions:keys.map(AttributeName=>({AttributeName,AttributeType:'S'})),
      KeySchema:keys.map((AttributeName,i)=>({AttributeName,KeyType:i?'RANGE':'HASH'}))}));
  }
  let calls=0,broken=false;
  const models=[],queue=[];
  const jpeg='/9j/'+Buffer.alloc(280000).toString('base64');
  const loft={title:'Flame',surfaces:[{name:'flame',axis:'y',color:'eea205',rough:.5,metal:.1,profile:2,sections:[[0,0,0,.1,.2,0],[.2,.6,0,.5,.4,0],[0,1,0,.01,.01,0]]}]};
  const tools=[],buildRequests=[];
  let meshyEmail='artist@example.test',meshyBalance=10;
  const file=glb(fitted('tree',palette));
  let submits=0,polls=0,deletes=0;
  const reports=[];
  const fakeFetch=async(url,args)=>{
    if(url==='https://o123.ingest.us.sentry.io/api/456/envelope/'){
      reports.push(args);
      return Response.json({});
    }
    if(url==='https://api.openai.com/v1/responses/resp_local'){
      if(args.method==='DELETE'){deletes++;return Response.json({deleted:true});}
      assert.equal(args.method,'GET');
      if(++polls===1)return new Response('',{status:503});
      if(polls===2)return Response.json({id:'resp_local',status:'in_progress'});
      return Response.json({id:'resp_local',status:'completed',usage:{input_tokens:100,output_tokens:20,output_tokens_details:{reasoning_tokens:7}},
        output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(loft)}]}]});
    }
    if(String(url).startsWith('https://api.meshy.ai/openapi/oauth/')){
      if(url.endsWith('revoke'))return new Response('{}');
      assert.ok(args.body.get('code_verifier'));
      return Response.json({access_token:'test-only',refresh_token:'refresh',expires_in:3600});
    }
    if(String(url).startsWith('https://meshy-assets.s3.')){
      assert.equal(args.method,'PUT');assert.equal(args.body.toString('base64'),jpeg);
      return new Response('');
    }
    if(String(url)==='https://assets.meshy.ai/test'){
      assert.equal(args.headers.Range,'bytes=0-2097151');
      return new Response(file,{status:206,headers:{'content-range':'bytes 0-'+(file.length-1)+'/'+file.length}});
    }
    if(url==='https://mcp.meshy.ai/mcp'){
      assert.equal(args.headers.Authorization,'Bearer test-only');
      const {method,params,id}=JSON.parse(args.body);
      if(method==='initialize')return Response.json({jsonrpc:'2.0',id,result:{protocolVersion:'2025-06-18'}});
      if(method==='notifications/initialized')return new Response('',{status:202});
      assert.equal(method,'tools/call');
      tools.push(params.name);
      if(params.name==='image_to_3d'){
        buildRequests.push(params.arguments);
        if(buildRequests.length===1){meshyBalance-=20;throw Error('Lost response after dispatch');}
      }
      const structuredContent={
        get_balance:{balance:meshyBalance,prices:{geometry:{'meshy-t3-preview':10},texture:{'meshy-n1':{'2k':10}}},downloads:{unlimited:true}},
        get_account:{email:meshyEmail,entitlements:{can_download:true}},
        create_upload:{upload_id:'art',upload_method:'PUT',upload_headers:{'If-None-Match':'*'},upload_url:'https://meshy-assets.s3.us-west-2.amazonaws.com/test'},
        image_to_3d:{task_id:'example'},get_task:{task_id:'example',status:'SUCCEEDED',progress:100},
        download_model:{url:'https://assets.meshy.ai/test'}
      }[params.name];
      assert.ok(structuredContent);
      if(params.name==='image_to_3d')assert.deepEqual(Object.keys(params.arguments).sort(),['ai_model','image_upload_id','request_id','should_texture','target_polycount','texture_model','topology']);
      return new Response('event: message\ndata: '+JSON.stringify({jsonrpc:'2.0',id,result:{structuredContent}})+'\n\n');
    }
    calls++;
    if(url.includes('/images/')){
      if(url.endsWith('edits'))assert.equal(args.body.getAll('image[]').length,1);
      return {ok:true,json:async()=>({usage:{input_tokens:80,output_tokens:600},data:[{b64_json:jpeg}]})};
    }
    const data=JSON.parse(args.body);
    if(data.text?.format?.schema?.properties?.surfaces)assert.equal(data.input[0].content[1].image_url,'data:image/jpeg;base64,'+jpeg);
    models.push(data.model);
    if(data.background){
      assert.equal(data.store,true);
      assert.equal(data.reasoning.effort,'max');
      assert.equal(data.max_output_tokens,65536);
      submits++;
      if(broken==='uncertain')throw Error('Lost POST response');
      return Response.json({id:'resp_local',status:'queued'});
    }
    assert.equal(data.store,false);
    assert.equal(args.redirect,'error');
    assert.equal(url,'https://api.openai.com/v1/responses');
    if(broken==='lost')throw Error('Timeout');
    const props=data.text?.format?.schema?.properties;
    if(props?.surfaces||props?.edits||props?.winner){
      assert.equal(data.reasoning.effort,props.surfaces?'medium':'high');
      assert.equal(data.model,'gpt-6.3-astra');
      assert.equal(data.max_output_tokens,props.winner?4096:24576);
      assert.ok(data.input[0].content.slice(1).every(part=>part.detail==='high'));
    }
    if(props?.edits||props?.winner){
      assert.equal(data.input[0].content[1].image_url,'data:image/jpeg;base64,'+jpeg);
      assert.match(data.input[0].content[2].image_url,/^data:image\/jpeg;base64,\/9j\/(AAAA|BBBB)$/);
    }
    const text=broken?'invalid':props?.edits?JSON.stringify({diagnosis:'Widen the center',edits:[{index:0,scale:[1.08,1,1],move:[0,0,0],sweep:[0,0,0],color:'eea205',metal:.1,rough:.5,profile:2,detail:'keep'}],add:[]}):props?.winner?.enum.includes('left')?JSON.stringify({winner:data.input[0].content[2].image_url.endsWith('BBBB')?'left':'right',reason:'Better proportions'}):props?.winner?'{"winner":"revision","reason":"Better proportions"}':data.text?.format?.schema?.properties?.surfaces?JSON.stringify(loft):data.text?.format?.schema?.properties?.seed?
      JSON.stringify({theme:'dusk',speed:6,count:4,seed:89,seconds:45,fits:3}):props?.categories?JSON.stringify({description:'Find the key',genre:'Puzzle',directions:'Jump',tags:['Prop|Lantern'],categories:['Props']}):data.text?'{"reply":"OK"}':data.max_output_tokens===2100?palette:'Hello';
    return {ok:true,json:async()=>({status:'completed',usage:{input_tokens:100,output_tokens:20},
      output:[{type:'message',content:[{type:'output_text',text}]}]})};
  };
  // Substitute only fixture digests/lengths. Never retrieve pilot GLBs in CI.
  let fixtureBundle=bundle,brokenFile=false;
  const objects=new Map();
  const animals=require('../../shared/wildlife.json').slice(0,9).map((animal,i)=>{
    const data=Buffer.from(file);
    // Distinct versions of a local model, one per fixture ID.
    data[data.length-1]=i;
    const version=require('node:crypto').createHash('sha256').update(data).digest('hex');
    const key='pilot/wildlife/v1/'+version+'.glb';
    objects.set(key,data);
    fixtureBundle=fixtureBundle.replace(animal.version,version).replace('bytes:'+animal.bytes,'bytes:'+data.length);
    return {id:animal.id,version,consent:'community-beta-1'};
  });
  const field=require('../../shared/field.json');
  const part=field.find(x=>x.kind==='sound').parts[0],sample=Buffer.alloc(part.bytes,14);
  const sampleVersion=require('node:crypto').createHash('sha256').update(sample).digest('hex');
  fixtureBundle=fixtureBundle.replace(part.version,sampleVersion);
  objects.set('pilot/wildlife/v1/'+sampleVersion+'.bin',sample);
  env.WILDLIFE_BUCKET='private-test';
  env.PROJECT_BUCKET='private-projects';
  const privateObjects=new Map();
  const s3={S3Client:class{
   async send(cmd){
    if(cmd.input.Bucket===env.PROJECT_BUCKET){
      const {Key,Body}=cmd.input;
      if(cmd instanceof s3.PutObjectCommand)privateObjects.set(Key,Body);
      else if(cmd instanceof s3.DeleteObjectCommand)privateObjects.delete(Key);
      else return {Body:{transformToByteArray:()=>privateObjects.get(Key)}};
      return {};
    }
    assert.equal(cmd.input.Bucket,env.WILDLIFE_BUCKET);
    const bytes=objects.get(cmd.input.Key);
    assert.equal(cmd.input.Range,'bytes=0-'+bytes.length);
    return {ContentLength:bytes.length,Body:{transformToByteArray:()=>brokenFile?Buffer.alloc(bytes.length):bytes}};
   }
   destroy(){}
  },PutObjectCommand:class{constructor(input){this.input=input;}},DeleteObjectCommand:class{constructor(input){this.input=input;}},
    GetObjectCommand:class{constructor(input){this.input=input;}}};
  const local=name=>name.endsWith('client-s3')?s3:name.endsWith('client-lambda')?{LambdaClient:class{async send(v){queue.push(JSON.parse(v.input.Payload.toString()));}},InvokeCommand:class{constructor(input){this.input=input;}}}:name==='node:crypto'?require(name):name.endsWith('dynamodb')?{...sdk,DynamoDBClient:class{constructor(){return db;}}}:
    {SSMClient:class{async send(){return {Parameter:{Value:Buffer.alloc(32,7).toString('base64')}};}},GetParameterCommand:class{}};
  // The queue simulation advances time by more than thirteen minutes.
  // Keep its credit assertions within one UTC month, even on a reset night.
  let now=Date.UTC(2026,11,15,12);
  class Clock extends Date{static now(){return now;}}
  const out={};
  new Function('exports','require','process','Date','fetch',fixtureBundle)(out,local,{env},Clock,fakeFetch);
  const sub=randomUUID();
  async function call(body,overrides={},desktop=false,proof=true,handler=out.handler){
    const claims={sub,iss:'test',aud:'test',token_use:'id',email_verified:true,email:'local@example.test',
      'cognito:username':'Google_123',identities:[{providerName:'Google',providerType:'Google',userId:'123'}],...overrides};
    const token=Buffer.from(JSON.stringify(claims)).toString('base64url');
    const authorization='Bearer local.'+token+'.local',domainName='offline.test',rawPath=desktop?'/desktop':'/starter';
    const event={routeKey:'POST '+rawPath,rawPath,headers:{origin:env.ORIGIN,authorization},
      requestContext:{http:{method:'POST'},domainName,authorizer:{jwt:{claims}}},body:JSON.stringify(body)};
    if(desktop&&proof){
      const nonce=randomUUID(),time=String(now);
      const bytes=Buffer.from(JSON.stringify(['pd1',time,nonce,'POST',domainName,rawPath,'',authorization,event.body]));
      event.headers['x-prop-installation']=[pub,time,nonce,require('node:crypto').sign(null,bytes,privateKey).toString('base64url')].join('.');
    }
    const res=await handler(event);
    return {code:res.statusCode,...JSON.parse(res.body)};
  }
  const join={op:'join'},model=()=>({op:'model',provider:'propdragon-v1',kind:'potion',prompt:'golden vial',id:randomUUID()});
  assert.equal((await call(join,{email_verified:false})).code,403);
  assert.equal((await call(join,{aud:'desktop'})).code,403);
  // A valid origin reaches input validation but cannot supply its own role.
  const invalid={...join,role:'global-admin'};
  assert.equal((await call(invalid)).code,400);
  for(const [origin,expected] of [['https://propdragon.app',400],['https://propdragon.app.invalid',403],[null,403]]){
    assert.equal((await call(invalid,{},false,true,event=>out.handler({...event,headers:{...event.headers,origin}}))).code,expected);
  }
  assert.equal((await call(model())).code,403);
  const metrics={op:'cloudMetrics'};
  assert.equal((await call(metrics)).code,403);
  const {inviteKey}=require('../admission.cjs');
  const putMemberRow=(id,fields)=>db.send(new sdk.PutItemCommand({TableName:env.MEMBERS,Item:{id:{S:id},...fields}}));
  const invite=email=>putMemberRow(inviteKey(email),{invited:{BOOL:true}});
  const admissions=accepting=>putMemberRow('!admission',{accepting:{BOOL:accepting}});
  const paused={code:403,error:'invitation_required',admissionsPaused:true};
  const open={...paused,admissionsPaused:false};
  assert.deepEqual(await call(join),paused);
  await invite('LOCAL@example.test');
  assert.deepEqual(await call(join),paused); // Same reply with and without a reservation.
  await admissions(true);
  assert.deepEqual(await call(join,{email:'unlisted@example.test'}),open);
  const bug={op:'reportBug',id:randomUUID(),area:'Studio',message:'The cube froze while rotating.',blocked:true};
  assert.equal((await call(bug)).code,403);
  const member=await call(join);
  assert.equal((await call(bug)).code,503);
  await db.send(new sdk.PutItemCommand({TableName:env.CATALOG,Item:{
    pk:{S:'STARTER#BETA#CONFIG'},sk:{S:'feedback'},dsn:{S:'https://'+'a'.repeat(32)+'@o123.ingest.us.sentry.io/456'}}}));
  for(const invalid of [{email:'local@example.test'},{message:'email local@example.test'},{area:'private'}, {message:' '},{blocked:1}]){
    assert.equal((await call({...bug,...invalid})).code,400);
  }
  assert.equal((await call(bug,{aud:'desktop'},true,false)).code,403);
  assert.equal(reports.length,0);
  const ticket=await call(bug);
  assert.equal(ticket.code,200,JSON.stringify(ticket));
  assert.match(ticket.receipt,/^PD-[0-9A-F]{12}$/);
  assert.deepEqual(await call(bug),ticket);
  assert.equal((await call({...bug,blocked:false})).code,409);
  assert.equal(reports.length,1);
  assert.equal((await call({...bug,area:null},{aud:'desktop'},true)).code,200);
  assert.equal(reports.length,2);
  for(const [i,request] of reports.entries()){
    assert.equal(request.redirect,'error');
    assert.doesNotMatch(request.body,/example.test|Bearer|https:|username|user_id/);
    const [header,item,data]=request.body.trim().split('\n').map(JSON.parse);
    assert.equal(item.type,'feedback');
    assert.equal(header.event_id,data.event_id);
    assert.equal(data.tags.client,i?'Desktop':'Web');
    assert.equal(data.tags.area,i?undefined:'Studio');
    assert.equal(data.contexts.feedback.message,bug.message);
    const queued=(await db.send(new sdk.GetItemCommand({TableName:env.CATALOG,Key:{
      pk:{S:'STARTER#BETA#REPORTS'},sk:{S:data.event_id}}}))).Item;
    assert.equal(JSON.parse(queued.payload.S).receipt,data.tags.receipt);
    assert.equal(+queued.pilotExpiresAt.N,Math.floor(now/1000)+14*86400);
  }
  assert.equal((await call(join,{sub:randomUUID()})).code,403);
  await admissions(false);
  assert.equal((await call(join)).code,200);
  assert.equal((await call(model())).code,503);
  assert.equal(calls,0);
  assert.equal((await call({op:'workspace'})).code,200);
  assert.equal((await call({op:'community',action:'browse',page:0})).code,403);
  assert.equal(member.communityMode,'starters');
  env.GENERATION='yes';env.COMMUNITY_MODE='full';
  assert.equal((await call(join)).communityMode,'full');
  assert.equal((await call(metrics)).code,403);
  assert.equal((await call({...metrics,owner:true})).code,400);
  assert.equal((await call(metrics,{aud:'desktop'},true)).code,400);
  const seat={op:'betaInvite',action:'reserve',email:'Invite+one@example.test'};
  const gate={op:'betaInvite',action:'status'};
  const check={...seat,action:'check'},revoke={...seat,action:'revoke'};
  assert.equal((await call(gate)).code,403);
  assert.equal((await call(seat)).code,403);
  assert.equal((await call(seat,{aud:'desktop'},true)).code,400);
  assert.equal(member.code,200);assert.equal(member.folders,false);assert.equal(member.optedIn,false);
  assert.equal(member.email,undefined);
  const privateAccount=await call({op:'account'});
  assert.equal(privateAccount.email,'local@example.test');
  assert.equal(privateAccount.optedIn,false);
  assert.equal(member.usage.agent.remaining,60);assert.equal(member.usage.render.remaining,50);
  assert.equal((await call({op:'updates',enabled:true})).optedIn,true);
  assert.equal((await call(join)).optedIn,true);
  assert.equal((await call({op:'updates',enabled:false})).optedIn,false);
  assert.equal((await call({...model(),provider:undefined})).code,409);
  // Native sign-in has exactly the same pause, verified email and seat checks.
  const native={sub:randomUUID(),email:'native@example.test','cognito:username':'native@example.test',identities:undefined};
  assert.equal((await call(join,native)).code,403);
  await invite(native.email);
  assert.equal((await call(join,native)).code,403);
  const second={sub:randomUUID(),email:'other@example.test'};
  await invite(second.email);
  assert.equal((await call(join,second)).code,403);
  await admissions(true);
  assert.equal((await call(join,{...native,email_verified:false})).code,403);
  assert.equal((await call(join,native)).memberId,native.sub);
  assert.equal((await call(join,{sub:randomUUID(),email:native.email})).code,403);
  // Exercise both web calls and a later linked sign-in through the exact bundle.
  env.SIGN_IN='yes';
  const auth_time=Math.floor(now/1000);
  const proof=await call({op:'startLink'},{...native,auth_time});
  assert.equal(proof.member,native.sub);
  const nonce=require('node:crypto').createHash('sha256').update(proof.secret).digest('base64url');
  const extra={sub:randomUUID(),email:native.email,'cognito:username':'Google_987',
    identities:[{providerName:'Google',providerType:'Google',userId:'987'}],nonce,auth_time};
  const finish={op:'finishLink',member:native.sub,secret:proof.secret};
  assert.equal((await call(finish,extra)).linked,true);
  assert.equal((await call(finish,extra)).code,403);
  assert.equal((await call(join,{...extra,pd_member:native.sub,pd_username:native.email})).memberId,native.sub);
  env.SIGN_IN='no';
  assert.equal((await call(join,second)).code,200);
  const org=tag=>({sub:randomUUID(),email:'support+'+tag+'@aethercode.com',
    'cognito:username':'support+'+tag+'@aethercode.com',identities:undefined});
  assert.equal((await call(join,org('off'))).code,403);
  const allow=accepting=>putMemberRow('!admission',{accepting:{BOOL:accepting},allowAethercode:{BOOL:true}});
  await allow(false);
  assert.equal((await call(join,org('paused'))).code,403);
  await allow(true);
  for(const email of ['support@aethercode.com.invalid','support@sub.aethercode.com','support@fakeaethercode.com'])
    assert.equal((await call(join,{sub:randomUUID(),email})).code,403);
  assert.equal((await call(join,{...org('unverified'),email_verified:false})).code,403);
  await putMemberRow(inviteKey(org('revoked').email),{invited:{BOOL:false}});
  assert.equal((await call(join,org('revoked'))).code,403);
  for(const tag of ['tour','credits']){
    const alias=org(tag);
    assert.equal((await call(join,alias)).memberId,alias.sub);
    assert.equal((await call(join,org(tag))).code,403);
  }
  await admissions(true);
  await invite('race@example.test');
  const seatRace=await Promise.all([1,2].map(()=>call(join,{sub:randomUUID(),email:'race@example.test'})));
  assert.equal(seatRace.filter(r=>r.code===200).length,1);
  await admissions(false);
  {
  // These calls use the real CloudFormation bundle, independent identities,
  // signed Desktop requests, and no provider or asset services.
  const request=(action,data={})=>({op:'community',action,...data});
  const desktopCall=(action,data)=>call(request(action,data),{...second,aud:'desktop'},true);
  const webCall=(action,data)=>call(request(action,data));
  const consent='community-beta-1',publicBio={name:'Signal Pine',bio:'Making game assets',avatar:'leaf',consent};
  const browse={page:0},view=()=>desktopCall('browse',browse);
  assert.deepEqual((await view()).profiles,[]);
  assert.equal((await webCall('profile',{...publicBio,owner:sub})).code,400);
  assert.equal((await webCall('profile',publicBio)).code,200);
  assert.equal((await desktopCall('profile',{...publicBio,name:'Orbit'})).code,200);
  const me=(await webCall('browse',browse)).me;
  assert.ok(me&&me!==sub);
  assert.equal((await desktopCall('follow',{id:me,on:true})).code,200);
  assert.equal((await view()).profiles.find(x=>x.id===me).followers,1);
  const listing={title:'Beacon',model:{pack:1,finish:1,extra:2,offset:0},preview:'',parent:'',mode:'reuse',consent};
  assert.equal((await webCall('publish',{...listing,consent:''})).code,400);
  assert.equal((await webCall('publish',{...listing,model:{...listing.model,pack:350}})).code,400);
  const live=await webCall('publish',listing),id=live.id,version=live.version;
  assert.equal(live.code,200,JSON.stringify(live));
  env.COMMUNITY_MODE='catalog';
  assert.equal((await call(join)).communityMode,'catalog');
  assert.equal((await call({op:'workspace'},{...second,aud:'desktop'},true)).communityMode,'catalog');
  const limited=await view();
  assert.deepEqual(limited.items,[]);
  assert.deepEqual(limited.profiles,[]);
  assert.equal(limited.me,'');
  assert.equal(limited.downloads.remaining,5);
  assert.equal((await desktopCall('publish',listing)).code,403);
  assert.equal((await webCall('profile',publicBio)).code,403);
  assert.equal((await webCall('reuse',{id,version,consent})).code,403);
  env.COMMUNITY_MODE='full';
  const result=await view();
  assert.equal(result.items.length,1);
  assert.equal(JSON.stringify(result).includes(sub),false);
  assert.equal(JSON.stringify(result).includes('local@example.test'),false);
  assert.deepEqual(result.items[0].design,listing.model);
  assert.equal((await desktopCall('withdraw',{id})).code,403);
  assert.equal((await webCall('hide')).code,409);
  assert.equal((await webCall('like',{id,on:true})).code,403);
  for(const action of ['like','save','like'])assert.equal((await desktopCall(action,{id,on:true})).code,200);
  assert.equal((await view()).items[0].saved,true);
  const publicItem=(await webCall('browse',browse)).items[0];
  assert.equal(publicItem.saved,false);assert.equal(publicItem.likes,1);
  assert.equal((await desktopCall('reuse',{id,version:'0'.repeat(64),consent})).code,403);
  for(let i=0;i<2;i++)assert.deepEqual((await desktopCall('reuse',{id,version,consent})).model,listing.model);
  assert.equal((await view()).items[0].uses,1);
  const remix=await desktopCall('publish',{...listing,parent:id,model:{...listing.model,finish:2}});
  assert.equal(remix.code,200);assert.equal((await webCall('browse',browse)).items.find(x=>x.id===remix.id).parent,id);
  const look=await webCall('publish',{...listing,mode:'showcase'});
  assert.equal((await desktopCall('reuse',{id:look.id,version:look.version,consent})).code,403);
  const mesh=await desktopCall('publish',{...listing,preview:Buffer.alloc(51840).toString('base64'),model:{vertices:Buffer.alloc(81,3).toString('base64')}});
  assert.equal(mesh.pending,true);
  assert.equal((await webCall('browse',browse)).items.some(x=>x.id===mesh.id),false);
  assert.equal((await webCall('approve',{id:mesh.id})).code,403);
  assert.equal((await desktopCall('withdraw',{id:mesh.id})).code,200);
  assert.equal((await desktopCall('withdraw',{id:remix.id})).code,200);
  for(const action of ['like','save'])assert.equal((await desktopCall(action,{id,on:false})).code,200);
  assert.equal((await desktopCall('follow',{id:me,on:false})).code,200);
  for(const item of [id,look.id])assert.equal((await webCall('withdraw',{id:item})).code,200);
  assert.equal((await desktopCall('reuse',{id,version,consent})).code,404);
  assert.equal((await desktopCall('hide')).code,200);
  assert.equal((await webCall('hide')).code,200);
  assert.deepEqual((await view()).profiles,[]);
  const audio={version:sampleVersion,consent:'community-beta-1'};
  env.COMMUNITY_MODE='catalog';
  const sent=await desktopCall('resource',audio);
  assert.equal(sent.code,200,sent.error);
  assert.ok(sent.bytes===sample.toString('base64'));
  assert.equal((await webCall('resource',audio)).code,200);
  assert.equal((await webCall('resource',{...audio,id:'unsafe'})).code,400);
  assert.equal((await webCall('resource',{...audio,version:field[0].version})).code,404);
  brokenFile=true;
  assert.equal((await desktopCall('resource',audio)).code,503);
  brokenFile=false;
  const getAnimal=n=>desktopCall('wildlife',animals[n]);
  const remaining=async()=>(await view()).downloads.remaining;
  assert.equal(await remaining(),4); // member download counted once
  assert.equal((await webCall('browse',browse)).downloads.remaining,5);
  assert.equal((await desktopCall('wildlife',{...animals[0],plan:'Creator'})).code,400);
  assert.equal((await desktopCall('wildlife',{...animals[0],id:'../other'})).code,400);
  assert.equal((await webCall('wildlife',{...animals[1],version:animals[2].version})).code,404);
  brokenFile=true;
  assert.equal((await getAnimal(1)).code,503);
  assert.equal(await remaining(),4);
  brokenFile=false;
  const copy=await getAnimal(0);
  assert.equal(copy.code,200,copy.error);
  assert.equal(copy.bytes,objects.get('pilot/wildlife/v1/'+animals[0].version+'.glb').toString('base64'));
  assert.equal((await call(request('wildlife',animals[0]),second)).code,200);
  assert.equal(await remaining(),3);
  assert.ok((await view()).downloads.received.includes(animals[0].id+'#'+animals[0].version));
  assert.equal((await getAnimal(1)).code,200);
  assert.equal((await getAnimal(2)).code,200);
  const race=await Promise.all([getAnimal(3),getAnimal(4)]);
  assert.equal(race.filter(x=>x.code===200).length,1);
  assert.equal(await remaining(),0);
  assert.equal((await getAnimal(5)).code,429);
  assert.equal((await getAnimal(1)).code,200);
  env.COMMUNITY_MODE='full';
  const setPlan=async plan=>db.send(new sdk.UpdateItemCommand({TableName:env.MEMBERS,Key:{id:{S:second.sub}},
    UpdateExpression:'SET #p=:p',ExpressionAttributeNames:{'#p':'plan'},ExpressionAttributeValues:{':p':{S:plan}}}));
  for(const [n,plan] of ['Creator','Workshop','Studio'].entries()){
    await setPlan(plan);
    assert.equal(await remaining(),null);
    assert.equal((await getAnimal(5+n)).code,200);
  }
  await setPlan('Community');
  assert.equal((await getAnimal(5)).code,200);
  const originalNow=now;now+=32*86400000;
  assert.equal(await remaining(),5);
  assert.equal((await getAnimal(8)).code,200);
  assert.equal(await remaining(),4);
  now=originalNow;
  }
  const profile={displayName:'Scott',avatar:'leaf',studioName:'Studio',role:'Designer',experience:'New',bio:'Building my first game'};
  assert.deepEqual((await call({op:'saveCreator',data:profile})).creator,profile);
  assert.deepEqual((await call({op:'workspace'},{aud:'desktop'},true)).creator,profile);
  assert.equal((await call({op:'workspace'},second)).creator.displayName,'');
  assert.equal((await call({op:'saveCreator',data:{...profile,plan:'Studio'}})).code,400);
  const edit={op:'saveProject',key:'workshop',rev:'',data:{name:'Game',genre:'RPG',directions:'Walk',platform:'PC',description:'A game'}};
  assert.equal((await call(edit)).projects[0].name,'Game');
  assert.equal((await call(edit)).code,409);
  assert.equal((await call({op:'workspace'},second)).projects.length,0);
  const recipe={v:1,mode:'rpg',theme:'snow',speed:4,count:4,seconds:45,seed:89,fits:0};
  const make={...edit,key:'pd-'+randomUUID(),data:{...edit.data,foundation:recipe}};
  assert.equal((await call({...make,data:{...make.data,foundation:{...recipe,script:'forbidden'}}})).code,400);
  const saved=(await call(make)).projects[0];
  assert.deepEqual((await call({op:'workspace'},{aud:'desktop'},true)).projects[0].foundation,recipe);
  assert.deepEqual((await call({...edit,key:make.key,rev:saved.rev})).projects[0].foundation,recipe);
  assert.equal((await call(make)).code,409);
  assert.equal((await call({op:'workspace'},second)).projects.length,0);
  const kits=await call({op:'kits'},{aud:'desktop'},true);
  assert.deepEqual(kits.kits.map(k=>k.recipe),[recipe]);
  assert.deepEqual((await call({op:'kits'},second)).kits,[]);
  const previous=fitted('lantern',palette);
  await db.send(new sdk.PutItemCommand({TableName:env.CATALOG,Item:{pk:{S:'HOSTED#'+sub},sk:{S:'SETTLED1'},counters:{S:'{}'},revision:{S:randomUUID()},lastModel:{S:JSON.stringify(previous)}}}));
  const library={op:'library'},old=(await call(library)).items[0];
  const getOld={op:'creation',key:old.key};
  assert.equal((await call({op:'workspace'})).creationSync,1);
  const assignOld={op:'assignCreation',project:make.key,key:old.key};
  assert.equal((await call(assignOld,second)).code,404);
  assert.equal((await call(assignOld)).code,200);
  assert.equal((await call(assignOld)).code,200);
  assert.equal((await call({...library,project:'unassigned'})).items.length,0);
  assert.equal((await call({...library,project:make.key})).items[0].project,make.key);
  assert.equal((await call(getOld)).bytes,glb(previous).toString('base64'));
  const desk={aud:'desktop'};
  const history={op:'history',key:old.key};
  assert.deepEqual((await call(history)).rows.map(x=>x.version),[1]);
  const parts=structuredClone(previous.parts);
  parts[0][1]='22cc99';parts[0][2]=1;
  const editV={op:'revise',key:old.key,base:1,parts,note:'Mint finish'};
  assert.equal((await call(editV,second)).code,404);
  assert.equal((await call(history,second)).code,404);
  assert.equal((await call({...editV,member:sub})).code,400);
  assert.equal((await call({...editV,parts:[]})).code,400);
  assert.equal((await call({...editV,parts:parts.map(a=>[...a.slice(0,7),100])})).code,400);
  assert.equal((await call({...editV,parts:previous.parts})).code,400);
  assert.equal((await call(editV,desk,true,false)).code,403);
  const v2=await call(editV,desk,true);
  assert.equal(v2.code,200);
  assert.equal(v2.revision.surface,'Desktop');
  assert.equal(v2.revision.version,2);
  assert.equal((await call(getOld)).bytes,glb({...previous,parts}).toString('base64'));
  assert.equal((await call({op:'restore'})).bytes,v2.bytes);
  assert.equal((await call(editV)).code,409);
  // A version download is read-only, including after a later restore.
  assert.equal((await call({...history,target:1})).bytes,glb(previous).toString('base64'));
  assert.equal((await call({...history,target:2},second)).code,404);
  assert.equal((await call({...history,target:0})).code,400);
  assert.equal((await call({...history,target:1,after:1})).code,400);
  assert.equal((await call({...history,target:3})).code,404);
  const revert={op:'rollback',key:old.key,base:2,target:1};
  assert.equal((await call(revert,second)).code,404);
  const duel=await Promise.all([call(revert),call(revert,desk,true)]);
  assert.deepEqual(duel.map(x=>x.code).sort(),[200,409]);
  assert.equal((await call(getOld,desk,true)).bytes,glb(previous).toString('base64'));
  assert.equal((await call({...history,target:2})).bytes,v2.bytes);
  assert.deepEqual((await call(history)).rows.map(x=>x.version),[3,2,1]);
  assert.equal(calls,0);
  const first={...model(),project:make.key};
  assert.equal((await call({...first,project:'pd-'+randomUUID()})).code,404);
  const concurrent=await Promise.all([call(first),call(first)]);
  assert.deepEqual(concurrent.map(r=>r.code).sort(),[200,429]);
  const success=concurrent.find(r=>r.code===200);
  const replay=await call(first);
  assert.equal(replay.bytes,success.bytes);
  assert.deepEqual(success.spent,{agent:4,render:5});
  assert.deepEqual(replay.spent,success.spent);
  assert.deepEqual(replay.usage.activity,success.usage.activity);
  const page=await call(library,{aud:'desktop'},true);
  assert.equal(page.items.length,2);
  assert.equal((await call({...library,project:make.key})).items.length,2);
  assert.equal(success.key,page.items[0].key);
  assert.equal(page.items[0].version,1);
  assert.equal(success.revision.version,1);
  assert.deepEqual((await call(history,desk,true)).rows.map(x=>x.version),[3,2,1]);
  for(let base=3;base<24;base++){
    assert.equal((await call({...revert,base,target:base%2?2:1})).revision.version,base+1);
  }
  const newer=await call(history),earlier=await call({...history,before:newer.before});
  assert.deepEqual([...newer.rows,...earlier.rows].map(x=>x.version),Array.from({length:24},(_,i)=>24-i));
  assert.equal((await call({...revert,base:24})).revision.version,25);
  const change={...editV,key:success.key,parts:structuredClone(success.revision.parts)};
  change.parts[0][1]='22cc99';
  assert.equal((await call(change)).revision.surface,'Web');
  assert.equal((await call({op:'restore'})).revision.version,2);
  assert.equal((await call({...revert,key:success.key},desk,true)).revision.version,3);
  assert.equal((await call({op:'creation',key:page.items[0].key},{aud:'desktop'},true)).bytes,success.bytes);
  assert.equal((await call(getOld,{aud:'desktop'},true)).bytes,glb(previous).toString('base64'));
  assert.equal((await call(getOld,second)).code,404);
  assert.equal((await call(library,second)).items.length,0);
  assert.equal((await call({...library,member:sub},second)).code,400);
  assert.equal((await call(library,{aud:'desktop'},true,false)).code,403);
  assert.equal(calls,1);
  const pieces=[Buffer.alloc(262144,37).toString('base64'),'cmln'];
  const upload={op:'putPieces',key:success.key,pieces};
  const {hashes}=await call(upload,desk,true);
  assert.equal(hashes.length,2);
  assert.deepEqual((await call(upload)).hashes,hashes);
  const get={op:'getPieces',key:success.key,pieces:hashes};
  assert.deepEqual((await call(get)).pieces,pieces);
  assert.equal((await call(get,second)).code,404);
  assert.equal((await call({...upload,pieces:['!!!']})).code,400);
  const work={bytes:262147,hashes,counts:[1,1,1,1,2]};
  const save={...change,parts:success.revision.parts,base:3,work};
  assert.equal((await call({...save,work:{...work,bytes:262148}})).code,404);
  assert.equal((await call({...save,work:{...work,hashes:[hashes[0],'0'.repeat(64)]}})).code,404);
  assert.deepEqual((await call(save,desk,true)).revision.work,work);
  assert.equal((await call(save)).code,409);
  assert.deepEqual((await call({...change,base:4})).revision.work,work);
  assert.equal((await call({...revert,key:success.key,base:5})).revision.work,undefined);
  assert.deepEqual((await call({...revert,key:success.key,base:6,target:4})).revision.work,work);
  assert.equal(calls,1);
  assert.equal((await call(library)).items.find(item=>item.key===success.key).version,7);
  const watch={op:'history',key:success.key,after:7};
  assert.deepEqual((await call(watch)).rows,[]);
  const checkpoint={...save,base:7,note:'Before export',checkpoint:true};
  assert.equal((await call({...checkpoint,checkpoint:'true'})).code,400);
  assert.equal((await call(checkpoint,desk,true)).revision.version,8);
  const [latest]=(await call(watch)).rows;
  assert.equal(latest.checkpoint,true);
  assert.deepEqual(latest.work,work);
  assert.equal((await call(checkpoint)).code,409);
  assert.equal((await call(watch,second)).code,404);
  assert.equal(calls,1);
  const Key={pk:{S:'STARTER#GLOBAL'},sk:{S:'AI-PILOT'}};
  const spent=async()=>Number((await db.send(new sdk.GetItemCommand({TableName:env.CATALOG,Key}))).Item.committedMicros.N);
  assert.equal(await spent(),1800);
  assert.equal(models[0],'gpt-6.3-astra');
  assert.equal(success.usage.render.remaining,45);
  assert.deepEqual(success.usage.activity,[{day:success.usage.asOf,agent:4,bonus:0,render:5}]);
  now+=4000;broken=true;
  const rejected=await call(model());
  assert.equal(rejected.code,422);
  assert.equal(rejected.noCharge,true);
  assert.equal(rejected.spent,undefined);
  assert.deepEqual((await call({op:'account'})).usage.activity,success.usage.activity);
  broken=false;now+=4000;
  const chat=await call({...model(),op:'chat',kind:'custom'});
  assert.equal(chat.usage.agent.remaining,54);
  assert.equal((await call({op:'restore'})).bytes,success.bytes);
  assert.equal(models.at(-1),'gpt-6.2-sol');
  const agent={op:'agent',id:randomUUID(),prompt:'Test',instructions:'Answer',images:[],task:'review'};
  const auth={aud:'desktop'};
  assert.equal((await call(agent,auth,true,false)).code,403);
  assert.equal((await call(agent,{},true)).code,403);
  assert.equal((await call(agent,auth)).code,403);
  assert.equal((await call({...agent,agent:0},auth,true)).code,400);
  const desktop=await call(agent,auth,true);
  assert.equal(desktop.code,200);
  assert.equal(desktop.usage.agent.remaining,51);
  assert.equal(desktop.usage.render.remaining,45);
  assert.equal((await call({op:'account'})).usage.agent.remaining,51);
  assert.equal((await call(agent,auth,true)).code,409);
  assert.deepEqual((await call({op:'account'})).usage.activity,[{day:desktop.usage.asOf,agent:9,bonus:0,render:5}]);
  const deep=await call({...model(),op:'chat',kind:'deep'});
  assert.equal(deep.usage.agent.remaining,47);
  assert.equal(models.at(-1),'gpt-6.3-astra');
  const batch={op:'organize',id:randomUUID(),summary:'Puzzle, jump',items:['glb lantern.glb']};
  const result=await call(batch,auth,true);
  assert.deepEqual(result.tags,[['Prop','Lantern']]);
  assert.deepEqual(result.categories,['Props']);
  assert.equal(result.usage.agent.remaining,46);
  assert.equal(models.at(-1),'gpt-6-luna');
  const replayedBatch=await call(batch,auth,true);
  assert.equal(replayedBatch.usage.agent.remaining,46);
  assert.deepEqual(replayedBatch.categories,result.categories);
  assert.equal((await call({...batch,items:new Array(25).fill('test')})).code,400);
  const tune={op:'tune',request:'Dusk, faster, use a rover and tower',recipe,id:randomUUID()};
  assert.equal((await call({...tune,recipe:{...recipe,speed:10}})).code,400);
  const adjusted=await call(tune,auth,true);
  assert.equal(adjusted.workspace,true);
  assert.deepEqual(adjusted.recipe,{...recipe,theme:'dusk',speed:6,fits:3});
  assert.equal(adjusted.usage.agent.remaining,44);
  assert.equal((await call(tune)).usage.agent.remaining,44);
  const before=await spent();
  broken='lost';
  assert.equal((await call(model())).code,422);
  assert.ok(await spent()>before+80000);
  broken=false;
  for(let i=0;i<9;i++){now+=4000;assert.equal((await call(model())).code,200);}
  now+=4000;
  assert.equal((await call(model())).code,429);
  const concept={...model(),op:'concept'};
  assert.equal((await call({...concept,provider:undefined},second)).code,409);
  const sheet=await call(concept,second);
  assert.ok(sheet.workspace&&sheet.reference.parts.length&&!sheet.bytes);
  assert.equal(sheet.usage.render.remaining,45);
  assert.deepEqual(sheet.usage.activity,[{day:sheet.usage.asOf,agent:4,bonus:0,render:5}]);
  const review={op:'reference',key:sheet.key};
  assert.deepEqual((await call(review,{...second,aud:'desktop'},true)).reference,sheet.reference);
  assert.equal((await call(review)).code,404);
  assert.equal((await call(concept,second)).key,sheet.key);
  assert.ok((await call({...review,op:'creation'},second)).bytes);
  const pk=make.key,secondProject=(await call(make,second)).projects[0];
  const another={...make,key:'pd-'+randomUUID()};
  const secondSave=await call(another,{...second,aud:'desktop'},true);
  assert.equal(secondSave.code,200);
  assert.equal(secondSave.limit,2);
  assert.equal(secondSave.projects.length,2);
  assert.deepEqual(secondSave.projects.find(p=>p.key===pk),secondProject);
  const third={...make,key:'pd-'+randomUUID()};
  assert.equal((await call(third,second)).code,409);
  assert.deepEqual((await call({op:'workspace'},second)).projects,secondSave.projects);
  const switchPlan=plan=>db.send(new sdk.UpdateItemCommand({TableName:env.MEMBERS,Key:{id:{S:second.sub}},UpdateExpression:'SET #p=:p',ExpressionAttributeNames:{'#p':'plan'},ExpressionAttributeValues:{':p':{S:plan}}}));
  await switchPlan('Creator');
  assert.equal((await call(third,second)).code,200);
  await switchPlan('Community');
  const downgraded=(await call({op:'workspace'},second)).projects;
  assert.equal(downgraded.length,3);
  const revision=downgraded.find(p=>p.key===another.key).rev;
  const updated=await call({...another,rev:revision,data:{...another.data,name:'Kept after downgrade'}},second);
  assert.equal(updated.code,200);
  assert.equal(updated.projects.find(p=>p.key===another.key).name,'Kept after downgrade');
  const assign={op:'assignCreation',project:pk,key:sheet.key};
  assert.equal((await call(assign,{...second,aud:'desktop'},true)).code,200);
  assert.equal((await call({...assign,project:another.key},second)).code,409);
  assert.equal((await call({...library,project:another.key},second)).items.length,0);
  assert.equal((await call({...review,project:another.key},second)).code,404);
  assert.equal((await call({...review,op:'creation',project:pk},second)).code,200);
  assert.equal((await call({...another,key:'pd-'+randomUUID()},second)).code,409);
  const sync=(action,payload={},desktop=false)=>call({op:'projectSync',key:pk,action,...payload},
    desktop?{...second,aud:'desktop'}:second,desktop);
  const link={op:'projectSync',action:'linkFolder',key:pk,id:randomUUID()};
  assert.equal((await call(link,second)).code,403);
  const discussion={...model(),op:'projectChat',kind:'custom',key:pk};
  assert.equal((await call(discussion,second)).code,400);
  assert.equal((await call({...discussion,key:'pd-'+randomUUID()},{aud:'desktop'},true)).code,404);
  assert.equal((await call({...discussion,instructions:'untrusted'},{...second,aud:'desktop'},true)).code,400);
  now+=4000;
  const answer=await call(discussion,{...second,aud:'desktop'},true);
  assert.ok(answer.workspace&&answer.answer,JSON.stringify(answer));
  const hash=require('node:crypto').createHash('sha256').update(file).digest('hex');
  const entry={id:randomUUID(),kind:'model',source:'game',name:'Test',tags:['Tool'],uses:2,review:'keep',note:'',size:file.length};
  const v1={entry,base:0,nonce:randomUUID()};
  assert.equal((await sync('commit',{changes:[{...v1,entry:{...entry,path:'local'}}]})).code,400);
  assert.equal((await sync('commit',{changes:[v1]},true)).entries[0].version,1);
  const firstPage=await sync('list',{since:'',after:''});
  assert.equal(firstPage.entries[0].file,undefined);
  assert.equal((await sync('list',{since:firstPage.revision,after:''})).unchanged,true);
  const v2sync={entry:{...entry,file:{size:file.length,name:'test.glb',parts:[hash]}},base:1,nonce:randomUUID()};
  assert.equal((await sync('commit',{changes:[v2sync]})).code,409);
  assert.equal((await sync('put',{hash,bytes:'AAAA'})).code,400);
  assert.ok((await sync('put',{hash,bytes:file.toString('base64')},true)).stored);
  assert.equal((await sync('commit',{changes:[v2sync]})).entries[0].version,2);
  assert.equal((await sync('commit',{changes:[v2sync]})).entries[0].version,2);
  assert.equal((await sync('commit',{changes:[v1]})).conflict.version,2);
  assert.equal((await sync('get',{hash})).bytes,file.toString('base64'));
  assert.equal((await call({op:'projectSync',action:'get',key:pk,hash})).code,404);
  assert.deepEqual((await sync('history',{id:entry.id,before:0},true)).entries.map(x=>x.version),[2,1]);
  assert.equal(privateObjects.size,1);
  await require('./recovery.fixture.cjs')({db,sdk,env,call,sub,second,pk,entry,file,hash,privateObjects,
    invoke:(config,store)=>{
      const isolated={};
      const loader=name=>name.endsWith('client-s3')?{...s3,S3Client:class{
        async send(cmd){
          const {Bucket,Key}=cmd.input;
          assert.equal(Bucket,config.PROJECT_BUCKET);
          if(cmd instanceof s3.DeleteObjectCommand)return store.delete(Key);
          assert.ok(cmd instanceof s3.GetObjectCommand);
          return {Body:{transformToByteArray:()=>store.get(Key)}};
        }
        destroy(){}
      }}:local(name);
      new Function('exports','require','process','Date','fetch',fixtureBundle)(isolated,loader,{env:config},Clock,()=>assert.fail('No providers in recovery'));
      return (body,actor)=>call(body,actor,false,true,isolated.handler);
    }});

  const generate=(type,sources,fields)=>({op:'generateArt',key:pk,id:randomUUID(),type,sources,...fields});
  const run=async request=>{
   const queued=await call(request,second);
   assert.equal(queued.item?.status,'queued',JSON.stringify(queued));
   const event=queue.shift();
   assert.ok(event);
   await out.handler(event);await out.handler(event);
   const data=await call({op:'artwork',key:pk,id:request.id},{...second,aud:'desktop'},true);
   assert.equal(data.item?.status,'ready',JSON.stringify(await call({op:'gallery',key:pk},second)));
   const receipt=data.item.render;
   if(data.item.type==='review')assert.equal(receipt,undefined);
   else {
    const bytes=data.image?Buffer.from(data.image,'base64'):Buffer.from(JSON.stringify(data.result));
    assert.equal(receipt.visibility,'private');
    assert.equal(receipt.sha256,require('node:crypto').createHash('sha256').update(bytes).digest('hex'));
    assert.equal(receipt.bytes,bytes.length);
    assert.ok(receipt.providerModel);
   }
   return data;
  };
  const image=generate('image',[],{prompt:'Signal beacon with three fins'});
  assert.equal((await run(image)).image,jpeg);
  assert.equal((await call(image,second)).item.status,'ready');
  const alt=generate('image',[image.id],{prompt:'Give it a wider base'});
  await run(alt);
  assert.equal((await call({op:'artwork',key:pk,id:image.id})).code,404);
  assert.equal((await call({op:'artwork',key:another.key,id:image.id},second)).code,404);
  const mesh=generate('mesh',[alt.id]);
  assert.equal((await call(mesh,second)).code,409);
  const plugin=(action,fields={})=>({op:'meshy',action,...fields});
  const source={id:alt.id,key:pk};
  const start=await call(plugin('begin'),second);
  assert.equal(start.code,200);
  assert.ok(require('../../desktop/host.cjs').sourceLink(start.url));
  assert.equal((await call(plugin('finish',{state:start.state}))).code,409);
  const callback={routeKey:'POST /meshy-return',headers:{origin:'https://propdragon.app'},body:JSON.stringify({state:start.state,code:'test'})};
  const metadata=require('../../preview/meshy-client.json');
  const query=new URL(start.url).searchParams;
  assert.equal(query.get('client_id'),metadata.client_id);
  assert.deepEqual([query.get('redirect_uri')],metadata.redirect_uris);
  assert.equal((await out.handler({...callback,headers:{origin:'https://propdragon.aethercode.com'}})).statusCode,400);
  assert.equal((await out.handler(callback)).statusCode,200);
  assert.equal((await out.handler(callback)).statusCode,409);
  assert.equal((await call(plugin('finish',{state:start.state}),second)).connected,true);
  assert.equal((await call(plugin('state'))).connected,false);
  assert.equal((await call(plugin('quote',source),second)).code,409);
  await call({op:'approveArt',id:alt.id,key:pk},second);
  const short=await call(plugin('quote',source),second);
  assert.match(short.reason,/Insufficient Meshy credits/);
  assert.equal((await call(plugin('build',{...source,request:randomUUID(),credits:20,connection:short.connection}),second)).code,409);
  meshyBalance=30;
  const q=await call(plugin('quote',source),{...second,aud:'desktop'},true);
  assert.equal(q.credits,20,JSON.stringify(q));
  const confirmed={...source,request:randomUUID(),credits:20,connection:q.connection};
  assert.equal((await call(plugin('build',{...confirmed,credits:19}),second)).code,409);
  assert.equal((await call(plugin('build',{...confirmed,url:'https://example.com'}),second)).code,400);
  assert.ok(!tools.includes('create_upload'));
  assert.equal((await call(plugin('build',confirmed),second)).code,409);
  assert.equal(buildRequests.length,1);
  const pendingQuote=await call(plugin('quote',source),second);
  assert.equal(pendingQuote.balance,10);
  assert.equal(pendingQuote.reason,'');
  async function reconnect(email){
    assert.equal((await call(plugin('disconnect'),second)).connected,false);
    meshyEmail=email;
    const {state}=await call(plugin('begin'),second);
    assert.equal((await out.handler({...callback,body:JSON.stringify({state,code:'test'})})).statusCode,200);
    assert.equal((await call(plugin('finish',{state}),second)).connected,true);
    return call(plugin('quote',source),second);
  }
  const otherQuote=await reconnect('other@example.test');
  assert.match(otherQuote.reason,/original Meshy account/);
  assert.equal((await call(plugin('build',{...confirmed,connection:otherQuote.connection}),second)).code,409);
  const ownQuote=await reconnect('artist@example.test');
  assert.equal(ownQuote.reason,'');
  assert.equal(ownQuote.job.request,confirmed.request);
  assert.equal(ownQuote.job.binding,undefined);
  assert.notEqual(ownQuote.connection,q.connection);
  assert.equal((await call(plugin('build',confirmed),second)).code,409);
  confirmed.connection=ownQuote.connection;
  assert.equal((await call(plugin('build',{...confirmed,request:randomUUID()}),second)).code,409);
  assert.equal(buildRequests.length,1);
  const submission=await call(plugin('build',confirmed),second);
  assert.equal(submission.job?.task,'example',JSON.stringify(submission));
  assert.equal((await call(plugin('build',confirmed),second)).job.task,'example');
  assert.equal(tools.filter(t=>t==='create_upload').length,1);
  assert.equal(buildRequests.length,2);
  assert.equal(meshyBalance,10);
  assert.equal(buildRequests[0].request_id,confirmed.request);
  assert.deepEqual(buildRequests[0],buildRequests[1]);
  assert.equal((await call(plugin('status',source),second)).job.status,'SUCCEEDED');
  assert.equal((await call(plugin('download',source),second)).ready,true);
  assert.equal((await call(plugin('chunk',{...source,part:0}),second)).bytes,file.toString('base64'));
  assert.equal((await call(plugin('disconnect'),second)).connected,false);
  assert.equal((await call(plugin('chunk',{...source,part:0}),second)).code,409);
  // Drop first invoke, redeliver the claim, lose one provider poll, then
  // resume on a new scheduled event after the old worker timeout.
  assert.equal((await call({...mesh,maximum:'yes'},second)).code,400);
  const maximum={...mesh,maximum:true};
  assert.equal((await call(maximum,second)).item.status,'queued');
  assert.ok(queue.shift());
  const tick=async()=>{
    await out.handler({studioTick:true});
    const event=queue.shift();
    assert.ok(event);
    await out.handler(event);
    await out.handler(event);
    const status=await call({op:'gallery',key:pk},second);
    assert.ok(!JSON.stringify(status).includes('resp_local'));
    return status.items.find(i=>i.id===mesh.id);
  };
  now+=62000;
  assert.equal((await tick()).progress,'Queued at OpenAI');
  now+=60000;assert.equal((await tick()).progress,'Reconnecting');
  now+=60000;assert.equal((await tick()).progress,'Generating');
  now+=600000;assert.equal((await tick()).status,'ready');
  assert.equal(submits,1);assert.equal(polls,3);
  const cohort=(await db.send(new sdk.GetItemCommand({TableName:env.CATALOG,
    Key:{pk:{S:'STARTER#GLOBAL'},sk:{S:'COST#mesh · max'}}}))).Item;
  assert.deepEqual([cohort.measuredJobs.N,cohort.measuredInput.N,cohort.measuredOutput.N,cohort.measuredReasoning.N,cohort.measuredMicros.N],
    ['1','100','20','7','1800']);
  assert.equal((await call(maximum,second)).item.render.content,'sculpture');
  await out.handler({studioTick:true});await out.handler({studioTick:true});
  assert.equal(deletes,1);assert.equal(queue.length,0);
  assert.deepEqual((await call({op:'artwork',key:pk,id:mesh.id},second)).result,loft);
  // After a lost POST the provider may be charging. Retain the pilot hold,
  // do not debit the creator, and never replay that paid request.
  const lost={...maximum,id:randomUUID()};
  const startBalance=(await call(join,second)).usage,priorSpend=await spent();
  assert.equal((await call(lost,second)).item.status,'queued');
  broken='uncertain';
  const lostEvent=queue.shift();
  await out.handler(lostEvent);await out.handler(lostEvent);
  broken=false;
  assert.equal((await call(lost,second)).item.status,'failed');
  assert.equal(submits,2);
  assert.deepEqual((await call(join,second)).usage,startBalance);
  assert.ok(await spent()>priorSpend);
  await out.handler({studioTick:true});assert.equal(queue.length,0);
  await run(generate('review',[mesh.id],{render:'data:image/jpeg;base64,/9j/AAAA'}));
  const render='data:image/jpeg;base64,/9j/AAAA';
  const ref=generate('refine',[mesh.id],{weathered:true,render});
  assert.equal((await call({...ref,key:another.key},second)).code,400);
  assert.equal((await call({...ref,render:'no'},second)).code,400);
  assert.equal((await call(generate('judge',[mesh.id],{render}),second)).code,409);
  const candidate=await run(ref);
  assert.equal(candidate.item.parent,mesh.id);assert.equal(candidate.item.sources[0],alt.id);
  assert.equal(candidate.item.weathered,true);assert.equal(candidate.result.surfaces[0].sections[1][3],.54);
  assert.equal((await call(ref,second)).item.status,'ready');
  assert.deepEqual((await call({op:'artwork',key:pk,id:mesh.id},second)).result,loft);
  const vote=generate('judge',[ref.id],{render,reverse:render.replace('AAAA','BBBB')});
  assert.equal((await call({...vote,reverse:'broken'},second)).code,400);
  assert.equal((await call({...vote,maximum:true},second)).code,400);
  const judged=(await run(vote)).result;
  assert.equal(judged.winner,'revision');
  assert.equal(judged.split,false);
  assert.equal(judged.reviews.length,2);
  assert.equal((await call({...ref,id:randomUUID(),feedback:vote.id},second)).code,400);
  const again=generate('refine',[ref.id],{weathered:true,render,feedback:vote.id});
  assert.equal((await run(again)).result.surfaces[0].sections[1][3],.5832);
  const del={op:'deleteProject',key:pk,rev:secondProject.rev};
  assert.equal((await call(del)).code,409);
  const credits=(await call(join,second)).usage.render.remaining;
  assert.equal(credits,5);
  assert.equal((await call(del,second)).projects.length,2);
  assert.equal((await call({...library,project:'unassigned'},second)).items[0].key,sheet.key);
  assert.equal((await call({...assign,project:another.key},second)).code,200);
  assert.equal(privateObjects.size,0);
  assert.equal((await sync('commit',{changes:[v1]})).code,404);
  assert.equal((await call({op:'gallery',key:pk},second)).code,404);
  assert.equal((await call(make,second)).code,409);
  assert.ok((await call({op:'workspace'},second)).deleted.includes(pk));
  const data=await db.send(new sdk.QueryCommand({TableName:env.CATALOG,KeyConditionExpression:'pk=:p',ExpressionAttributeValues:{':p':{S:'HOSTED#'+second.sub}},ProjectionExpression:'sk'}));
  assert.ok(!data.Items.some(x=>x.sk.S.includes(pk)&&!x.sk.S.startsWith('DELETED#')));
  for(const [plan,cap] of [['Creator',10],['Workshop',30],['Studio',null],['Community',2]]){
    await db.send(new sdk.UpdateItemCommand({TableName:env.MEMBERS,Key:{id:{S:second.sub}},UpdateExpression:'SET #p=:p',ExpressionAttributeNames:{'#p':'plan'},ExpressionAttributeValues:{':p':{S:plan}}}));
    assert.equal((await call({op:'workspace'},second)).limit,cap);
  }
  assert.equal((await call({...make,key:'pd-'+randomUUID()},second)).code,409);
  assert.equal((await call(join,second)).usage.render.remaining,credits);
  assert.ok((await call({op:'kits'},second)).kits.every(k=>k.project!==pk));
  assert.equal((await call({...review,op:'creation'},second)).code,200);
  await db.send(new sdk.UpdateItemCommand({TableName:env.MEMBERS,Key:{id:{S:sub}},UpdateExpression:'SET #r=:v',
    ExpressionAttributeNames:{'#r':'role'},ExpressionAttributeValues:{':v':{S:'global-admin'}}}));
  assert.equal((await call(metrics)).code,403);
  assert.equal((await call(seat)).code,403);
  await db.send(new sdk.PutItemCommand({TableName:env.MEMBERS,Item:{id:{S:'!owner'},memberId:{S:sub}}}));
  assert.equal((await call({op:'account'})).usage.owner,true);
  await admissions(false);
  assert.equal((await call(gate)).accepting,false);
  for(const invalid of [{...seat,action:'resume'},{...seat,owner:true},{...seat,email:'local@example.test'},
    {...seat,email:'one@example.test,other@example.test'},{...seat,email:'a@b.test\r\nBcc:another@b.test'}])
    assert.equal((await call(invalid)).code,400);
  assert.equal((await call(check)).state,'available');
  assert.equal((await call(seat)).state,'reserved');
  assert.equal((await call(seat)).code,409);
  const guest={email:seat.email.toLowerCase(),sub:randomUUID()};
  assert.deepEqual(await call(join,guest),paused);
  assert.equal((await call({...check,email:guest.email})).state,'reserved');
  assert.equal((await call(revoke)).state,'available');
  assert.deepEqual(await call(join,guest),paused);
  await admissions(true);
  assert.deepEqual(await call(join,guest),open);
  assert.equal((await call(seat)).state,'reserved');
  assert.equal((await call(join,guest)).code,200);
  assert.equal((await call(check)).state,'claimed');
  assert.equal((await call(revoke)).code,409);
  assert.equal((await call(seat)).code,409);
  assert.equal((await call(seat,guest)).code,403);
  await admissions(false);
  assert.equal((await call(link)).linked,true);
  const linked=(await call({op:'workspace'},auth,true)).projects.find(p=>p.key===pk);
  assert.equal(linked.folder,link.id);
  assert.equal((await call({...link,id:randomUUID()})).code,409);
  assert.equal((await call({...make,rev:linked.rev})).projects[0].folder,link.id);
  const report=await call(metrics);
  assert.equal(report.code,200);
  assert.equal(report.committed,await spent());
  assert.equal(report.limit,25_000_000);
  assert.ok(report.attempts>=26&&report.tasks.some(t=>t.task==='model'&&t.completed>0));
  assert.ok(report.tasks.some(t=>t.task==='refine · high'&&t.completed===2));
  assert.ok(report.tasks.some(t=>t.task==='comparison · high'&&t.completed===2));
  assert.ok(report.tasks.some(t=>t.task==='mesh · max'&&t.completed===1&&t.attempts===2));
  const measured=(await db.send(new sdk.GetItemCommand({TableName:env.CATALOG,
    Key:{pk:{S:'STARTER#GLOBAL'},sk:{S:'COST#mesh · max'}}}))).Item;
  assert.equal(measured.measuredJobs.N,'1');
  assert.equal(measured.measuredMicros.N,'1800');
  assert.ok(report.tasks.every(t=>Object.keys(t).sort().join(',')==='attempts,committed,completed,input,output,task'));
  assert.equal((await call(metrics,second)).code,403);
  assert.equal((await call(metrics,{aud:'desktop'},true)).code,400);
  await db.send(new sdk.PutItemCommand({TableName:env.CATALOG,Item:{...Key,committedMicros:{N:String(report.limit)}}}));
  assert.equal((await call({...model(),op:'chat',kind:'custom'})).code,429);
  assert.equal(calls,28);
  await db.send(new sdk.UpdateItemCommand({TableName:env.MEMBERS,Key:{id:{S:sub}},UpdateExpression:'SET #s=:v',
    ExpressionAttributeNames:{'#s':'status'},ExpressionAttributeValues:{':v':{S:'suspended'}}}));
  assert.equal((await call(join)).code,403);
  assert.equal((await call({op:'restore'})).code,403);
  assert.equal((await call(metrics)).code,403);
  db.destroy();
});

test('review edits use bounded per-part data and preserve their source',()=>{
  const {applyRevision,verdict}=require('./artwork.cjs');
  const s={name:'Outer hull',axis:'y',color:'abcdef',metal:.55,rough:.4,profile:2,sections:[[0,0,0,.2,.2,0],[0,1,0,.2,.2,0]]};
  const spec={title:'Scout',surfaces:[s]};
  const edit={index:0,scale:[1,1,1],move:[0,0,0],sweep:[.1,0,0],color:s.color,metal:s.metal,rough:s.rough,profile:2,detail:'side hubs'};
  const run=edits=>applyRevision(spec,JSON.stringify({diagnosis:'Missing hubs',edits,add:[]}));
  assert.match(run([edit]).surfaces[0].name,/side hubs/);
  assert.equal(s.sections[1][0],0);
  for(const bad of [[],[edit,edit],[{...edit,index:-1}],[{...edit,move:[0,99,0]}],[{...edit,scale:[0,0,0]}],[{...edit,color:'unknown'}]])assert.throws(()=>run(bad));
  assert.throws(()=>verdict('{"winner":"maybe","reason":"ok"}'));
});

test('painted revisions validate geometry and markings and keep old meshes readable',()=>{
  const {sculpture,applyRevision,plan,refinePlan,judgePlan}=require('./artwork.cjs');
  const part={name:'Brush',axis:'x',color:'b87834',metal:0,rough:.8,profile:2,sections:[[0,0,0,.01,.01,0],[1,0,0,.2,.3,0]]};
  const original={title:'Study',surfaces:[part]};
  const mark={kind:'band',color:'#602030',u:.5,v:.25,width:1,height:.16,softness:.2};
  const edit={index:0,scale:[1,1,1],move:[0,0,0],sweep:[0,0,0],color:part.color,metal:0,rough:.8,profile:2,detail:'keep',finish:'fur',marks:[mark]};
  const run=(change={})=>applyRevision(original,JSON.stringify({diagnosis:'Missing stripe',edits:[{...edit,...change}],add:[]}));
  assert.deepEqual(sculpture(JSON.stringify(original)),original);
  assert.equal(run().surfaces[0].marks[0].color,'602030');
  assert.equal(run().surfaces.length,1);
  assert.equal(part.marks,undefined);
  for(const bad of [{kind:'url'},{u:-1},{v:1.01},{width:0},{height:2},{softness:-1},{color:'data:'}]){
    assert.throws(()=>run({marks:[{...mark,...bad}]}),/Invalid mark/);
  }
  for(const bad of [{finish:'other'},{finish:'hard'},{marks:Array(13).fill(mark)},{marks:null}]){
    assert.throws(()=>run(bad),/Invalid/);
  }
  for(const job of [plan({type:'review'},[]),refinePlan(original,[],false),judgePlan([])]){
    assert.match(job.instructions,/front .*side .*rear/);
  }
  assert.match(judgePlan([]).instructions,/LEFT original, RIGHT revision/);
});

test('organic revision replaces contours in final coordinates and bounds facial data',()=>{
  const {sculpture,applyRevision,judgePlan,plan}=require('./artwork.cjs');
  const eye={x:.07,y:.5,rx:.04,ry:.03,iris:'#683512',gazeX:0,gazeY:0,tilt:2};
  const part={name:'Face',axis:'y',finish:'smooth',color:'ae4012',metal:0,rough:.7,profile:2,
    sections:[[0,0,0,.1,.1,0],[0,1,0,.2,.2,0]]};
  const mesh={title:'Face',surfaces:[part]};
  const sections=[part.sections[0],[0,.5,0,.3,.28,0],part.sections[1]];
  const lines=[{color:'463324',points:[[0,.45,.01],[.1,.48,.002]]}];
  const brushes=[[0,.48,.28,.2,.2,.15,0,0,.05]];
  const edit={...part,index:0,move:[0,.2,0],scale:[1,1,1],sweep:[0,0,0],detail:'keep',eyes:[eye],lines,sections,brushes};
  const run=change=>applyRevision(mesh,JSON.stringify({diagnosis:'Sculpt the muzzle',edits:[{...edit,...change}],add:[]}));
  const result=run({}).surfaces[0];
  assert.deepEqual(result.sections,sections);
  assert.equal(result.eyes[0].iris,'683512');
  assert.equal(part.sections.length,2);
  for(const bad of [{sections:[sections[0]]},{brushes:Array(17).fill(brushes[0])},{brushes:[[0,0,0,0,.3,.3,0,0,0]]},
    {eyes:[{...eye,rx:-1}]},{eyes:[{...eye,iris:'bad'}]},{lines:[{...lines[0],points:[[0,0,.03]]}]},{finish:'hard'}]){
    assert.throws(()=>run(bad),/Invalid/);
  }
  assert.deepEqual(sculpture(JSON.stringify(mesh)),mesh);
  assert.match(judgePlan([]).instructions,/geometry first/);
  assert.ok(plan({type:'mesh'},[]).schema.properties.surfaces.items.properties.eyes);
});

test('model timeout leaves room for settlement and the queued claim',()=>{
  const {meshMs,claimMs,projectMs,workerSeconds}=require('./study-timeouts.cjs');
  const timeout=require('./template.cjs').Resources.Starter.Properties.Timeout;
  assert.doesNotMatch(bundle,/require\(["']\.\.?\//);
  assert.equal(timeout,workerSeconds);
  assert.ok(timeout*1000>=meshMs+25000);
  for(const type of ['mesh','review'])assert.ok(projectMs({type})>claimMs+1000*timeout);
  assert.equal(projectMs({type:'image'}),270000);
});

test('sparse patches retain exact contours, paint and facial controls unless explicitly replaced',()=>{
  const {refinePlan,applyRevision}=require('./artwork.cjs');
  const host={name:'Face',axis:'y',finish:'smooth',color:'ae4012',metal:0,rough:.7,profile:2,
    sections:[[0,.001234567,0,.1,.1,0],[0,1,0,.2,.2,0]],
    eyes:[{x:.07,y:.5,rx:.04,ry:.03,iris:'683512',gazeX:0,gazeY:0,tilt:2}],
    marks:[{kind:'patch',color:'442211',u:.5,v:.5,width:.1,height:.2,softness:.1}]};
  const mesh={title:'Study',surfaces:[host]};
  const schema=refinePlan(mesh,[],false).schema.properties.edits.items.properties.patch;
  const empty=Object.fromEntries(schema.required.map(k=>[k,null]));
  const run=patch=>applyRevision(mesh,JSON.stringify({diagnosis:'Improve cheek shape',add:[],edits:[
   {index:0,scale:[1,1,1],move:[0,0,0],sweep:[0,0,0],detail:'keep',patch:{...empty,...patch}}]}));
  assert.throws(()=>run({}),/Unchanged/);
  assert.deepEqual(run({rough:.5}).surfaces[0],{...host,rough:.5});
  assert.deepEqual(run({marks:[]}).surfaces[0],{...host,marks:[]});
  assert.throws(()=>run({brushes:[[1]]}),/Invalid/);
  assert.throws(()=>run({eyes:[{...host.eyes[0],rx:-1}]}),/Invalid/);
});

test('contour and bend controls are optional, bounded and preserved across sparse patches',()=>{
 const {sculpture,applyRevision}=require('./artwork.cjs');
 const host={name:'Crest',axis:'y',finish:'fur',color:'991a14',metal:0,rough:.5,profile:2,
   follow:1,contours:[[.99,.4,.15,.4,-.2]],sections:[[0,0,0,.1,.1,0],[.3,.5,.1,.01,.01,0]]};
 const read=data=>sculpture(JSON.stringify({title:'Sample',surfaces:[{...host,...data}]}));
 assert.deepEqual(read({}).surfaces[0],host);
 for(const bad of [{follow:-.01},{follow:1.01},{finish:'hard'},{contours:[[0,0,0,.2,0]]},{contours:[[0,0,.2,.2,-1]]},{contours:Array(13).fill(host.contours[0])}]){
   assert.throws(()=>read(bad),/Invalid/);
 }
 const patch={index:0,scale:[1,1,1],move:[0,0,0],sweep:[0,0,0],detail:'keep',patch:{follow:null,contours:null,color:'ee6633'}};
 assert.deepEqual(applyRevision(read({}),JSON.stringify({diagnosis:'Brightened',edits:[patch],add:[]})).surfaces[0],{...host,color:'ee6633'});
});

test('blind review requires agreement across orders and accounts for both calls',async()=>{
  const {consensus}=require('./artwork.cjs');
  const {doubleCheck}=require('./artwork.cjs');
  const answer=winner=>JSON.stringify({winner,reason:'visible change'});
  const vote=(a,b)=>consensus([answer(a),answer(b)]);
  assert.equal(vote('left','right').winner,'original');
  assert.equal(vote('right','left').winner,'revision');
  for(const v of [vote('left','left'),vote('right','right'),vote('tie','left')]){
    assert.equal(v.winner,'tie');assert.equal(v.split,true);
  }
  assert.equal(vote('tie','tie').split,false);
  assert.throws(()=>vote('left','revision'));
  const partial={},complete={},price={hold:90};
  const invoke=async(side,_price,m)=>{
    m.sent=true;
    if(!side)throw Error('interrupted');
    m.total=7;m.usage={input:10,output:3};
    return answer(side);
  };
  await assert.rejects(doubleCheck(['left',null],price,partial,invoke),/Incomplete/);
  assert.equal(partial.total,97);
  // A price anomaly fails the job but must not hide a known provider charge.
  const anomaly={};
  await assert.rejects(doubleCheck(['left','right'],price,anomaly,async(side,price,m)=>{
    if(side==='left'){m.sent=true;m.total=91;throw Error('Pricing anomaly');}
    return invoke(side,price,m);
  }),/Incomplete/);
  assert.equal(anomaly.total,98);
  assert.equal((await doubleCheck(['right','left'],price,complete,invoke)).winner,'revision');
  assert.equal(complete.total,14);assert.equal(complete.usage.input,20);
});
