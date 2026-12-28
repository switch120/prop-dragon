'use strict';
const path=require('node:path');
const {readFile}=require('node:fs/promises');
const {pathToFileURL}=require('node:url');

const folder=path.join(__dirname,'perch');
const page=pathToFileURL(path.join(folder,'index.html')).href;
const key='CommandOrControl+Alt+K';

// The perch gets two actions and a motion preference. No project, account
// or conversation data ever crosses into this separate renderer.
function companion({BrowserWindow,ipcMain,globalShortcut,screen,session},active,open,announce){
  let perch,registered=false,paused=false,configured=false;
  const emit=value=>{if(active())announce(value);};
  function release(){
    if(registered)globalShortcut.unregister(key);
    registered=false;
    perch=undefined;
    emit('docked');
  }
  function dock(){
    if(!perch)return;
    const previous=perch;
    release();
    if(!previous.isDestroyed())previous.destroy();
  }
  function ask(){if(active())open();else dock();}
  ipcMain.on('perch',(event,action)=>{
    if(!perch||event.sender!==perch.webContents||!event.senderFrame||
      event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==page)return;
    if(action==='ask')ask();
    if(action==='dock')dock();
  });
  async function float(studio){
    if(perch)return {shortcut:registered};
    const partition='copper-perch';
    if(!configured){
      const store=session.fromPartition(partition);
      store.setPermissionRequestHandler((_contents,_permission,done)=>done(false));
      store.setPermissionCheckHandler(()=>false);
      const files=new Set(['index.html','perch.css','perch.js','still.webp','rest.webp','idle.webp','curious.webp'].map(f=>new URL(f,page).href));
      store.webRequest.onBeforeRequest((request,done)=>done({cancel:!files.has(request.url)}));
      configured=true;
    }
    const {x,y,width,height}=screen.getDisplayMatching(studio.getBounds()).workArea;
    const panel=perch=new BrowserWindow({
      title:'Copper',width:148,height:166,x:x+width-172,y:y+height-190,show:false,
      frame:false,transparent:true,hasShadow:false,resizable:false,movable:true,
      focusable:false,alwaysOnTop:true,skipTaskbar:true,fullscreenable:false,
      webPreferences:{partition,contextIsolation:true,nodeIntegration:false,sandbox:true,
        webSecurity:true,webviewTag:false,preload:path.join(folder,'preload.cjs')}
    });
    panel.once('closed',()=>{if(perch===panel)release();});
    const wc=panel.webContents;
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    for(const name of ['will-navigate','will-redirect','will-attach-webview'])wc.on(name,event=>event.preventDefault());
    wc.on('render-process-gone',()=>{if(perch===panel)dock();});
    try{
      await panel.loadURL(page);
      if(panel!==perch||!active())throw Error('Studio closed');
      wc.send('still',paused);
      panel.showInactive();
      try{registered=globalShortcut.register(key,ask);}catch{registered=false;}
      return {shortcut:registered};
    }catch(e){if(perch===panel)dock();throw e;}
  }
  async function run(action,studio){
    if(action==='dock'){dock();return true;}
    if(!active())throw Error('Studio closed');
    if(action==='float')return float(studio);
    if(action==='pause'||action==='resume'){
      paused=action==='pause';
      perch?.webContents.send('still',paused);
      return true;
    }
    if(action==='still'||action==='idle'){
      const data=await readFile(path.join(folder,action+'.webp'));
      return 'data:image/webp;base64,'+data.toString('base64');
    }
    throw Error('Unknown companion action');
  }
  function celebrate(){
    if(!active())return;
    perch?.webContents.send('ready');
    emit('ready');
  }
  return {run,dock,celebrate};
}
// A single bounded stdin pipe, without clipboard access, filenames or temporary files.
let reading=false;
async function readPaste(helper,png){
  if(reading)throw Error('Already reading');
  reading=true;
  try{
    return await new Promise((resolve,reject)=>{
      const child=require('node:child_process').execFile(helper,[],{timeout:12000,maxBuffer:8192,env:{}},
        (error,stdout)=>error?reject(error):resolve(stdout.trim()));
      child.stdin.on('error',()=>child.kill());
      child.stdin.end(png);
    });
  }finally{reading=false;}
}
module.exports={companion,readPaste};
