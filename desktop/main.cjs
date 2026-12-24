'use strict';
const {app, BrowserWindow, dialog, ipcMain, Menu, Notification, session, shell} = require('electron');
const {readFile, writeFile, mkdir, stat} = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {host, completed, parseReport, permits} = require('./host.cjs');

const root = app.isPackaged ? path.join(process.resourcesPath,'studio') : path.dirname(__dirname);
const homePage = pathToFileURL(path.join(__dirname,'index.html')).href;
const inbox = '/api/copper/library/activity/inbox';
const state = path.join(app.getPath('userData'),'studio');
const local = host(root,app.getPath('home'),app.getPath('temp'));
const tools = ['Blender','Godot'];
const partition = 'persist:studio-native';
const url = 'http://127.0.0.1:19150';
const preferences = {contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,webviewTag:false};
let win, busy = '', closing = false;
const native = require('./native.cjs').service(root,path.join(app.getPath('userData'),'native'),
  app.getPath('home'),19150);
async function getJSON(route){
  if(!native.online())throw Error('Offline');
  const response=await fetch(url+route,{redirect:'error',headers:{'X-Desktop-Session':native.key},signal:AbortSignal.timeout(3500)});
  if(!response.ok)throw Error('Native service unavailable');
  return response.json();
}

function showWindow() {
  win.show();
  win.focus();
}

function notify(body, target) {
  if (!Notification.isSupported() || target.isDestroyed() || target.isFocused()) return;
  const toast = new Notification({title:'Prop Dragon',body,silent:true});
  toast.on('click', () => {
    if (!target.isDestroyed()) {target.show();target.focus();}
  });
  toast.show();
}

function lockWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-redirect', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
}

function configureSession(store) {
  // Never attach the studio credential to another origin, including the boot page.
  const startup = new Set(['index.html','desktop.js','style.css','dragon.svg'].map(
    name=>pathToFileURL(path.join(__dirname,name)).href));
  store.webRequest.onBeforeSendHeaders((details,done)=>{
    const target=new URL(details.url);
    if(['blob:','data:'].includes(target.protocol)||startup.has(target.href))return done({});
    if(!native.online()||target.origin!==url)return done({cancel:true});
    details.requestHeaders['X-Desktop-Session']=native.key;
    done({requestHeaders:details.requestHeaders});
  });
  store.setPermissionCheckHandler((_wc,permission,requester) =>
    permission === 'media' && requester === url);
  store.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (wc!==win.webContents || !native.online() || permission !== 'media' || !details.isMainFrame || wc.getURL() !== url + '/' ||
        !details.mediaTypes?.length || details.mediaTypes.some(t => !['audio','video'].includes(t))) return done(false);
    const devices = details.mediaTypes.map(t=>t==='audio'?'microphone':'camera').join(' and ');
    const result = await dialog.showMessageBox({message:'Allow this studio to use your '+devices+'?',
      buttons:['Cancel','Allow recording'],defaultId:0,cancelId:0});
    done(result.response === 1);
  });
}

function watchReviews() {
  let prior, reading = false;
  async function poll() {
    if (reading || win.isDestroyed() || !native.online()) return;
    reading = true;
    try {
      const items = await getJSON(inbox);
      if (completed(prior,items)) notify('Copper finished a review. Check your activity.',win);
      prior = new Set(items.filter(n=>n.review && n.working).map(n=>n.id));
    } catch { /* tolerate a restarting service */ }
    finally { reading = false; }
  }
  const timer = setInterval(poll,6000);
  win.once('closed',()=>clearInterval(timer));
}

async function showStartup(message) {
  await win.loadURL(homePage);
  win.show();
  if(message)win.webContents.send('startup',message);
}

async function openStudio() {
  if(busy||closing)return;
  busy='start';
  try {
    if(!native.online())await native.start();
    await win.loadURL(url+'/');
  } catch {
    await showStartup('Could not start Studio. Check free disk space and make sure port 19150 is available.');
  } finally {busy='';}
}

async function confirm(message,detail,button) {
  return (await dialog.showMessageBox(win,{type:'question',message,detail,
    buttons:['Cancel',button],defaultId:0,cancelId:0})).response === 1;
}

async function idle() {
  if ((await getJSON(inbox)).some(n=>n.working))
    throw new Friendly('Copper is still working. Wait for it to finish, then try again.');
}

async function addProject() {
  const pick = await dialog.showOpenDialog(win,{title:'Choose a Godot project folder',properties:['openDirectory']});
  if (pick.canceled) return;
  const dir = pick.filePaths[0];
  if (!await confirm('Register '+path.basename(dir)+' read-only?',
    'Desktop will index the project locally. Automatic cloud tagging is off.','Add project')) return;
  await idle();
  try { await native.add(dir); }
  catch {throw new Friendly('Choose a separate game folder with a regular project.godot file.');}
  // Keep the current document and its unsaved takes while the catalog reconnects.
  await native.stop();
  await native.start();
  return true;
}

async function render() {
  const source = await dialog.showOpenDialog(win,{title:'Choose a trusted, self-contained GLB',
    properties:['openFile'],filters:[{name:'glTF binary',extensions:['glb']}]});
  if (source.canceled) return;
  const target = await dialog.showOpenDialog(win,{title:'Choose a destination outside your game',
    properties:['openDirectory','createDirectory']});
  if (target.canceled) return;
  const result = await local.render(source.filePaths[0],target.filePaths[0]);
  shell.showItemInFolder(result.folder);
  notify('Native Blender render complete.',win);
  return {seconds:result.seconds,triangles:result.triangles};
}

const reportPath = name => path.join(state,name+'.json');
class Friendly extends Error {}
const failures = {
  recover:'Cannot reconnect. Check free disk space and port 19150.',
  stop:'Could not stop the Desktop service. Try again.',
  add:'Could not refresh the project list. Check the selected folder.',
  render:'Blender could not render the file. Choose a self-contained GLB under 64 MiB and a writable destination outside any game.',
  compare:'The benchmark did not finish. Check your native tools, then retry.',
  export:'Could not save the report. Choose a writable destination outside any game.'
};

async function reports() {
  const result = {};
  for (const name of tools) {
    try {
      const report=parseReport(await readFile(reportPath(name),'utf8'),name);
      report.results=report.results.filter(row=>/^Native (CPU|Metal|GPU)$/.test(row.backend));
      if(report.results.length)result[name]=report;
    }
    catch { /* empty or incomplete review */ }
  }
  return result;
}

async function action(name, arg) {
  if (name === 'status') return {...await local.status(), reports:await reports(),busy,native:native.online(),version:app.getVersion()};
  if (busy || closing || !Object.hasOwn(failures,name)) throw new Friendly('Another task is running.');
  busy = name;
  try {
    switch (name) {
      case 'recover':
        if(!native.online())await native.start();
        return true;
      case 'stop':
        if (!await confirm('Stop the Desktop service?', 'This returns to the start screen. Export unsaved recordings and drafts first. Projects and review history will be preserved.','Stop')) return;
        if (native.online()) await idle();
        await native.stop();
        await showStartup('Studio is stopped.');return;
      case 'add': return await addProject();
      case 'render': return await render();
      case 'compare': {
        if (!tools.includes(arg)) throw Error();
        const report = await local.compare(arg,line=>win.webContents.send('progress',line));
        report.measuredAt = new Date().toISOString();
        await writeFile(reportPath(arg),JSON.stringify(report,null,2),{mode:0o600});
        notify(arg+' benchmark finished.',win);
        return report;
      }
      case 'export': {
        const out = await dialog.showSaveDialog(win,{defaultPath:'Prop Dragon measurements.json',
          filters:[{name:'JSON report',extensions:['json']}]});
        if (!out.canceled) {
          await writeFile(out.filePath,JSON.stringify(await reports(),null,2)+'\n');
          shell.showItemInFolder(out.filePath);
          return true;
        }
      }
    }
  } catch (err) {
    throw err instanceof Friendly ? err : new Friendly(failures[name]);
  } finally { busy = ''; }
}

async function start() {
  await mkdir(state,{mode:0o700,recursive:true});
  if ((await stat(state)).mode & 0o022) throw Error('Unsafe state permissions');
  session.defaultSession.setPermissionRequestHandler((_wc,_p,done)=>done(false));
  configureSession(session.fromPartition(partition));
  win = new BrowserWindow({title:'Prop Dragon',width:1500,height:956,minWidth:1050,minHeight:710,
    backgroundColor:'#131619',show:false,webPreferences:{...preferences,partition,preload:path.join(__dirname,'preload.cjs')}});
  lockWindow(win);
  win.on('close',e=>{if (!closing) {e.preventDefault();win.hide();}});
  watchReviews();
  ipcMain.handle('desktop',async (event,command,arg)=>{
    if (event.sender!==win.webContents || !event.senderFrame || event.senderFrame!==win.webContents.mainFrame ||
        !permits(event.senderFrame.url,homePage,url+'/',native.online(),command,arg))return {error:'Unavailable.'};
    if(command==='start'){void openStudio();return {};}
    try {return {value:await action(command,arg)};}
    catch (err) {return {error:err instanceof Friendly ? err.message : 'Could not check local services.'};}
  });
  function settings(tab) {
    showWindow();
    if(win.webContents.getURL()===url+'/')win.webContents.send('settings',tab);
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Prop Dragon',submenu:[
      {role:'about'},{type:'separator'},
      {label:'Settings…',accelerator:'CmdOrCtrl+,',click:()=>settings('General')},
      {type:'separator'},{role:'services'},{type:'separator'},{role:'hide'},{role:'hideOthers'},
      {role:'unhide'},{type:'separator'},{role:'quit'}]},
    {label:'File',submenu:[
      {label:'Performance…', accelerator:'CmdOrCtrl+Shift+D',click:()=>settings('Performance')},
      {role:'close'}]}, {role:'editMenu'},
    {label:'View',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
    {role:'windowMenu'}
  ]));
  app.on('activate',showWindow);
  await showStartup();
  await openStudio();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{if (win) showWindow();});
  app.on('before-quit',e=>{
    if (busy) {e.preventDefault();showWindow();return;}
    if(native.online()&&!closing){
      e.preventDefault();
      void (async()=>{
        try{
          await idle();
          closing=true;
          await native.stop();
          app.quit();
        }catch{dialog.showErrorBox('Copper is busy','Finish or cancel the current review before quitting.');}
      })();
      return;
    }
    closing = true;
  });
  app.whenReady().then(start).catch(()=>{
    dialog.showErrorBox('Prop Dragon','Could not open the local workspace. Check Application Support permissions.');
    app.exit(1);
  });
}
