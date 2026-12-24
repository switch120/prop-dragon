'use strict';
// Only a sealed refresh credential can survive a restart. ID tokens stay in memory.
const {authorize,callback,BrowserLoginError}=require('./browser-login.cjs');
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const plans=['Community','Creator','Workshop','Studio'];
const statuses=['active','suspended'];
const cursorPattern=/^[\w-]{1,64}$/;
const expired='Your session has ended. Sign in again.';
const invalid='Could not verify your Google account. Sign in again.';
const suspended='Your Prop Dragon membership is suspended. Contact support.';
const cancelled='Sign-in cancelled.';
const unavailable='Could not reach the account service. Check your connection and try again.';
class AccountError extends Error {
  constructor(message,lock=false){super(message);this.lock=lock;}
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

function createAuth(config,{jose,openExternal,store}){
  const {clientId}=config;
  const issuer=config.issuer?.replace(/\/$/,'');
  const domain=config.domain?.replace(/\/$/,'');
  const api=config.apiUrl?.replace(/\/$/,'');
  if(!/^https:\/\/cognito-idp\.us-east-1\.amazonaws\.com\/us-east-1_[A-Za-z0-9]+$/.test(issuer)||
      !/^https:\/\/[a-z0-9-]+\.auth\.us-east-1\.amazoncognito\.com$/.test(domain)||
      !/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com$/.test(api)||
      typeof clientId!=='string'||!/^[a-zA-Z0-9]+$/.test(clientId))
    throw new AccountError('Prop Dragon account configuration is missing or invalid.');
  const keys=jose.createRemoteJWKSet(new URL(issuer+'/.well-known/jwks.json'),{timeoutDuration:8000});
  let pending,session;
  function cancel(){
    pending?.abort();
    pending=undefined;
  }
  function clear(){
    session?.controller.abort();
    session=undefined;
  }
  function valid(){
    if(session&&session.expiry<=Date.now())clear();
    return !!session;
  }
  async function request(url,options,signal){
    if(signal.aborted)throw new AccountError(cancelled);
    let response;
    try{
      response=await fetch(url,{...options,redirect:'error',cache:'no-store',
        signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
    }catch{throw new AccountError(signal.aborted?cancelled:unavailable);}
    let body;
    try{body=await response.json();}catch{ /* Handle status even for an empty body. */ }
    if(signal.aborted)throw new AccountError(cancelled);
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
        typeof claims['cognito:username']!=='string'||!/^google_[a-z0-9._-]+$/i.test(claims['cognito:username'])||
        !Array.isArray(claims.identities)||!claims.identities.some(i=>i?.providerName==='Google'))
      throw new AccountError(invalid,true);
    const refresh=data.refresh_token??form.refresh_token;
    if(typeof refresh!=='string'||!refresh)throw new AccountError(invalid,true);
    return {token:data.id_token,refresh,expiry:claims.exp*1000,id:claims.sub,email:claims.email.toLowerCase()};
  }
  async function apiRequest(auth,route,signal,patch){
    if(signal.aborted)throw new AccountError(cancelled);
    const headers={Authorization:'Bearer '+auth.token};
    if(patch)headers['Content-Type']='application/json';
    return request(api+route,{headers,method:patch?'PATCH':'GET',body:JSON.stringify(patch)},signal);
  }
  async function profile(auth,signal,patch){
    const response=await apiRequest(auth,'/me',signal,patch);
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
  const members=cursor=>run(async(auth,signal)=>{
    if(auth.member.role!=='global-admin')throw new AccountError('Administrator access is required.');
    if(cursor!==undefined&&(typeof cursor!=='string'||!cursorPattern.test(cursor)))
      throw new AccountError('Invalid directory page.');
    const page=await apiRequest(auth,'/admin/members'+(cursor?'?cursor='+cursor:''),signal);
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
    const response=await apiRequest(auth,'/admin/members/'+id,signal,patch);
    const result=cleanMember(response.member);
    if(result.id!==id)throw new AccountError('Could not confirm the membership change.');
    return result;
  });
  return {login,cancel,valid,signOut,close,check,consent,members,manage,saveProfile,remember,
    remembered:()=>valid()&&session.remember,notifyReviews:()=>valid()&&session.member.notifyReviews!==false};
}

function validSettings(arg){
  const name=(s,max)=>typeof s==='string'&&s.length<=2*max&&[...s.trim()].length<=max&&
    !/[\p{Cc}\p{Cs}]/u.test(s);
  return !!arg&&typeof arg==='object'&&!Array.isArray(arg)&&Object.keys(arg).length===3&&
    name(arg.displayName,60)&&name(arg.studioName,80)&&typeof arg.notifyReviews==='boolean';
}
module.exports={createAuth,validSettings};
