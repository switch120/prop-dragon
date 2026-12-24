'use strict';
const {app, BrowserWindow, dialog, ipcMain, Menu, Notification, safeStorage, session, shell} = require('electron');
const {readFile, writeFile, mkdir, stat} = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {host, completed, parseReport, permits, sourceLink, previewHeaders} = require('./host.cjs');
const {createRequire} = require('node:module');
const {bindProfile, service} = require('./native.cjs');
const {createAuth} = require('./auth.cjs');
const {sessionStore} = require('./session-store.cjs');

const root = app.isPackaged ? path.join(process.resourcesPath,'studio') : path.dirname(__dirname);
const homePage = pathToFileURL(path.join(__dirname,'index.html')).href;
const inbox = '/api/copper/library/activity/inbox';
const state = path.join(app.getPath('userData'),'studio');
const local = host(root,app.getPath('home'),app.getPath('temp'));
const tools = ['Blender','Godot'];
const partition = 'persist:studio-native';
const url = 'http://127.0.0.1:19150';
const preferences = {contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,webviewTag:false};
let win, busy = '', closing = false, auth, unlocked = false, locking;
const profile = path.join(app.getPath('userData'),'native');
const native = service(root,profile,app.getPath('home'),19150);
const authenticated = () => unlocked && auth.valid();
const usable = () => authenticated() && native.online();
async function getJSON(route){
  if(!usable())throw Error('Offline');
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
  win.webContents.setWindowOpenHandler(({url:href}) => {
    if(usable()&&win.webContents.getURL()===url+'/'&&sourceLink(href))void shell.openExternal(href).catch(()=>{});
    return {action:'deny'};
  });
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
    if(!usable()||details.webContentsId!==win.webContents.id)return done({cancel:true});
    if(target.origin!==url){
      // The native page's CSP and API both require operator approval for previews.
      const requestHeaders=win.webContents.getURL()===url+'/'&&previewHeaders(details);
      return done(requestHeaders?{requestHeaders}:{cancel:true});
    }
    details.requestHeaders['X-Desktop-Session']=native.key;
    done({requestHeaders:details.requestHeaders});
  });
  store.setPermissionCheckHandler((_wc,permission,requester) =>
    usable() && permission === 'media' && requester === url);
  store.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (wc!==win.webContents || !usable() || permission !== 'media' || !details.isMainFrame || wc.getURL() !== url + '/' ||
        !details.mediaTypes?.length || details.mediaTypes.some(t => !['audio','video'].includes(t))) return done(false);
    const devices = details.mediaTypes.map(t=>t==='audio'?'microphone':'camera').join(' and ');
    const result = await dialog.showMessageBox({message:'Allow this studio to use your '+devices+'?',
      buttons:['Cancel','Allow recording'],defaultId:0,cancelId:0});
    done(result.response === 1 && usable());
  });
}

function watchReviews() {
  let prior, reading = false;
  async function poll() {
    if (reading || win.isDestroyed() || !usable()) return;
    reading = true;
    try {
      const items = await getJSON(inbox);
      if (usable() && auth.notifyReviews() && completed(prior,items)) notify('Copper finished a review. Check your activity.',win);
      prior = new Set(items.filter(n=>n.review && n.working).map(n=>n.id));
    } catch { /* tolerate a restarting service */ }
    finally { reading = false; }
  }
  const timer = setInterval(poll,6000);
  win.once('closed',()=>clearInterval(timer));
}

async function showStartup(message) {
  await win.loadURL(homePage);
  win.webContents.navigationHistory.clear();
  win.show();
  if(message)win.webContents.send('startup',message);
}

async function openStudio(restore,remember) {
  if(!auth)throw new Friendly('Account setup is missing. Reinstall Prop Dragon or contact support.');
  if(restore&&(locking||busy))return false;
  if(busy||closing||locking||unlocked)throw new Friendly('Another task is running. Please try again shortly.');
  busy='login';
  try {
    let member;
    try {
      member=await auth.login({restore,remember,accept:verified=>{
        busy='start';
        win.webContents.send('opening');
        showWindow();
        return bindProfile(profile,verified.id,()=>confirm('Link this Mac’s existing studio to '+verified.email+'?',
          'This account will have access to your local projects, drafts and configured providers. Other accounts will need a separate macOS profile.',
          'Link studio'));
      }});
    }catch(err){throw new Friendly(err.message);}
    if(!member)return false;
    if(!auth.valid()||closing)throw new Friendly('Your sign-in expired. Try again.');
    unlocked=true;
    await native.start();
    if(!authenticated())throw new Friendly('Sign in again to continue.');
    await win.loadURL(url+'/');
    return true;
  } catch (err) {
    unlocked=false;
    await Promise.all([auth.close(),native.stop()]);
    const message=err instanceof Friendly?err.message:'Could not start Studio. Check free disk space, profile permissions and port 19150.';
    if(!closing&&win.webContents.getURL()!==homePage)await showStartup(message);
    throw new Friendly(message);
  } finally {busy='';}
}

// Lock immediately, even if the provider is unreachable or a local process is busy.
function lockStudio(message) {
  if(locking||!unlocked)return locking;
  unlocked=false;
  locking=Promise.all([auth.signOut().catch(()=>{
    win.webContents.send('startup','Could not remove the saved sign-in. Check this Mac’s file permissions.');
  }),native.stop(),showStartup(message)]).finally(()=>{locking=undefined;});
  return locking;
}

async function account(command,arg) {
  try {
    if(command==='member')return await auth.check();
    if(command==='remembered')return auth.remembered();
    if(command==='remember')return await auth.remember(arg);
    if(command==='saveProfile')return await auth.saveProfile(arg);
    if(command==='members')return await auth.members(arg);
    if(command==='consent')return await auth.consent(arg);
    if(command==='manage')return await auth.manage(arg);
  } catch(err) {
    if(!auth.valid()&&!closing)await lockStudio(err.message);
    throw new Friendly(err.message);
  }
}

function watchAccount(){
  let checking=false;
  async function check(){
    if(!unlocked||closing||checking)return;
    checking=true;
    try {await account('member');}
    catch { /* A transient outage is bounded by token expiry. */ }
    finally {checking=false;}
  }
  const timer=setInterval(check,60_000);
  win.on('focus',()=>{if(unlocked&&!authenticated())void check();});
  win.once('closed',()=>clearInterval(timer));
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
  if(!authenticated())throw new Friendly('Please sign in again.');
  await native.start();
  return true;
}

async function render() {
  const source = await dialog.showOpenDialog(win,{title:'Choose a trusted, self-contained GLB',
    properties:['openFile'],filters:[{name:'glTF binary',extensions:['glb']}]});
  if (source.canceled) return;
  const target = await dialog.showOpenDialog(win,{title:'Choose a destination outside your game',
    properties:['openDirectory','createDirectory']});
  if (target.canceled || !authenticated()) return;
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
  signOut:'Could not sign out. Try again.',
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
  if(['member','members','consent','manage','saveProfile','remember','remembered'].includes(name))return account(name,arg);
  if (name === 'status') return {...await local.status(), reports:await reports(),busy,native:native.online(),version:app.getVersion()};
  if (busy || closing || !Object.hasOwn(failures,name)) throw new Friendly('Another task is running.');
  busy = name;
  try {
    switch (name) {
      case 'recover':
        if(!native.online())await native.start();
        return true;
      case 'signOut':
      case 'stop':{
        const stop=name==='stop';
        if (!await confirm(stop?'Stop Studio and sign out?':'Sign out of Prop Dragon?',
          'This stops the local service. Export unsaved recordings and drafts first. Projects and review history will be preserved.',
          stop?'Stop':'Sign out')) return false;
        if (native.online()) await idle();
        await lockStudio('You’re signed out.');
        return true;
      }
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
        if (!out.canceled && authenticated()) {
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
  try {
    const jose=createRequire(path.join(root,'package.json'))('jose');
    const config=require('./identity.json');
    auth=createAuth(config,{jose,store:sessionStore(state,config,safeStorage),openExternal:href=>shell.openExternal(href)});
  } catch { /* Never start an anonymous studio with missing or invalid configuration. */ }
  session.defaultSession.setPermissionRequestHandler((_wc,_p,done)=>done(false));
  configureSession(session.fromPartition(partition));
  win = new BrowserWindow({title:'Prop Dragon',width:1500,height:956,minWidth:1050,minHeight:710,
    backgroundColor:'#131619',show:false,webPreferences:{...preferences,partition,preload:path.join(__dirname,'preload.cjs')}});
  lockWindow(win);
  win.webContents.on('did-start-navigation',()=>{
    if(busy==='login')auth.cancel();
  });
  win.on('close',e=>{if (!closing) {e.preventDefault();win.hide();}});
  watchReviews();
  watchAccount();
  ipcMain.handle('desktop',async (event,command,arg)=>{
    if (event.sender!==win.webContents || !event.senderFrame || event.senderFrame!==win.webContents.mainFrame ||
        !permits(event.senderFrame.url,homePage,url+'/',native.online(),command,arg,authenticated()))return {error:'Unavailable.'};
    if(command==='cancel'){
      if(busy!=='login')return {error:'Finishing sign-in…'};
      auth.cancel();return {};
    }
    try {
      if(command==='start'||command==='resume')return {value:await openStudio(command==='resume',arg)};
      return {value:await action(command,arg)};
    }
    catch (err) {return {error:err instanceof Friendly ? err.message : 'Could not check local services.'};}
  });
  function settings(tab) {
    showWindow();
    if(authenticated()&&win.webContents.getURL()===url+'/')win.webContents.send('settings',tab);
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
  await showStartup(auth?undefined:'Account setup is missing. Reinstall Prop Dragon or contact support.');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{if (win) showWindow();});
  app.on('before-quit',e=>{
    if(closing)return;
    if(busy==='login'){closing=true;auth.cancel();return;}
    // A user can quit as soon as the sign-in page reappears, while the
    // previous session is still revoking its refresh token and stopping.
    if(locking){
      e.preventDefault();
      closing=true;
      void locking.then(()=>app.quit(),()=>app.quit());
      return;
    }
    if (busy) {e.preventDefault();showWindow();return;}
    if(unlocked||native.online()){
      e.preventDefault();
      void (async()=>{
        try{
          if(usable())await idle();
          closing=true;
          unlocked=false;
          await Promise.all([auth?.close(),native.stop()]);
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
