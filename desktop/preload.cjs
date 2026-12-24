'use strict';
const {contextBridge,ipcRenderer} = require('electron');
const run = (name,arg) => ipcRenderer.invoke('desktop',name,arg);
contextBridge.exposeInMainWorld('dragon',{
  status:()=>run('status'), start:()=>run('start'), stop:()=>run('stop'),
  open:which=>run('open',which), add:()=>run('add'), render:()=>run('render'),
  compare:tool=>run('compare',tool), save:()=>run('export'),
  progress:callback=>{ipcRenderer.on('progress',(_event,text)=>callback(text));}
});
