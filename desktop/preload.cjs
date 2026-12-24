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
    start:()=>run('start'), message:callback=>listen('startup',callback)
  });
} else if(process.isMainFrame && location.href==='http://127.0.0.1:19150/') {
  contextBridge.exposeInMainWorld('dragon',{
    status:()=>run('status'), stop:()=>run('stop'), recover:()=>run('recover'),
    add:()=>run('add'), render:()=>run('render'),
    compare:tool=>run('compare',tool), save:()=>run('export'),
    progress:callback=>listen('progress',callback), settings:callback=>listen('settings',callback)
  });
}
