'use strict';
const {contextBridge,ipcRenderer} = require('electron');
const run = (name,arg) => ipcRenderer.invoke('desktop',name,arg);
function listen(channel,callback) {
  const handler=(_event,value)=>callback(value);
  ipcRenderer.on(channel,handler);
  return ()=>ipcRenderer.removeListener(channel,handler);
}
if (process.isMainFrame && location.protocol==='file:') {
  contextBridge.exposeInMainWorld('startup',{
    start:remember=>run('start',remember), resume:()=>run('resume'), cancel:()=>run('cancel'),
    message:callback=>listen('startup',callback),opening:callback=>listen('opening',callback)
  });
} else if(process.isMainFrame && location.href==='http://127.0.0.1:19150/') {
  contextBridge.exposeInMainWorld('dragon',{
    member:()=>run('member'),consent:enabled=>run('consent',enabled),signOut:()=>run('signOut'),
    saveProfile:values=>run('saveProfile',values),remember:enabled=>run('remember',enabled),remembered:()=>run('remembered'),
    members:cursor=>run('members',cursor),manage:change=>run('manage',change),
    status:()=>run('status'), stop:()=>run('stop'), recover:()=>run('recover'),
    add:()=>run('add'), render:()=>run('render'),
    compare:tool=>run('compare',tool), save:()=>run('export'),
    progress:callback=>listen('progress',callback), settings:callback=>listen('settings',callback)
  });
}
