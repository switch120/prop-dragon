const {test}=require('node:test');
const assert=require('node:assert/strict');
const {listen}=require('../live.cjs');
const id='11111111-1111-1111-1111-111111111111',host='private.appsync-api.us-east-1.amazonaws.com';
test('acknowledge only the current member subscription, filter notices and close cleanly',async t=>{
  const previous=global.WebSocket;
  t.after(()=>global.WebSocket=previous);
  let socket;const messages=[],sent=[];
  global.WebSocket=class {
    constructor(url,protocols){
      assert.equal(url,'wss://private.appsync-realtime-api.us-east-1.amazonaws.com/event/realtime');
      assert.ok(protocols[1].startsWith('header-'));socket=this;
    }
    send(text){sent.push(JSON.parse(text));}
    close(){this.closed=true;}
  };
  const stop=listen(host,id,async()=>'test',m=>messages.push(m));
  t.after(stop);
  await new Promise(resolve=>setImmediate(resolve));
  socket.onopen();
  const receive=m=>socket.onmessage({data:JSON.stringify(m)});
  receive({type:'connection_ack'});
  const sub=sent[1];
  assert.equal(sub.channel,'/studio/'+id);
  assert.deepEqual(sub.authorization,{host,Authorization:'test'});
  receive({type:'subscribe_success',id:'other'});
  assert.equal(messages.length,0);
  receive({type:'subscribe_success',id:sub.id});
  const event=JSON.stringify({kind:'assets',key:'pd-'+id,extra:'discard'});
  receive({type:'data',id:sub.id,event:[event]});
  receive({type:'data',id:sub.id,event:'{"kind":"projects"}'});
  receive({type:'data',id:'other',event});
  stop();receive({type:'data',id:sub.id,event});
  assert.equal(socket.closed,true);
  assert.deepEqual(messages,[{kind:'online'},{kind:'assets',key:'pd-'+id},{kind:'projects'}]);
});
test('never send credentials to an untrusted host or after logout',async t=>{
  let tokenCalls=0,sockets=0;
  const previous=global.WebSocket;
  t.after(()=>global.WebSocket=previous);
  global.WebSocket=class{constructor(){sockets++;}};
  const token=async()=>{tokenCalls++;return 'test';};
  listen(host+'.example.org',id,token,()=>{})();
  listen(host,id,token,()=>{})();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(tokenCalls,1);assert.equal(sockets,0);
});
