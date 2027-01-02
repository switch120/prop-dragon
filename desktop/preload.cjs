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
    ...(process.argv.includes('--pd-local')?{local:true}:{}),
    start:remember=>run('start',remember), resume:()=>run('resume'), cancel:()=>run('cancel'),
    message:callback=>listen('startup',callback),opening:callback=>listen('opening',callback)
  });
} else if(process.isMainFrame && location.href==='http://127.0.0.1:19150/') {
  contextBridge.exposeInMainWorld('dragon',{
    ...(process.argv.includes('--pd-local')?{}:{
    live:callback=>listen('live',callback),
    workspace:request=>run('workspace',request),
    cloud:request=>run('cloud',request),member:()=>run('member'),consent:enabled=>run('consent',enabled),signOut:flags=>run('signOut',flags),
    saveProfile:values=>run('saveProfile',values),remember:enabled=>run('remember',enabled),remembered:()=>run('remembered'),
    usage:()=>run('usage'),usageChanged:callback=>listen('usage-changed',callback),
    testRefill:order=>run('testRefill',order),
    generation:()=>run('generation'),saveGeneration:change=>run('saveGeneration',change),
    members:cursor=>run('members',cursor),manage:change=>run('manage',change),
    }),
    companion:action=>run('companion',action),
    companionEvent:callback=>listen('companion',callback),
    ...(process.argv.includes('--pd-paste-text')?{readPaste:png=>run('readPaste',png)}:{}),
    creationImport:request=>run('creationImport',request),
    assetHistory:request=>run('assetHistory',request),
    playtestPreset:request=>run('playtestPreset',request),
    playGame:project=>run('playGame',project),stopGame:id=>run('stopGame',id),
    joinImport:id=>run('joinImport',id),
    backgroundImport:request=>run('backgroundImport',request),
    pauseImport:(paused,id)=>run('pauseImport',{paused,id}),
    gameState:callback=>listen('game-state',callback),
    gameChanges:request=>run('gameChanges',request),
    provider:choice=>run('provider',choice),
    status:()=>run('status'), stop:flags=>run('stop',flags), recover:()=>run('recover'),
    revealGame:project=>run('revealGame',project),
    foundation:request=>run('foundation',request),add:()=>run('add'), render:()=>run('render'),
    compare:tool=>run('compare',tool), save:()=>run('export'),
    progress:callback=>listen('progress',callback), settings:callback=>listen('settings',callback)
  });
}
