'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('perch',{
  ask:()=>ipcRenderer.send('perch','ask'),
  dock:()=>ipcRenderer.send('perch','dock'),
  onStill:fn=>ipcRenderer.on('still',(_,value)=>fn(value)),
  onReady:fn=>ipcRenderer.on('ready',()=>fn())
});
