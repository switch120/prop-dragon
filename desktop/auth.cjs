'use strict';
// Only a sealed refresh credential can survive a restart. ID tokens stay in memory.
const {authorize,callback,BrowserLoginError}=require('./browser-login.cjs');
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const apiOrigin=/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com$/;
const plans=['Community','Creator','Workshop','Studio'];
const statuses=['active','suspended'];
const cursorPattern=/^[\w-]{1,64}$/;
const expired='Your session has ended. Sign in again.';
const invalid='Could not verify your Prop Dragon account. Sign in again.';
const suspended='Your Prop Dragon membership is suspended. Contact support.';
const cancelled='Sign-in cancelled.';
const unavailable='Could not reach the account service. Check your connection and try again.';
const usageUnavailable='Could not sync usage.';
const privacyUnavailable='Could not verify your generation privacy setting. Reload it and try again.';
class AccountError extends Error {
  constructor(message,lock=false){super(message);this.lock=lock;}
}

// Drive can stream media without a Content-Length. Enforce the cap on the
// decoded bytes too. Leaving the loop early cancels the response stream.
async function driveMedia(response){
  const limit=64*1024*1024;
  const tooLarge='Choose a Drive file up to 64 MiB.';
  if(Number(response.headers.get('content-length'))>limit){
    await response.body?.cancel();
    throw new AccountError(tooLarge);
  }
  const chunks=[];
  let size=0;
  if(response.body)for await(const chunk of response.body){
    size+=chunk.byteLength;
    if(size>limit)throw new AccountError(tooLarge);
    chunks.push(chunk);
  }
  if(!size)throw new AccountError('This Drive file is empty.');
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return {bytes};
}

function cleanMember(data){
  if(!data||typeof data.id!=='string'||!uuid.test(data.id)||
      typeof data.email!=='string'||data.email.length>320||!/^[^\s@]+@[^\s@]+$/.test(data.email)||
      !['member','global-admin'].includes(data.role)||!plans.includes(data.plan)||
      !statuses.includes(data.status)||typeof data.marketingOptIn!=='boolean'||
      ![data.createdAt,data.lastSeenAt,data.marketingUpdatedAt??''].every(t=>typeof t==='string'))
    throw new AccountError('Invalid response from the member service.',true);
  const {id,email,role,plan,status,marketingOptIn,marketingUpdatedAt,createdAt,lastSeenAt}=data;
  const result={id,email,role,plan,status,marketingOptIn,marketingUpdatedAt,createdAt,lastSeenAt};
  if(typeof data.displayName==='string')result.displayName=data.displayName;
  if(typeof data.studioName==='string')result.studioName=data.studioName;
  if(typeof data.notifyReviews==='boolean')result.notifyReviews=data.notifyReviews;
  return Object.freeze(result);
}

function createAuth(config,{jose,openExternal,store,signRequest,onLive}){
  const {clientId}=config;
  const issuer=config.issuer?.replace(/\/$/,'');
  // Keep the pool's original domain in the encrypted session binding.
  // Only the signed build can opt into the verified alias for that pool.
  const poolDomain=config.domain?.replace(/\/$/,'');
  const domain=config.loginDomain??poolDomain;
  const api=config.apiUrl?.replace(/\/$/,'');
  // A missing or invalid optional endpoint disables this control without affecting sign-in.
  const community=typeof config.communityUrl==='string'?config.communityUrl.replace(/\/$/,''):'';
  const agentUrl=apiOrigin.test(config.starterUrl)?config.starterUrl+'/desktop':null;
  const usageUrl=apiOrigin.test(community)?community+'/me/usage':null;
  const generationUrl=apiOrigin.test(community)?community+'/me/generation':null;
  if(!/^https:\/\/cognito-idp\.us-east-1\.amazonaws\.com\/us-east-1_[A-Za-z0-9]+$/.test(issuer)||
      !/^https:\/\/[a-z0-9-]+\.auth\.us-east-1\.amazoncognito\.com$/.test(poolDomain)||
      (config.loginDomain!==undefined&&config.loginDomain!=='https://login.propdragon.app')||
      !apiOrigin.test(api)||
      typeof clientId!=='string'||!/^[a-zA-Z0-9]+$/.test(clientId))
    throw new AccountError('Prop Dragon account configuration is missing or invalid.');
  const keys=jose.createRemoteJWKSet(new URL(issuer+'/.well-known/jwks.json'),{timeoutDuration:8000});
  let pending,session,drive;
  function cancel(){
    pending?.abort();
    pending=undefined;
  }
  function clear(){
    session?.endLive?.();
    session?.controller.abort();
    session=undefined;drive=undefined;
  }
  function valid(){
    if(session&&session.expiry<=Date.now())clear();
    return !!session;
  }
  async function request(url,options,signal){
    if(signal.aborted)throw new AccountError(cancelled);
    const failure=url===usageUrl?usageUnavailable:url===generationUrl?privacyUnavailable:unavailable;
    let response;
    try{
      response=await fetch(url,{...options,redirect:'error',cache:'no-store',
        signal:AbortSignal.any([signal,AbortSignal.timeout(url===agentUrl?33000:12000)])});
    }catch{throw new AccountError(signal.aborted?cancelled:failure);}
    let body;
    try{body=await response.json();}catch{ /* Handle status even for an empty body. */ }
    if(signal.aborted)throw new AccountError(cancelled);
    if(response.status===403&&body?.error==='invitation_required')throw new AccountError('This beta is invite-only. Use the email address on your invitation.',true);
    if(response.status===403&&body?.error==='installation_required')throw new AccountError('This installation needs approval. Contact support or use Prop Dragon Local.');
    if(url===agentUrl){
      if(response.status===401)throw new AccountError(expired,true);
      if(!response.ok&&['community','projectSync','duplicate'].includes(JSON.parse(options.body||'{}').op)&&typeof body?.error==='string')
        throw new AccountError(body.error.slice(0,200));
      if(response.status===429&&JSON.parse(options.body||'{}').op==='projectSync')throw new AccountError('Project transfer throttled.');
      if(response.status===429)throw new AccountError(body?.error?.includes('budget')?'Shared AI pilot budget reserved. Try later or choose a personal provider.':
        body?.error?.includes('credits')?'Insufficient Agent credits.':'Prop Dragon AI is busy or at its daily limit.');
      if(response.ok&&body?.workspace===true)return body;
      if(response.status===409&&JSON.parse(options.body||'{}').op==='meshy'&&typeof body?.error==='string')throw new AccountError(body.error.slice(0,180));
      if(response.status===409&&/^(Project limit|Project changed or a job|Approve a concept)/.test(body?.error))throw new AccountError(body.error);
      if(response.status===409&&body?.error?.startsWith('Private version storage'))throw new AccountError(body.error);
      if(response.status===409&&body?.error?.includes('newer version'))throw new AccountError('A newer version exists. Open version history to load it.');
      if(response.status===409)throw new AccountError('Project changed. Reopen settings and retry.');
      if(response.status===404)throw new AccountError('Creation unavailable.');
      if(JSON.parse(options.body||'{}').op==='projectSync')throw new AccountError('Could not confirm asset sync. Refresh the asset library to check and retry.');
      if(!response.ok||!body?.output||!body.usageTokens)throw new AccountError('Prop Dragon AI unavailable. Check usage before retrying.');
      return {output:body.output,usage:body.usageTokens};
    }
    if(url===usageUrl){
      if(options.method==='PATCH'&&[400,409].includes(response.status))return null;
      if(!response.ok||!validUsage(body))throw new AccountError(failure);
      return body;
    }
    if(url===generationUrl){
      if(response.status===409&&options.method==='PATCH')return null;
      if(!response.ok||!body)throw new AccountError(failure);
      return body;
    }
    if(response.status===401||response.status===403||
        response.status===400&&url===domain+'/oauth2/token'){
      if(response.status===403&&body?.error==='forbidden'&&url.startsWith(api+'/admin/'))
        throw new AccountError('Administrator access is required.');
      throw new AccountError(body?.error==='suspended'?suspended:expired,true);
    }
    if(response.status===409)throw new AccountError('The member changed. Refresh and try again.');
    if(!response.ok||!body)throw new AccountError(unavailable);
    return body;
  }
  async function exchange(form,signal,nonce){
    const data=await request(domain+'/oauth2/token',{method:'POST',
      body:new URLSearchParams({...form,client_id:clientId})},signal);
    if(typeof data.id_token!=='string')throw new AccountError(invalid,true);
    let claims;
    try{
      const verified=await jose.jwtVerify(data.id_token,keys,{algorithms:['RS256'],issuer,audience:clientId,
        requiredClaims:['sub','exp','iat','token_use']});
      claims=verified.payload;
    }catch(error){
      if(error?.code==='ERR_JWKS_TIMEOUT'||error instanceof TypeError)throw new AccountError(unavailable);
      throw new AccountError(invalid,true);
    }
    if(claims.token_use!=='id'||claims.aud!==clientId||!Number.isFinite(claims.iat)||claims.iat*1000>Date.now()+60000||
        typeof claims.sub!=='string'||!uuid.test(claims.sub)||!Number.isFinite(claims.exp)||
        claims.exp*1000<=Date.now()||nonce&&claims.nonce!==nonce||
        ![true,'true'].includes(claims.email_verified)||typeof claims.email!=='string'||
        !/^[^\s@]+@[^\s@]+$/.test(claims.email))throw new AccountError(invalid,true);
    const name=claims['cognito:username'],email=claims.email.toLowerCase();
    const verified=typeof name==='string'&&(name.toLowerCase()===email&&claims.identities===undefined||
      Array.isArray(claims.identities)&&claims.identities.some(i=>['Google','SignInWithApple'].includes(i?.providerName)&&
        i.providerType===i.providerName&&typeof i.userId==='string'&&/^[a-z0-9._-]+$/i.test(i.userId)&&
        (i.providerName+'_'+i.userId).toLowerCase()===name.toLowerCase()));
    const linked=claims.pd_member!==undefined||claims.pd_username!==undefined;
    if(!verified||linked&&(!uuid.test(claims.pd_member)||claims.pd_member===claims.sub||
        typeof claims.pd_username!=='string'||!claims.pd_username))throw new AccountError(invalid,true);
    const refresh=data.refresh_token??form.refresh_token;
    if(typeof refresh!=='string'||!refresh)throw new AccountError(invalid,true);
    return {token:data.id_token,refresh,expiry:claims.exp*1000,id:linked?claims.pd_member:claims.sub,email};
  }
  async function apiRequest(auth,url,signal,patch,method=patch?'PATCH':'GET'){
    if(signal.aborted)throw new AccountError(cancelled);
    const headers={Authorization:'Bearer '+auth.token};
    if(patch)headers['Content-Type']='application/json';
    const body=JSON.stringify(patch);
    if(signRequest){
      try{headers['X-Prop-Installation']=await signRequest(url,method,headers.Authorization,body);}
      catch{throw new AccountError('This installation needs approval. Contact support or use Prop Dragon Local.');}
    }
    return request(url,{headers,method,body},signal);
  }
  async function profile(auth,signal,patch){
    const response=await apiRequest(auth,api+'/me',signal,patch);
    const member=cleanMember(response.member);
    if(member.id!==auth.id||member.email!==auth.email)throw new AccountError(invalid,true);
    if(member.status!=='active')throw new AccountError(suspended,true);
    return member;
  }
  const keychain='Could not access Keychain. Try again or uncheck “Stay signed in on this Mac”.';
  async function persist(auth,enabled){
    try {
      if(enabled)await store.save({id:auth.id,refresh:auth.refresh});
      else await store?.remove();
    }catch{throw new AccountError(keychain);}
  }

  async function login({restore=false,remember=false,accept=async()=>true}={}){
    if(pending||valid())throw new AccountError('A sign-in is already in progress or active.');
    const controller=pending=new AbortController();
    const {signal}=controller;
    let browser,auth,stored;
    const current=()=>{
      if(signal.aborted||pending!==controller)throw new AccountError(cancelled);
      if(auth&&auth.expiry<=Date.now())throw new AccountError(expired,true);
    };
    try{
      if(restore){
        let saved;
        try{saved=await store.read();}catch{throw new AccountError(keychain);}
        current();
        if(!saved)return null;
        auth=await exchange({grant_type:'refresh_token',refresh_token:saved.refresh},signal);
        if(auth.id!==saved.id)throw new AccountError(invalid,true);
        remember=true;
      }else{
        browser=await authorize(domain,clientId,openExternal,signal);
        auth=await exchange({grant_type:'authorization_code',code:browser.code,code_verifier:browser.verifier,
          redirect_uri:callback},signal,browser.nonce);
      }
      const member=await profile(auth,signal);
      current();
      if(!await accept(member))throw new AccountError('Sign in with the account linked to this Mac to open Studio.',true);
      current();
      await persist(auth,remember);
      stored=remember;
      current();
      if(browser&&!browser.finishBrowser(true))throw new AccountError('Sign-in timed out. Try again.');
      session={...auth,member,controller,remember,queue:Promise.resolve()};
      return member;
    }catch(err){
      browser?.finishBrowser(false);
      if(pending===controller&&(stored||restore&&err.lock))await store?.remove().catch(()=>{});
      if(auth&&!restore)await revoke(auth.refresh);
      if(err instanceof AccountError||err instanceof BrowserLoginError)throw err;
      throw new AccountError('Could not open the local profile. Check its permissions and try again.');
    }finally{if(pending===controller)pending=undefined;}
  }
  async function revoke(token){
    if(token){
      try{
        await fetch(domain+'/oauth2/revoke',{method:'POST',redirect:'error',signal:AbortSignal.timeout(3500),
          body:new URLSearchParams({client_id:clientId,token})});
      }catch{ /* Local sign-out is already complete. */ }
    }
  }

  // Ordinary quit keeps the saved grant. Explicit sign-out always forgets it.
  async function close(){
    cancel();
    const current=session;
    clear();
    if(!current?.remember)await revoke(current?.refresh);
  }
  async function signOut(){
    cancel();
    const token=session?.refresh;
    clear();
    await Promise.all([persist(null,false),revoke(token)]);
  }

  // Serialize refreshes and account changes. A late response must not reopen a
  // closed session or let results from a previous account reach the renderer.
  async function run(operation){
    if(!valid())throw new AccountError(expired);
    const current=session,signal=current.controller.signal;
    function assertCurrent(){
      if(session!==current||!valid())throw new AccountError(expired,true);
    }
    const next=current.queue.then(async()=>{
      try{
        assertCurrent();
        let refreshed=false;
        if(current.expiry-Date.now()<90000){
          const auth=await exchange({grant_type:'refresh_token',refresh_token:current.refresh},signal);
          if(auth.id!==current.id||auth.email!==current.email)throw new AccountError(invalid,true);
          const member=await profile(auth,signal);
          assertCurrent();
          if(current.remember&&current.refresh!==auth.refresh){
            await persist(auth,true);
            assertCurrent();
          }
          Object.assign(current,auth,{member});
          refreshed=true;
        }
        const result=await operation(current,signal,refreshed);
        assertCurrent();
        return result;
      }catch(err){
        if(session===current&&err?.lock)clear();
        throw err instanceof AccountError?err:new AccountError(unavailable);
      }
    });
    current.queue=next.catch(()=>{});
    return next;
  }
  // The web renderer never receives a Desktop bearer, signing key or Drive token.
  // Only the native API child can request inference, never renderer IPC.
  const agent=arg=>run(async(auth,signal)=>{
    if(!agentUrl||!signRequest||arg?.op!=='agent')throw new AccountError('Prop Dragon AI needs a connected installation.');
    return apiRequest(auth,agentUrl,signal,arg,'POST');
  });
  const workspace=arg=>run(async(auth,signal)=>{
    if(!agentUrl||!signRequest||!['library','assignCreation','creation','duplicate','history','rollback','revise','getPieces','projectChat','projectSync','putPieces','workspace','saveCreator','saveProject','organize','tune','kits','concept','reference','generateArt','gallery','artwork','approveArt','deleteProject','meshy','community','reportBug'].includes(arg?.op))
      throw new AccountError('Workspace unavailable.');
    const result=await apiRequest(auth,agentUrl,signal,arg,'POST');
    if(result.workspace!==true)throw new AccountError('Workspace unavailable.');
    if(arg.op==='workspace'&&result.eventHost&&onLive&&!signal.aborted){
      if(!auth.endLive)auth.endLive=require('./live.cjs').listen(result.eventHost,auth.id,
        ()=>run(async current=>current.token),message=>{
          if(signal.aborted)return;
          if(['online','offline'].includes(message.kind))auth.connected=message.kind==='online';
          onLive(message);
        });
      result.live=!!auth.connected;
    }
    return result;
  });
  const cloud=arg=>run(async(auth,signal)=>{
    if(!apiOrigin.test(config.pilotUrl))throw new AccountError('Pilot service not configured.');
    if(arg.op==='driveClose'){drive=undefined;return {ok:true};}
    if(arg.op==='driveGet'){
      if(!drive||drive.expires<Date.now())throw new AccountError('Connect Google Drive again.');
      const target=new URL(arg.url);
      if(target.origin!=='https://www.googleapis.com'||!/^\/drive\/v3\/files(\/[\w-]+)?$/.test(target.pathname))
        throw new AccountError('Invalid Google Drive request.');
      const res=await fetch(target,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+drive.token},
        signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])});
      if(!res.ok)throw new AccountError('Drive file unavailable. Check permission and reconnect.');
      if(target.searchParams.get('alt')!=='media')return res.json();
      return driveMedia(res);
    }
    const url=config.pilotUrl+'/sync',body=JSON.stringify(arg);
    const Authorization='Bearer '+auth.token;
    const proof=await signRequest(url,'POST',Authorization,body);
    const result=await fetch(url,{method:'POST',redirect:'error',cache:'no-store',body,
      signal:AbortSignal.any([signal,AbortSignal.timeout(32000)]),
      headers:{Authorization,'Content-Type':'application/json','X-Prop-Installation':proof}});
    const value=await result.json();
    if(!result.ok)throw new AccountError(value.error||'Pilot request failed.');
    if(arg.op==='driveStart'){
      const target=new URL(value.url);
      if(target.origin!=='https://accounts.google.com'||target.pathname!=='/o/oauth2/v2/auth')throw new AccountError('Invalid sign-in destination.');
      await openExternal(target.href);
      return {state:value.state};
    }
    if(arg.op==='driveFinish'&&value.access){
      const seconds=Math.min(3600,value.seconds);
      const expires=Date.now()+seconds*1000;
      drive={token:value.access,expires};
      setTimeout(()=>{if(drive?.expires===expires)drive=undefined;},seconds*1000).unref();
      return {connected:true,seconds};
    }
    return value;
  });
  const check=()=>run(async(auth,signal,refreshed)=>{
    if(!refreshed)auth.member=await profile(auth,signal);
    return auth.member;
  });
  const consent=enabled=>run(async(auth,signal)=>{
    if(typeof enabled!=='boolean')throw new AccountError('Choose a valid email preference.');
    auth.member=await profile(auth,signal,{marketingOptIn:enabled});
    return auth.member;
  });
  const remember=enabled=>run(async auth=>{
    if(typeof enabled!=='boolean')throw new AccountError('Invalid sign-in preference.');
    await persist(auth,enabled);
    auth.remember=enabled;
    return enabled;
  });
  const saveProfile=values=>run(async(auth,signal)=>{
    if(!validSettings(values))throw new AccountError('Check your display and studio names.');
    const {displayName,studioName,notifyReviews}=values;
    auth.member=await profile(auth,signal,{displayName:displayName.trim(),studioName:studioName.trim(),notifyReviews});
    return auth.member;
  });
  // Serialize token refresh, then release the account queue before contacting
  // the optional service. Sign-out still aborts the request and any conflict reload.
  async function generationPreference(patch){
    if(!valid())throw new AccountError(expired);
    if(!generationUrl){
      if(patch)throw new AccountError(privacyUnavailable);
      return null;
    }
    const current=await run(auth=>auth);
    const readOrWrite=async change=>{
      const result=await apiRequest(current,generationUrl,current.controller.signal,change);
      if(current!==session||!valid())throw new AccountError(expired);
      return result;
    };
    let response=await readOrWrite(patch);
    const conflict=response===null;
    if(conflict)response=await readOrWrite();
    const {privateOnly,revision,reuseEnabled}=response;
    if(reuseEnabled!==false||!validGenerationChange({privateOnly,revision})||
        patch&&!conflict&&(privateOnly!==patch.privateOnly||revision==='0'||revision===patch.revision))
      throw new AccountError(privacyUnavailable);
    return {privateOnly,revision,reuseEnabled,...(conflict?{conflict:true}:{})};
  }
  // Only the main process reads native daily totals. Renderer IPC accepts
  // no arguments and cannot select a member, tariff, destination or grant.
  async function usage(report){
    if(!usageUrl||!validReport(report))throw new AccountError(usageUnavailable);
    const current=await run(auth=>auth);
    const payload=report.days.length?{device:report.device,days:report.days}:undefined;
    let response=await apiRequest(current,usageUrl,current.controller.signal,payload);
    if(response===null){
      const saved=await apiRequest(current,usageUrl,current.controller.signal);
      response={...saved,pending:true};
    }
    if(current!==session||!valid())throw new AccountError(expired);
    return response;
  }
  async function testRefill(order){
    if(!usageUrl||!validOrder(order))throw new AccountError('Invalid refill.');
    const current=await run(auth=>auth);
    const response=await apiRequest(current,usageUrl,current.controller.signal,order,'POST');
    if(current!==session||!valid())throw new AccountError(expired);
    if(!response.owner||!response.extra)throw new AccountError(usageUnavailable);
    return response;
  }
  const generation=()=>generationPreference();
  async function saveGeneration(change){
    if(!validGenerationChange(change))throw new AccountError('Invalid generation privacy setting.');
    return generationPreference({privateOnly:change.privateOnly,revision:change.revision});
  }
  const members=cursor=>run(async(auth,signal)=>{
    if(auth.member.role!=='global-admin')throw new AccountError('Administrator access is required.');
    if(cursor!==undefined&&(typeof cursor!=='string'||!cursorPattern.test(cursor)))
      throw new AccountError('Invalid directory page.');
    const page=await apiRequest(auth,api+'/admin/members'+(cursor?'?cursor='+cursor:''),signal);
    if(!Array.isArray(page.members)||page.members.length>50||
        page.cursor!==null&&(typeof page.cursor!=='string'||!cursorPattern.test(page.cursor)))
      throw new AccountError('Invalid directory page.');
    return {members:page.members.map(cleanMember),cursor:page.cursor};
  });
  const manage=change=>run(async(auth,signal)=>{
    if(auth.member.role!=='global-admin')throw new AccountError('Administrator access is required.');
    const {id,...patch}=change??{};
    const fields=Object.keys(patch);
    if(typeof id!=='string'||!uuid.test(id)||id===auth.id||!fields.length||
        fields.some(f=>f==='plan'?!plans.includes(patch.plan):f==='status'?!statuses.includes(patch.status):true))
      throw new AccountError('Invalid membership change.');
    const response=await apiRequest(auth,api+'/admin/members/'+id,signal,patch);
    const result=cleanMember(response.member);
    if(result.id!==id)throw new AccountError('Could not confirm the membership change.');
    return result;
  });
  return {agent,workspace,cloud,login,cancel,valid,signOut,close,check,consent,members,manage,saveProfile,generation,saveGeneration,usage,testRefill,remember,
    remembered:()=>valid()&&session.remember,notifyReviews:()=>valid()&&session.member.notifyReviews!==false};
}

const day=value=>typeof value==='string'&&/^20\d\d-\d\d-\d\d$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const units=n=>Number.isSafeInteger(n)&&n>=0;
function validReport(report){
  return !!report&&typeof report.device==='string'&&uuid.test(report.device)&&
    Array.isArray(report.days)&&report.days.length<=38&&report.days.every(row=>
      Array.isArray(row)&&row.length===8&&day(row[0])&&row.slice(1).every(n=>units(n)&&n<=10000000));
}
function validOrder(arg){
  return !!arg&&Object.keys(arg).length===3&&['agent','render'].includes(arg.pool)&&
    units(arg.cents)&&arg.cents>0&&typeof arg.revision==='string'&&(arg.revision==='0'||uuid.test(arg.revision));
}
function validExtra(e){
  return e&&units(e.discount)&&e.discount<=100&&units(e.size)&&e.size>0&&
    ['agent','render'].every(pool=>units(e.test?.[pool])&&units(e.purchased?.[pool])&&
      validOrder({pool,cents:e.prices?.[pool],revision:e.revision}));
}
function validActivity(value){
  if(value.activity===undefined)return true; // Older service versions only return totals.
  if(!Array.isArray(value.activity)||value.activity.length>31)return false;
  let previous,agent=0,bonus=0,render=0;
  for(const row of value.activity){
    if(!row||Object.keys(row).length!==4||!day(row.day)||row.day>value.asOf||
       row.day.slice(0,7)!==value.asOf.slice(0,7)||(previous&&row.day>=previous)||
       !units(row.agent)||!units(row.bonus)||!units(row.render))return false;
    previous=row.day;
    agent+=row.agent;bonus+=row.bonus;render+=row.render;
  }
  return agent===value.agent.spent&&bonus===value.applied&&render===value.render.spent;
}
function validUsage(value){
  const pool=p=>p&&units(p.issued)&&units(p.spent)&&units(p.remaining)&&p.remaining===Math.max(0,p.issued-p.spent);
  const stages=['discuss','labels','plan','review','baseline','edit','render'];
  const eq=value?.equivalent;
  const sum=keys=>keys.reduce((n,k)=>n+eq.breakdown[k],0);
  return !!eq&&stages.every(k=>units(eq.breakdown?.[k]))&&eq.agent===sum(stages.slice(0,4))&&
    eq.render===sum(stages.slice(4))&&value?.pilot===true&&plans.includes(value.plan)&&typeof value.owner==='boolean'&&
    typeof value.privateGeneration==='boolean'&&typeof value.communityModels==='boolean'&&
    day(value.monthlyReset)&&day(value.weeklyReset)&&day(value.asOf)&&units(value.applied)&&
    [value.agent,value.render,value.bonus].every(pool)&&(value.extra===undefined||validExtra(value.extra))&&
    stages.every(k=>units(value.breakdown?.[k]))&&validActivity(value);
}

function validSettings(arg){
  const name=(s,max)=>typeof s==='string'&&s.length<=2*max&&[...s.trim()].length<=max&&
    !/[\p{Cc}\p{Cs}]/u.test(s);
  return !!arg&&typeof arg==='object'&&!Array.isArray(arg)&&Object.keys(arg).length===3&&
    name(arg.displayName,60)&&name(arg.studioName,80)&&typeof arg.notifyReviews==='boolean';
}
function validGenerationChange(arg){
  return !!arg&&typeof arg==='object'&&!Array.isArray(arg)&&Object.keys(arg).length===2&&
    Object.hasOwn(arg,'privateOnly')&&typeof arg.privateOnly==='boolean'&&
    Object.hasOwn(arg,'revision')&&typeof arg.revision==='string'&&(arg.revision==='0'||uuid.test(arg.revision));
}
module.exports={createAuth,validOrder,validSettings,validGenerationChange};
