'use strict';
// Shared with the browser. Desktop runs this in the main process only. The
// endpoint comes from the signed-in workspace API, never a renderer argument.
function listen(host,id,token,emit){
  if(!/^[a-z0-9]+\.appsync-api\.us-east-1\.amazonaws\.com$/.test(host)||!/^[0-9a-f-]{36}$/.test(id))return ()=>{};
  let stopped=false,ws,timer,deadline,attempt=0;
  const channel='/studio/'+id;
  const retry=()=>{
    if(stopped)return;
    clearTimeout(deadline);
    const old=ws;
    ws=undefined;
    old?.close();
    emit({kind:'offline'});
    timer=setTimeout(connect,Math.min(60000,1000*2**Math.min(attempt++,6))*(0.75+Math.random()/2));
  };
  async function connect(){
    try{
      const authorization={host,Authorization:await token()};
      if(stopped)return;
      const header=btoa(JSON.stringify(authorization)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
      const key=crypto.randomUUID();
      const socket=ws=new WebSocket('wss://'+host.replace('.appsync-api.','.appsync-realtime-api.')+'/event/realtime',
        ['aws-appsync-event-ws','header-'+header]);
      let timeout=15000,ready=false;
      const arm=()=>{clearTimeout(deadline);deadline=setTimeout(retry,timeout);};
      arm();
      socket.onclose=socket.onerror=()=>{if(ws===socket)retry();};
      socket.onopen=()=>{if(ws===socket)socket.send(JSON.stringify({type:'connection_init'}));};
      socket.onmessage=ev=>{
        if(ws!==socket)return;
        try{
          const m=JSON.parse(ev.data);
          if(m.type==='connection_ack'){
            timeout=Math.max(30000,Math.min(360000,Number(m.connectionTimeoutMs)||300000));
            socket.send(JSON.stringify({type:'subscribe',id:key,channel,authorization}));
          }else if(m.type==='subscribe_success'&&m.id===key){
            ready=true;attempt=0;arm();emit({kind:'online'});
          }else if(m.type==='ka'&&ready)arm();
          else if(m.type==='data'&&ready&&m.id===key){
            for(const raw of [m.event].flat()){
              const data=typeof raw==='string'?JSON.parse(raw):raw;
              if(['projects','creations'].includes(data.kind))emit({kind:data.kind});
              if(['assets','gallery'].includes(data.kind)&&/^pd-[a-f0-9-]{36}$/.test(data.key))
                emit({kind:data.kind,key:data.key});
            }
          }else if(m.type.includes('error'))retry();
        }catch{retry();}
      };
    }catch{retry();}
  }
  void connect();
  return ()=>{
    stopped=true;clearTimeout(deadline);clearTimeout(timer);
    const old=ws;ws=undefined;old?.close();
  };
}
module.exports={listen};
