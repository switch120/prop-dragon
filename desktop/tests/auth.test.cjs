'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const http=require('node:http');
const {createHash}=require('node:crypto');
const jose=require('jose');
const {createAuth}=require('../auth.cjs');

const config={
  issuer:'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_test',
  domain:'https://prop-dragon-example.auth.us-east-1.amazoncognito.com',
  clientId:'desktop',apiUrl:'https://example.execute-api.us-east-1.amazonaws.com'
};
const me={
  id:'810b5c80-c9ff-4f06-aaad-f52b85f3d74a',email:'creator@example.test',
  role:'member',status:'active',plan:'Community',marketingOptIn:false,
  marketingUpdatedAt:null,createdAt:'2026-01-01T00:00:00Z',lastSeenAt:'2026-01-01T00:00:00Z'
};
const other={...me,id:'be98cb26-c7c0-4fb3-8cd9-144268389de0',email:'other@example.test'};
const keys=jose.generateKeyPair('RS256');
const deferred=()=>Promise.withResolvers();
const now=()=>Math.floor(Date.now()/1000);
const ok=body=>Response.json(body);

// No sockets or cloud calls. Exercise the real signature, issuer, audience
// and expiry checks with a fresh, local test key.
async function setup(t,overrides={}){
  const {privateKey,publicKey}=await keys;
  const state={calls:[],opened:deferred(),member:{...me},claims:{},...overrides};
  t.mock.method(http,'createServer',(_options,callback)=>{
    const server=new EventEmitter();
    server.listen=(port,host,ready)=>{
      state.bind={port,host};
      queueMicrotask(ready);
    };
    server.close=()=>{state.closed=true;};
    server.closeAllConnections=()=>{};
    state.redirect=(path,host='localhost:42173',method='GET')=>{
      const response={status:200,setHeader(){},writeHead(status){this.status=status;return this;},
        end(body){this.body=body;}};
      callback({url:path,headers:{host},headersDistinct:{host:[host]},method},response);
      return response;
    };
    return server;
  });
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    state.calls.push({url,options});
    if(url.endsWith('/oauth2/token')){
      if(state.grantFailure)return state.grantFailure();
      const renewing=options.body.get('grant_type')==='refresh_token';
      const claims={
        iss:config.issuer,aud:config.clientId,iat:now(),exp:now()+900,
        token_use:'id',sub:me.id,email:me.email,email_verified:true,
        'cognito:username':'Google_123',identities:[{providerName:'Google',userId:'123'}],
        ...(!renewing?{nonce:state.search.get('nonce')}:{}),...state.claims
      };
      const token=await new jose.SignJWT(claims).setProtectedHeader({alg:'RS256'}).sign(privateKey);
      return ok({id_token:token,...(!renewing?{refresh_token:'opaque-refresh'}:{})});
    }
    if(url.endsWith('/oauth2/revoke'))return new Response(null,{status:200});
    if(state.response)return state.response(url,options);
    if(url.endsWith('/me'))return ok({member:{...state.member,...JSON.parse(options.body||'{}')}});
    if(url.includes('/admin/members/'))return ok({member:{...other,...JSON.parse(options.body)}});
    return ok({members:[other],cursor:null});
  });
  state.auth=createAuth(config,{
    store:state.store,
    jose:{...jose,createRemoteJWKSet:url=>{state.jwks=url.href;return state.verificationKey||publicKey;}},
    openExternal:async url=>{
      state.url=new URL(url);
      state.search=state.url.searchParams;
      state.opened.resolve();
      if(state.browserError)throw Error('internal browser details');
      if(!state.manual)state.redirect('/callback?code=testcode&state='+state.search.get('state'));
    }
  });
  t.after(()=>state.auth.cancel());
  return state;
}

test('login only accepts the one-time loopback callback and sends PKCE with the code',async t=>{
  const s=await setup(t,{manual:true});
  const waiting=s.auth.login();
  await s.opened.promise;
  assert.deepEqual(s.bind,{port:42173,host:'127.0.0.1'});
  assert.equal(s.url.origin,config.domain);
  assert.equal(s.url.pathname,'/oauth2/authorize');
  assert.equal(s.search.get('identity_provider'),'Google');
  assert.equal(s.search.get('code_challenge_method'),'S256');
  assert.equal(s.search.get('response_type'),'code');
  assert.equal(s.search.get('redirect_uri'),'http://localhost:42173/callback');
  assert.ok(s.search.get('nonce')&&s.search.get('state'));
  assert.equal(s.jwks,config.issuer+'/.well-known/jwks.json');
  assert.equal(s.search.has('code_verifier'),false);
  const path='/callback?code=testcode&state='+s.search.get('state');
  for(const args of [[path,'wrong.test'],[path,undefined,'POST'],['/callback?state=other&code=testcode'],
    [path+'&state=other'],[path+'&code=other'],['/another'+path]])assert.equal(s.redirect(...args).status,400);
  assert.equal(s.calls.length,0);
  assert.equal(s.auth.valid(),false);
  assert.equal(s.redirect(path).status,200);
  assert.equal(s.redirect(path).status,400);
  assert.deepEqual(await waiting,me);
  assert.equal(s.closed,true);
  const exchange=s.calls[0].options.body;
  assert.equal(exchange.get('code'),'testcode');
  assert.equal(createHash('sha256').update(exchange.get('code_verifier')).digest('base64url'),
    s.search.get('code_challenge'));
  assert.equal(s.calls[1].url,config.apiUrl+'/me');
  assert.match(s.calls[1].options.headers.Authorization,/^Bearer /);
  assert.ok(s.calls.every(c=>c.options.redirect==='error'));
  assert.equal(s.auth.valid(),true);
});

test('rejects invalid signatures, wrong recipients and unverified or non-Google identities',async t=>{
  const s=await setup(t);
  for(const claims of [{nonce:'replayed'},{aud:'other'},{aud:['desktop','other']},{iss:'wrong'},
    {token_use:'access'},{iat:now()+120},
    {exp:now()-1},{sub:'missing'},{email_verified:false},{identities:[]},{'cognito:username':'local'}]){
    s.claims=claims;
    await assert.rejects(s.auth.login(),/verify/);
    assert.equal(s.auth.valid(),false);
  }
  const wrong=await jose.generateKeyPair('RS256');
  const otherKey=await setup(t,{verificationKey:wrong.publicKey});
  await assert.rejects(otherKey.auth.login(),/verify/);
  assert.equal(otherKey.auth.valid(),false);
});

test('browser and provider failures close the listener and permit another attempt',async t=>{
  const s=await setup(t,{browserError:true});
  await assert.rejects(s.auth.login(),{message:'Could not open your browser. Check your default browser and retry.'});
  assert.equal(s.closed,true);
  Object.assign(s,{browserError:false,closed:false,manual:true,opened:deferred()});
  const login=s.auth.login();
  await s.opened.promise;
  const page=s.redirect('/callback?error=access_denied&error_description=secret&state='+s.search.get('state'));
  assert.doesNotMatch(page.body,/secret/);
  await assert.rejects(login,{message:'Google sign-in was not completed. Try again.'});
  assert.equal(s.closed,true);
  assert.equal(s.calls.length,0);
  s.manual=false;
  assert.deepEqual(await s.auth.login(),me);
});

test('membership is verified before login and unavailable or mismatched identities lock the session',async t=>{
  const s=await setup(t,{member:other});
  await assert.rejects(s.auth.login(),/verify/);
  s.member={...me,status:'suspended'};
  await assert.rejects(s.auth.login(),/suspended/);
  s.member=me;
  await s.auth.login();
  s.response=()=>Response.json({error:'suspended'},{status:403});
  await assert.rejects(s.auth.check(),/suspended/);
  assert.equal(s.auth.valid(),false);
  await assert.rejects(s.auth.members(),/ended/);
});

test('cancellation and late profile responses cannot reopen a closed session',async t=>{
  const s=await setup(t,{manual:true});
  const login=s.auth.login();
  await s.opened.promise;
  await assert.rejects(s.auth.login(),/progress/);
  s.auth.cancel();
  await assert.rejects(login,/cancelled/);
  assert.ok(s.closed);
  const started=deferred(),result=deferred();
  s.manual=false;
  s.response=()=>{started.resolve();return result.promise;};
  const late=s.auth.login();
  await started.promise;
  await s.auth.signOut();
  result.resolve(ok({member:me}));
  await assert.rejects(late,/cancelled/);
  assert.equal(s.auth.valid(),false);
});

test('a stale request cannot clear a new session or run its pending changes',async t=>{
  const s=await setup(t);
  await s.auth.login();
  const started=deferred(),result=deferred();
  s.response=()=>{started.resolve();return result.promise;};
  const late=s.auth.check();
  const queued=s.auth.consent(true);
  await started.promise;
  await s.auth.signOut();
  s.response=null;
  s.claims={sub:other.id,email:other.email};
  s.member=other;
  assert.deepEqual(await s.auth.login(),other);
  result.resolve(Response.json({error:'suspended'},{status:403}));
  await assert.rejects(late,/cancelled/);
  await assert.rejects(queued,/ended/);
  assert.equal(s.calls.some(c=>c.options.method==='PATCH'),false);
  assert.equal(s.auth.valid(),true);
  assert.deepEqual(await s.auth.check(),other);
});

test('refresh is serialized, subject changes are denied, and failures do not leak raw details',async t=>{
  const s=await setup(t,{claims:{exp:now()+50}});
  await s.auth.login();
  s.claims={};
  const [a,b]=await Promise.all([s.auth.check(),s.auth.check()]);
  assert.deepEqual(a,b);
  assert.equal(s.calls.filter(c=>c.options.body?.get?.('grant_type')==='refresh_token').length,1);
  s.response=()=>{throw Error('private server message');};
  await assert.rejects(s.auth.check(),{message:'Could not reach the account service. Check your connection and try again.'});
  assert.equal(s.auth.valid(),true);
  const leaving=s.auth.signOut();
  assert.equal(s.auth.valid(),false);
  await leaving;
  assert.equal(s.calls.at(-1).url,config.domain+'/oauth2/revoke');
  assert.equal(s.calls.at(-1).options.body.get('token'),'opaque-refresh');
  s.response=null;
  s.claims={exp:now()+50};
  await s.auth.login();
  s.claims={sub:other.id};
  await assert.rejects(s.auth.check(),/verify/);
  assert.equal(s.auth.valid(),false);
});

test('a revoked refresh token or clock expiry ends local authorization',async t=>{
  const s=await setup(t,{claims:{exp:now()+40}});
  await s.auth.login();
  s.grantFailure=()=>Response.json({error:'invalid_grant'},{status:400});
  await assert.rejects(s.auth.check(),/ended/);
  assert.equal(s.auth.valid(),false);
  s.grantFailure=null;
  await s.auth.login();
  const late=Date.now()+45000;
  t.mock.method(Date,'now',()=>late);
  assert.equal(s.auth.valid(),false);
  await assert.rejects(s.auth.check(),/ended/);
});

test('preference changes and administrator requests keep identity and credentials private',async t=>{
  const s=await setup(t);
  await s.auth.login();
  assert.deepEqual(await s.auth.consent(true),{...me,marketingOptIn:true});
  await assert.rejects(s.auth.consent('yes'),/preference/);
  await assert.rejects(s.auth.members(),/Administrator/);
  s.member={...me,role:'global-admin',extra:'not for renderer'};
  const admin=await s.auth.check();
  assert.equal(admin.extra,undefined);
  assert.deepEqual(await s.auth.members('page_2'),{members:[other],cursor:null});
  assert.equal(s.calls.at(-1).url,config.apiUrl+'/admin/members?cursor=page_2');
  await assert.rejects(s.auth.members('wrong&field'),/directory/);
  await assert.rejects(s.auth.manage({id:me.id,plan:'Creator'}),/Invalid/);
  await assert.rejects(s.auth.manage({id:other.id,role:'global-admin'}),/Invalid/);
  assert.deepEqual(await s.auth.manage({id:other.id,plan:'Studio'}),{...other,plan:'Studio'});
  assert.equal(s.calls.at(-1).options.body,'{"plan":"Studio"}');
});

function memoryStore(){
  return {saved:null,async save(value){this.saved=value;},async read(){return this.saved;},async remove(){this.saved=null;}};
}

test('quit retains only the refresh grant, relaunch verifies membership without Google, sign-out forgets it',async t=>{
  const store=memoryStore();
  const s=await setup(t,{store});
  assert.equal(await s.auth.login({restore:true}),null);
  await s.auth.login({remember:true});
  assert.deepEqual(store.saved,{id:me.id,refresh:'opaque-refresh'});
  await s.auth.close();
  assert.ok(!s.auth.valid());
  assert.ok(!s.calls.some(c=>c.url.endsWith('/revoke')));
  const fresh=await setup(t,{store,browserError:true});
  assert.deepEqual(await fresh.auth.login({restore:true}),me);
  assert.equal(fresh.calls[0].options.body.get('grant_type'),'refresh_token');
  assert.equal(fresh.calls[1].url,config.apiUrl+'/me');
  assert.ok(fresh.auth.remembered());
  assert.equal(await fresh.auth.remember(false),false);
  assert.equal(store.saved,null);
  assert.equal(await fresh.auth.remember(true),true);
  await fresh.auth.signOut();
  assert.equal(store.saved,null);
  assert.equal(fresh.calls.at(-1).url,config.domain+'/oauth2/revoke');
  assert.equal(await fresh.auth.login({restore:true}),null);
});

test('a temporary outage keeps the grant locked, revocation, changed subject or suspension invalidates it',async t=>{
  const store=memoryStore();
  const s=await setup(t,{store});
  const saved={refresh:'grant',id:me.id};
  const resume=()=>s.auth.login({restore:true});
  store.saved=saved;
  s.response=()=>{throw Error('offline');};
  await assert.rejects(resume(),/connection/);
  assert.equal(s.auth.valid(),false);
  assert.deepEqual(store.saved,saved);
  s.response=()=>Response.json({error:'suspended'},{status:403});
  await assert.rejects(resume(),/suspended/);
  assert.equal(store.saved,null);
  store.saved={...saved,id:other.id};
  s.response=null;
  await assert.rejects(resume(),/verify/);
  assert.equal(store.saved,null);
  store.saved=saved;
  s.grantFailure=()=>Response.json({error:'invalid_grant'},{status:400});
  await assert.rejects(resume(),/ended/);
  assert.equal(store.saved,null);
  assert.ok(!s.auth.valid());
});

test('no saved credential after rejected binding or opted-out login, no silent storage downgrade',async t=>{
  const store=memoryStore();
  const s=await setup(t,{store});
  await assert.rejects(s.auth.login({remember:true,accept:async()=>false}),/linked/);
  assert.equal(store.saved,null);
  store.save=async()=>{throw Error('private detail');};
  await assert.rejects(s.auth.login({remember:true}),/Keychain/);
  assert.equal(s.auth.valid(),false);
  await s.auth.login({remember:false});
  assert.equal(s.auth.remembered(),false);
  await s.auth.close();
  assert.equal(s.calls.at(-1).url,config.domain+'/oauth2/revoke');
  assert.equal(store.saved,null);
});

test('account profile changes cannot write role or consent and review notification preference takes effect',async t=>{
  const s=await setup(t);
  await s.auth.login();
  const profile={displayName:'Alex',studioName:'Test',notifyReviews:false};
  assert.ok(s.auth.notifyReviews());
  await assert.rejects(s.auth.saveProfile({...profile,role:'global-admin'}));
  await assert.rejects(s.auth.saveProfile({...profile,marketingOptIn:true}));
  await assert.rejects(s.auth.saveProfile({...profile,displayName:'a'.repeat(61)}));
  await assert.rejects(s.auth.saveProfile({...profile,studioName:'A\nB'}));
  assert.deepEqual(await s.auth.saveProfile({...profile,displayName:' Alex '}),{...me,...profile});
  assert.equal(s.calls.filter(c=>c.options.method==='PATCH').length,1);
  assert.equal(s.auth.notifyReviews(),false);
});
