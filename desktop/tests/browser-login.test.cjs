'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter,getEventListeners}=require('node:events');
const http=require('node:http');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {authorize,callback,BrowserLoginError}=require('../browser-login.cjs');

// Use an in-memory listener so this never binds the desktop app's OAuth port.
function setup(t){
  const controller=new AbortController();
  const {signal}=controller;
  const server=new EventEmitter();
  let deliver,url;
  server.listen=(port,address,ready)=>{
    assert.equal(address,'127.0.0.1');
    assert.equal(port,42173);
    ready();
  };
  server.close=()=>{server.closed=true;};
  server.closeAllConnections=()=>{server.disconnected=true;};
  t.mock.method(http,'createServer',(_options,handler)=>{deliver=handler;return server;});
  const pending=authorize('https://login.example.test','desktop',async dest=>{url=new URL(dest);},signal);
  t.after(()=>controller.abort());
  const state=url.searchParams.get('state');
  const send=(params='code=private-code',provided=state,host='localhost:42173')=>{
    const response={status:200,headers:{},writes:0,
      setHeader(key,value){this.headers[key]=value;},
      writeHead(status){this.status=status;return this;},
      end(body){this.writes++;this.body=body;}};
    deliver({method:'GET',headers:{host},headersDistinct:{host:[host]},
      url:'/callback?state='+provided+'&'+params},response);
    return response;
  };
  return {send,pending,controller,server,url,state};
}

function assertPrivate(page,...privateValues){
  const {body,headers}=page;
  assert.equal(page.writes,1);
  assert.equal(headers['Cache-Control'],'no-store');
  assert.equal(headers['Content-Type'],'text/html; charset=utf-8');
  assert.equal(headers['Referrer-Policy'],'no-referrer');
  assert.equal(headers['Cross-Origin-Opener-Policy'],'same-origin');
  assert.equal(headers['X-Content-Type-Options'],'nosniff');
  const csp=headers['Content-Security-Policy'];
  assert.match(csp,/default-src 'none'/);
  assert.match(csp,/frame-ancestors 'none'/);
  assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval|https?:/);
  for(const tag of ['script','style']){
    const contents=body.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
    const hash=createHash('sha256').update(contents).digest('base64');
    assert.ok(csp.includes(tag+"-src 'sha256-"+hash+"'"));
  }
  const logo=readFileSync(join(__dirname,'../dragon.svg')).toString('base64');
  assert.ok(body.includes('src="data:image/svg+xml;base64,'+logo+'"'));
  assert.match(body,/history\.replaceState\(null,'','\/callback'\)/);
  assert.match(body,/close this tab/);
  assert.match(body,/support@aethercode\.com/);
  assert.doesNotMatch(body,/https?:\/\/|window\.opener|private-code|private-error|person@example\.test/);
  for(const value of privateValues)assert.equal(body.includes(value),false);
}

test('the port closes on callback and the browser waits for the app to confirm success',async t=>{
  const {url,state,pending,server,send,controller}=setup(t);
  assert.equal(url.searchParams.get('redirect_uri'),callback);
  assert.equal(url.searchParams.get('prompt'),'login');
  const page=send('code=private-code&email=person@example.test');
  assert.equal(server.closed,true);
  assert.equal(send().status,400);
  const {code,nonce,verifier,finishBrowser}=await pending;
  assert.equal(code,'private-code');
  assert.equal(nonce,url.searchParams.get('nonce'));
  assert.equal(createHash('sha256').update(verifier).digest('base64url'),url.searchParams.get('code_challenge'));
  assert.equal(page.writes,0);
  assert.equal(finishBrowser(true),true);
  assert.equal(finishBrowser(false),false);
  assert.equal(getEventListeners(controller.signal,'abort').length,0);
  controller.abort();
  assertPrivate(page,state,nonce,verifier);
  assert.match(page.body,/You’re signed in/);
  assert.match(page.body,/Return to the Prop Dragon desktop app/);
});

test('rejected membership does not display a successful sign-in',async t=>{
  const {send,pending,state}=setup(t);
  const page=send();
  const {finishBrowser}=await pending;
  assert.equal(finishBrowser(false),true);
  assert.equal(finishBrowser(true),false);
  assertPrivate(page,state);
  assert.match(page.body,/try signing in again/);
  assert.doesNotMatch(page.body,/You’re signed in/);
});

test('misdirected requests leave login open and a provider cancellation closes it privately',async t=>{
  const {send,server,state,pending}=setup(t);
  for(const page of [send('code=private-code','stale'),send('code=private-code',state,'wrong.test'),send('code=a&code=b')]){
    assert.equal(page.status,400);
    assertPrivate(page,state);
  }
  assert.equal(server.closed,undefined);
  const page=send('error=access_denied&error_description=private-error');
  await assert.rejects(pending,BrowserLoginError);
  assert.equal(server.closed,true);
  assertPrivate(page,state);
  assert.match(page.body,/Sign-in cancelled/);
});

test('app cancellation after the callback closes the response and rules out a late success',async t=>{
  const {send,pending,controller,state}=setup(t);
  const page=send();
  const {finishBrowser}=await pending;
  controller.abort();
  assert.equal(finishBrowser(true),false);
  assertPrivate(page,state);
  assert.match(page.body,/Sign-in cancelled/);
});

test('a stalled verification finishes the page once and rejects late confirmation',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {send,pending,state,controller}=setup(t);
  // Reading email or finishing password recovery can take most of five minutes.
  t.mock.timers.tick(299999);
  const page=send();
  const {finishBrowser}=await pending;
  t.mock.timers.tick(119999);
  assert.equal(page.writes,0);
  t.mock.timers.tick(1);
  assert.equal(finishBrowser(true),false);
  assert.equal(getEventListeners(controller.signal,'abort').length,0);
  assertPrivate(page,state);
  assert.match(page.body,/Sign-in timed out/);
});

test('unanswered requests expire and a pre-cancelled login never opens a browser',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {pending,controller,server}=setup(t);
  t.mock.timers.tick(299999);
  assert.equal(server.closed,undefined);
  t.mock.timers.tick(1);
  await assert.rejects(pending,/timed out/);
  assert.equal(server.closed,true);
  assert.equal(getEventListeners(controller.signal,'abort').length,0);
  controller.abort();
  const open=t.mock.fn();
  await assert.rejects(authorize('https://login.example.test','desktop',open,controller.signal),/cancelled/);
  assert.equal(open.mock.callCount(),0);
});
