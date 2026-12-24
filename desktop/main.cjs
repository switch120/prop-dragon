'use strict';
const {app, BrowserWindow, dialog, ipcMain, Menu, Notification, session, shell} = require('electron');
const {readFile, writeFile, mkdir, stat} = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {host, origin:dockerOrigin, getJSON:dockerJSON, completed, parseReport} = require('./host.cjs');

const root = app.isPackaged ? path.join(process.resourcesPath,'studio') : path.dirname(__dirname);
const homePage = pathToFileURL(path.join(__dirname,'index.html')).href;
const inbox = '/api/copper/library/activity/inbox';
const state = path.join(app.getPath('userData'),'studio');
const local = host(root,state,app.getPath('home'),app.getPath('temp'));
const tools = ['Blender','Godot'];
const windows = new Map();
const preferences = {contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,webviewTag:false};
let launcher, busy = '', closing = false, restarting = false;
const native=require('./native.cjs').service(root,path.join(app.getPath('userData'),'native'),
  app.getPath('home'),19150,()=>{
    if(!restarting)windows.get('native')?.destroy();
  });
const origin=which=>which==='native'?'http://127.0.0.1:19150':dockerOrigin(which);
async function getJSON(which,route){
  if(which!=='native')return dockerJSON(which,route);
  if(!native.online())throw Error('Offline');
  const response=await fetch(origin(which)+route,{redirect:'error',headers:{'X-Desktop-Session':native.key},signal:AbortSignal.timeout(3500)});
  if(!response.ok)throw Error('Native service unavailable');
  return response.json();
}

function showHome() {
  launcher.show();
  launcher.focus();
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

async function openStudio(which) {
  const url = origin(which);
  if (which==='native'?!native.online():!await local.available(which)) throw Error('Offline');
  if (windows.has(which)) {
    const win = windows.get(which);
    win.show();win.focus();return;
  }
  // The HTTP renderer has no preload and no desktop privileges. Only the
  // bundled file window can request work from the host.
  const partition = 'persist:studio-'+which;
  const store = session.fromPartition(partition);
  if(which==='native'){
    store.webRequest.onBeforeSendHeaders((details,done)=>{
      if(['blob:','data:'].includes(new URL(details.url).protocol))return done({});
      if(!native.online()||new URL(details.url).origin!==url)return done({cancel:true});
      details.requestHeaders['X-Desktop-Session']=native.key;
      done({requestHeaders:details.requestHeaders});
    });
  }
  store.setPermissionCheckHandler((_wc,permission,requester) =>
    permission === 'media' && requester === url);
  store.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (permission !== 'media' || !details.isMainFrame || wc.getURL() !== url + '/' ||
        !details.mediaTypes?.length || details.mediaTypes.some(t => !['audio','video'].includes(t))) return done(false);
    const devices = details.mediaTypes.map(t=>t==='audio'?'microphone':'camera').join(' and ');
    const result = await dialog.showMessageBox({message:'Allow this studio to use your '+devices+'?',
      buttons:['Cancel','Allow recording'],defaultId:0,cancelId:0});
    done(result.response === 1);
  });
  const win = new BrowserWindow({width:1500,height:956,minWidth:1050,minHeight:710,
    backgroundColor:'#131619',show:false,webPreferences:{...preferences,partition}});
  lockWindow(win);
  windows.set(which,win);
  let prior, reading = false;
  async function poll() {
    if (reading || win.isDestroyed()) return;
    reading = true;
    try {
      const items = await getJSON(which,inbox);
      if (completed(prior,items)) notify('Copper finished a review. Check your activity.',win);
      prior = new Set(items.filter(n=>n.review && n.working).map(n=>n.id));
    } catch { /* tolerate a restarting service */ }
    finally { reading = false; }
  }
  const timer = setInterval(poll,6000);
  win.on('closed',()=>{clearInterval(timer);windows.delete(which);});
  try {
    await win.loadURL(url + '/');
    win.show();
    void poll();
  } catch (err) { if (!win.isDestroyed()) win.destroy();throw err; }
}

async function confirm(message,detail,button) {
  return (await dialog.showMessageBox(launcher,{type:'question',message,detail,
    buttons:['Cancel',button],defaultId:0,cancelId:0})).response === 1;
}

async function idle() {
  if ((await getJSON('native',inbox)).some(n=>n.working))
    throw new Friendly('Copper is still working. Wait for it to finish, then try again.');
}

async function addProject() {
  const pick = await dialog.showOpenDialog(launcher,{title:'Choose a Godot project folder',properties:['openDirectory']});
  if (pick.canceled) return;
  const dir = pick.filePaths[0];
  if (!await confirm('Register '+path.basename(dir)+' read-only?',
    'Desktop will index the project locally. Automatic cloud tagging is off.','Add project')) return;
  await idle();
  try { await native.add(dir); }
  catch {throw new Friendly('Choose a separate game folder with a regular project.godot file.');}
  restarting=true;
  try {await native.stop();await native.start();}
  finally {restarting=false;if(!native.online())windows.get('native')?.destroy();}
  // Angular refreshes the list in place. Reload would discard unsaved local takes.
  await openStudio('native');
}

async function render() {
  const source = await dialog.showOpenDialog(launcher,{title:'Choose a trusted, self-contained GLB',
    properties:['openFile'],filters:[{name:'glTF binary',extensions:['glb']}]});
  if (source.canceled) return;
  const target = await dialog.showOpenDialog(launcher,{title:'Choose a destination outside your game',
    properties:['openDirectory','createDirectory']});
  if (target.canceled) return;
  const result = await local.render(source.filePaths[0],target.filePaths[0]);
  shell.showItemInFolder(result.folder);
  notify('Native Blender render complete.',launcher);
  return {seconds:result.seconds,triangles:result.triangles};
}

const reportPath = name => path.join(state,name+'.json');
class Friendly extends Error {}
const failures = {
  start:'Startup failed. Check available disk space and port 19150.',
  stop:'Could not stop the Desktop service. Try again.',
  add:'Could not refresh the project mounts. Check the selected folder.',
  render:'Blender could not render the file. Choose a self-contained GLB under 64 MiB and a writable destination outside any game.',
  compare:'The comparison did not finish. Check the native application and Docker worker, then retry.',
  open:'This installation is unavailable. Check Docker and refresh the status.',
  export:'Could not save the report. Choose a writable destination outside any game.'
};

async function reports() {
  const result = {};
  for (const name of tools) {
    try {result[name] = parseReport(await readFile(reportPath(name),'utf8'),name);}
    catch { /* empty or incomplete review */ }
  }
  return result;
}

async function action(name, arg) {
  if (name === 'status') return {...await local.status(), reports:await reports(),busy,native:native.online()};
  if (busy || !Object.hasOwn(failures,name)) throw new Friendly('Another task is running.');
  busy = name;
  try {
    switch (name) {
      case 'start':
        if (!native.online()) await native.start();
        return await openStudio('native');
      case 'open': return await openStudio(arg);
      case 'stop':
        if (!await confirm('Stop the Desktop service?', 'The studio window will close. Export unsaved recordings and drafts first. Projects and review history will be preserved.','Stop')) return;
        if (native.online()) await idle();
        await native.stop();
        windows.get('native')?.close();return;
      case 'add': return await addProject();
      case 'render': return await render();
      case 'compare': {
        if (!tools.includes(arg)) throw Error();
        const report = await local.compare(arg,line=>launcher.webContents.send('progress',line));
        report.measuredAt = new Date().toISOString();
        await writeFile(reportPath(arg),JSON.stringify(report,null,2),{mode:0o600});
        notify(arg+' comparison finished.',launcher);
        return;
      }
      case 'export': {
        const out = await dialog.showSaveDialog(launcher,{defaultPath:'Prop Dragon measurements.json',
          filters:[{name:'JSON report',extensions:['json']}]});
        if (!out.canceled) {
          await writeFile(out.filePath,JSON.stringify(await reports(),null,2)+'\n');
          shell.showItemInFolder(out.filePath);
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
  launcher = new BrowserWindow({title:'Prop Dragon Desktop',width:1020,height:790,minWidth:820,minHeight:670,
    backgroundColor:'#131619',show:false,webPreferences:{...preferences,preload:path.join(__dirname,'preload.cjs')}});
  lockWindow(launcher);
  launcher.on('close',e=>{if (!closing) {e.preventDefault();launcher.hide();}});
  ipcMain.handle('desktop',async (event,command,arg)=>{
    if (event.sender !== launcher.webContents || event.senderFrame !== launcher.webContents.mainFrame ||
        event.senderFrame.url !== homePage || typeof command !== 'string') return {error:'Unavailable.'};
    try {return {value:await action(command,arg)};}
    catch (err) {return {error:err instanceof Friendly ? err.message : 'Could not check local services.'};}
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {role:'appMenu'}, {label:'File',submenu:[
      {label:'Desktop & Benchmarks', accelerator:'CmdOrCtrl+Shift+D',click:showHome},
      {role:'close'}]}, {role:'editMenu'},
    {label:'View',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},
    {role:'windowMenu'}
  ]));
  await launcher.loadFile(path.join(__dirname,'index.html'));
  showHome();
  app.on('activate',showHome);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{if (launcher) showHome();});
  app.on('before-quit',e=>{
    if (busy) {e.preventDefault();showHome();return;}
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
