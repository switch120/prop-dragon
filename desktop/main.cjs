'use strict';
const {app, BrowserWindow, dialog, ipcMain, Menu, Notification, safeStorage, screen, session, shell} = require('electron');
const {readFile, writeFile, mkdir, stat} = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {host, completed, parseReport, permits, accountChange, sourceLink, previewHeaders,exitPrompt} = require('./host.cjs');
const {createRequire} = require('node:module');
const {memberWorkspace, service} = require('./native.cjs');
const {preference,savePreference}=require('./provider.cjs');
const {openingBounds,rememberSize,openingDisplay,rememberDisplay}=require('./window-size.cjs');
const localOnly=require('./package.json').localOnly===true;
const localActions=new Set(['resume','start','status','render','add','creationImport','assetHistory','foundation','revealGame','playGame','playtestPreset','joinImport','stopGame','backgroundImport','pauseImport','gameChanges','compare','export','recover','stop','provider','companion','readPaste']);
const {createHistory,HistoryError}=require('./asset-history.cjs');
const history=createHistory();
const creationImport=require('./creation-import.cjs').importer();
const canReadPaste=process.platform==='darwin'&&app.isPackaged;

const root = app.isPackaged ? path.join(process.resourcesPath,'studio') : path.dirname(__dirname);
const homePage = pathToFileURL(path.join(__dirname,'index.html')).href;
const inbox = '/api/copper/library/activity/inbox';
const state = path.join(app.getPath('userData'),'studio');
const local = host(root,app.getPath('home'),app.getPath('temp'));
const tools = ['Blender','Godot'];
let partition = 'persist:studio-native';
const url = 'http://127.0.0.1:19150';
const preferences = {contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,webviewTag:false};
let win, busy = '', closing = false, auth, unlocked = false, locking;
let profile = path.join(app.getPath('userData'),'native');
let reportDirectory=state;
const {importMonitor,identity:folderIdentity}=require('./import-monitor.cjs');
const imports=importMonitor();
const withImports=status=>({...status,watching:imports.projects()});
function gameStatus(status){
  if(unlocked&&win&&!win.isDestroyed()&&win.webContents.getURL()===url+'/')win.webContents.send('game-state',withImports(status));
}
const {gameSessions,playDialog,playtestPreset,registered}=require('./game-runner.cjs');
const runner=gameSessions(gameStatus,{
  catalogRevision:async id=>{
    const row=await getJSON('/api/projects').then(rows=>rows.find(p=>p.id===id)).catch(()=>null);
    return row&&!row.failed?row.revision:undefined;
  },
  stage:(...args)=>createRequire(path.join(root,'package.json'))('./dist/api/sandbox-stage.js').stage(...args)});
let native = createService();
function createService(home=app.getPath('home')){
  return service(root,profile,home,19150,undefined,localOnly?undefined:dispatch);
}
async function dispatch(message){
  const source=native;
  if(!usable())throw Error('Sign in again.');
  const result=await auth.agent(message);
  if(source===native&&usable())win?.webContents.send('usage-changed');
  return result;
}
const authenticated = () => unlocked && (localOnly||auth?.valid());
const usable = () => authenticated() && native.online();
const copper=require('./companion.cjs').companion(require('electron'),
  ()=>!closing&&usable()&&win&&!win.isDestroyed()&&win.webContents.getURL()===url+'/',
  ()=>{showWindow();win.webContents.send('companion','ask');},
  event=>win.webContents.send('companion',event));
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
    if(usable()&&win.webContents.getURL()===url+'/'&&sourceLink(href)){
      if(!localOnly&&/\/studio#plans(?:-annual)?$/.test(href))win.webContents.send('usage-changed','plans');
      void shell.openExternal(href).catch(()=>{});
    }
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
    if(!usable()||store!==win.webContents.session||details.webContentsId!==win.webContents.id)return done({cancel:true});
    if(target.origin!==url){
      // The native page's CSP and API both require operator approval for previews.
      const requestHeaders=win.webContents.getURL()===url+'/'&&previewHeaders(details);
      return done(requestHeaders?{requestHeaders}:{cancel:true});
    }
    details.requestHeaders['X-Desktop-Session']=native.key;
    done({requestHeaders:details.requestHeaders});
  });
  store.setPermissionCheckHandler((_wc,permission,requester) =>
    usable() && store===win.webContents.session && permission === 'media' && requester === url);
  store.setPermissionRequestHandler(async (wc, permission, done, details) => {
    if (wc!==win.webContents || !usable() || permission !== 'media' || !details.isMainFrame || wc.getURL() !== url + '/' ||
        !details.mediaTypes?.length || details.mediaTypes.some(t => !['audio','video'].includes(t))) return done(false);
    const devices = details.mediaTypes.map(t=>t==='audio'?'microphone':'camera').join(' and ');
    const result = await dialog.showMessageBox({message:'Allow this studio to use your '+devices+'?',
      buttons:['Cancel','Allow recording'],defaultId:0,cancelId:0});
    done(result.response === 1 && usable() && wc===win.webContents);
  });
}

function historyContext(background=false){
  const home=profile,source=native,studio=win;
  const active=()=>home===profile&&source===native&&win===studio&&!closing&&!locking&&usable()&&
    !studio.isDestroyed()&&studio.webContents.getURL()===url+'/';
  return {home,active,
    yieldWork:()=>background&&(!!busy||!!accountWrites||runner.state().phase!=='idle'),
    catalog:(id,since)=>getJSON('/api/projects/'+id+(since?'?since='+encodeURIComponent(since):'')),
    confirm:(message,detail,button)=>active()?confirm(message,detail,button):false,
    async savePath(name){
      if(!active())return;
      const extension=path.extname(name);
      const pick=await dialog.showSaveDialog(studio,{title:'Save a separate version outside the game folder',
        defaultPath:path.join(app.getPath('downloads'),path.basename(name,extension)+' - recovered'+extension),
        filters:[{name:'Asset',extensions:[extension.slice(1)]}]});
      if(!pick.canceled&&active())return pick.filePath;
    }
  };
}
async function importAction(arg){
  const ctx=historyContext();
  const exclusive=!['status','inspect'].includes(arg.action);
  if(!ctx.active()||exclusive&&(busy||accountWrites))throw new Friendly('Wait for the current task to finish.');
  const check=async()=>{
    if(!ctx.active()||runner.state().phase!=='idle')throw new Friendly('Close the game and let any running import finish before changing game files.');
    await idle();
    if(!ctx.active())throw new Friendly('The workspace changed. Reopen My Creations.');
  };
  if(exclusive)busy='creationImport';
  try{
    if(['undo','apply'].includes(arg.action))await check();
    return await creationImport.run({...ctx,appData:app.getPath('userData'),idle:check,
      async choose(name){
        const pick=await dialog.showSaveDialog(win,{title:'Save a portable model outside the game folder',
          defaultPath:path.join(app.getPath('downloads'),name),filters:[{name:'glTF model',extensions:['glb']}]});
        if(!pick.canceled)return pick.filePath;
      }},arg);
  }catch(e){
    if(e instanceof Friendly)throw e;
    throw new Friendly(e instanceof Error&&!e.code&&e.message?e.message.slice(0,400):'Check the linked game folder and available space, then try again.');
  }finally{if(exclusive)busy='';}
}
async function historyAction(arg){
  const ctx=historyContext();
  const exclusive=['restore','save','limit','clear'].includes(arg.action);
  if(!ctx.active()||exclusive&&(busy||accountWrites))throw new Friendly('Wait for the current task to finish.');
  if(arg.action==='restore'&&runner.state().phase!=='idle')throw new Friendly('Stop the import or game before restoring an asset.');
  if(exclusive)busy='assetHistory';
  try{
    if(arg.action==='restore')await idle();
    return await history.request(ctx,arg);
  }catch(e){
    if(e instanceof Friendly)throw e;
    throw new Friendly(e instanceof HistoryError?e.message:'Unable to access history. Check the original folder and available disk space.');
  }finally{if(exclusive)busy='';}
}

function watchReviews() {
  let prior, reading = false;
  async function poll() {
    if (reading || win.isDestroyed() || !usable()) return;
    reading = true;
    try {
      const items = await getJSON(inbox);
      if (usable() && (localOnly||auth.notifyReviews()) && completed(prior,items)){
        copper.celebrate();
        notify('Copper finished a review. Check your activity.',win);
      }
      prior = new Set(items.filter(n=>n.review && n.working).map(n=>n.id));
      if(!items.some(n=>n.working))await pollImports();
    } catch { /* tolerate a restarting service */ }
    finally { reading = false; }
  }
  const timer = setInterval(poll,6000);
  // No import trust is needed to archive files. This poll never starts Godot.
  const captures=setInterval(()=>{
    const ctx=historyContext(true);
    if(ctx.active()&&!ctx.yieldWork())void history.poll(ctx).catch(()=>{ /* History reports access errors on open. */ });
  },3000);
  win.once('closed',()=>{clearInterval(timer);clearInterval(captures);});
}

async function showStartup(message) {
  await win.loadURL(homePage);
  win.webContents.navigationHistory.clear();
  win.show();
  const notice=await message;
  if(notice)win.webContents.send('startup',notice);
}

async function openStudio(restore,remember) {
  if(!auth&&!localOnly)throw new Friendly('Account setup is missing. Reinstall Prop Dragon or contact support.');
  // The startup page requests resume while sign-out is still in progress.
  // Keep its controls disabled and never restore the departing account.
  if(restore&&locking){await locking;return false;}
  if(restore&&busy)return false;
  if(busy||closing||locking||unlocked)throw new Friendly('Another task is running. Please try again shortly.');
  busy='login';
  try {
    if(localOnly){
      busy='start';
      // A local build must never open the connected app's bound catalog.
      if(await stat(path.join(profile,'member-id')).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;}))
        throw new Friendly('Choose a separate profile for Prop Dragon Local.');
      await native.start();
      await imports.restore(profile);
      unlocked=true;
      await win.loadURL(url+'/');
      return true;
    }
    let member,workspace;
    try {
      member=await auth.login({restore,remember,accept:async verified=>{
        busy='start';
        win.webContents.send('opening');
        showWindow();
        workspace=await memberWorkspace(app.getPath('userData'),verified.id,()=>confirm('Link this Mac’s existing studio to '+verified.email+'?',
          'This account will have access to your local projects, drafts and configured providers. Other accounts will open separate workspaces.',
          'Link studio'));
        return !!workspace;
      }});
    }catch(err){throw new Friendly(err.message);}
    if(!member)return false;
    if(!auth.valid()||closing)throw new Friendly('Your sign-in expired. Try again.');
    profile=workspace.profile;
    reportDirectory=workspace.home||state;
    native=createService(workspace.home);
    lastReport='';nextAutomaticReport=0;
    unlocked=true;
    await native.start();
    await imports.restore(profile);
    if(!authenticated())throw new Friendly('Sign in again to continue.');
    if(workspace.partition!==partition)openWindow(workspace.partition);
    await win.loadURL(url+'/');
    showWindow();
    return true;
  } catch (err) {
    unlocked=false;
    imports.clear();
    await Promise.all([auth?.close(),native.stop()]);
    const message=err instanceof Friendly?err.message:'Could not start Studio. Check free disk space, profile permissions and port 19150.';
    if(!closing&&win.webContents.getURL()!==homePage)await showStartup(message);
    throw new Friendly(message);
  } finally {busy='';}
}

// Lock immediately, even if the provider is unreachable or a local process is busy.
function lockStudio(message) {
  creationImport.reset();
  if(locking||!unlocked)return locking;
  unlocked=false;
  copper.dock();
  imports.clear();
  runner.clear();
  try{runner.stopAll();}catch{/* Lock the session even if Godot is offline. */}
  // Replace the old workspace immediately. Both the notice and the resume
  // reply can enable login, so neither may arrive before cleanup finishes.
  const cleanup=Promise.all([syncing?.catch(()=>{}),auth.signOut().catch(()=>{
    message='Could not remove the saved sign-in. Check this Mac’s file permissions.';
  }),native.stop()]).then(()=>message);
  locking=Promise.all([cleanup,showStartup(cleanup)]).finally(()=>{locking=undefined;});
  return locking;
}

async function account(command,arg) {
  try {
    if(command==='workspace'){
      const source=native,home=profile;
      if(arg.op==='editFolder'||arg.op==='editFiles'){
        const local=require('./native.cjs');
        try{
          const data=await local[arg.op](home,arg.key);
          if(source!==native||!usable())throw Error();
          if(arg.op==='editFiles')return {files:data};
          if(await shell.openPath(data))throw Error();
          return {opened:true};
        }catch{throw new Friendly('Check your edits folder. Use regular files up to 60 MiB total and finish saving before attaching.');}
      }
      const {portable,...request}=arg;
      const result=await auth.workspace(request);
      if(source!==native||!usable())throw new Friendly('Workspace closed.');
      if(arg.op==='organize'||arg.op==='tune'||arg.op==='concept')win.webContents.send('usage-changed');
      if(portable===true||!['creation','duplicate','revise','rollback'].includes(arg.op))return result;
      try{return await require('./native.cjs').keepCreation(home,result);}
      catch{throw new Friendly('Cloud version available. Could not update the local copy. Check disk space and local file changes, then reopen My Creations.');}
    }
    if(command==='cloud')return await auth.cloud(arg);
    if(command==='testRefill')return await auth.testRefill(arg);
    if(command==='member')return await auth.check();
    if(command==='remembered')return auth.remembered();
    if(command==='remember')return await auth.remember(arg);
    if(command==='saveProfile')return await auth.saveProfile(arg);
    if(command==='generation')return await auth.generation();
    if(command==='saveGeneration')return await auth.saveGeneration(arg);
    if(command==='members')return await auth.members(arg);
    if(command==='consent')return await auth.consent(arg);
    if(command==='manage')return await auth.manage(arg);
  } catch(err) {
    if(!auth.valid()&&!closing)await lockStudio(err.message);
    throw new Friendly(err.message);
  }
}

// The session check runs every minute. Keep metering independent of both
// prompt count and that heartbeat, including when the network is down.
let lastReport='',syncing,nextAutomaticReport=0;
async function syncUsage(automatic=false){
  if(syncing)return syncing;
  const action=async()=>{
    try{
      if(automatic&&Date.now()<nextAutomaticReport)return;
      nextAutomaticReport=Date.now()+15*60_000;
      const report=await getJSON('/api/metrics/usage');
      const key=JSON.stringify(report);
      if(automatic&&(!report.days.length||key===lastReport))return;
      // An unchanged report needs only the read-only balance endpoint on return.
      const result=await auth.usage(key===lastReport?{...report,days:[]}:report);
      lastReport=result.pending?'':key;
      return result;
    }catch{
      if(!auth.valid()&&!closing&&!locking)void lockStudio('Sign in again to continue.');
      throw new Friendly('Could not sync usage.');
    }
  };
  syncing=action();
  try{return await syncing;}finally{syncing=undefined;}
}
function watchAccount(target){
  let checking=false;
  const active=()=>target===win&&!closing&&usable()&&target.webContents.getURL()===url+'/';
  async function check(){
    if(target!==win||!unlocked||closing||checking)return;
    const source=native;
    checking=true;
    try {
      const member=await account('member');
      if(source!==native||!active())return;
      // A late payment, cancellation or remote change may arrive after focus.
      // The profile is a hint to re-read usage, never an entitlement grant.
      target.webContents.send('usage-changed',{plan:member.plan});
      await syncUsage(true);
    }
    catch { /* A transient outage is bounded by token expiry. */ }
    finally {checking=false;}
  }
  const timer=setInterval(check,60_000);
  target.on('focus',()=>{
    if(unlocked&&!authenticated())void check();
    else if(active())target.webContents.send('usage-changed','focus');
  });
  target.on('blur',()=>{if(active())target.webContents.send('usage-changed','blur');});
  target.once('closed',()=>clearInterval(timer));
}

async function confirm(message,detail,button,back='Cancel') {
  return (await dialog.showMessageBox(win,{type:'question',message,detail,
    buttons:[back,button],defaultId:0,cancelId:0})).response === 1;
}

async function confirmPlay(message,detail,button,cold,parallel=false){
  const options=playDialog(message,detail,button,cold,parallel);
  const {response,checkboxChecked}=await dialog.showMessageBox(win,options);
  if(options.buttons[response]==='Quick Play')return checkboxChecked?'quick-gpu':'quick';
  return response===1&&(checkboxChecked?'gpu':true);
}

async function idle() {
  if ((await getJSON(inbox)).some(n=>n.working))
    throw new Friendly('Copper is still working. Wait for it to finish, then try again.');
}

async function addProject() {
  const pick = await dialog.showOpenDialog(win,{title:'Choose the Godot game root containing project.godot',message:'Select the folder with project.godot. Scanning is read-only. Applying reviewed feedback requires a separate confirmation.',properties:['openDirectory']});
  if (pick.canceled) return;
  const dir = pick.filePaths[0];
  if (!await confirm('Register '+path.basename(dir)+' for scanning?',
    'Desktop scans without editing game files. Applying supported feedback requires a separate confirmation.','Add folder')) return;
  return registerGame(dir);
}

async function createGame(request){
  const pick=await dialog.showOpenDialog(win,{title:'Create local game',properties:['openDirectory','createDirectory'],
    message:'Choose a parent folder outside your games. Studio creates a new subfolder and indexes it read-only.'});
  if(pick.canceled||!authenticated())return;
  await idle();
  const bundle=app.isPackaged?path.join(__dirname,'foundation-game.cjs'):path.join(root,'.local','foundation-game.cjs');
  if(!app.isPackaged)require('./foundation-build.cjs')(bundle);
  let dir;
  try{dir=await require(bundle).createGame(pick.filePaths[0],request);}
  catch(e){
    if(e.code==='EEXIST')throw new Friendly('That folder already exists. Choose another parent folder. Existing files were left alone.');
    throw new Friendly('Choose a writable location outside an existing game. No existing files were replaced.');
  }
  shell.showItemInFolder(path.join(dir,'project.godot'));
  try{return await registerGame(dir);}
  catch{throw new Friendly('Game saved. Use Add Godot root to reconnect the new folder.');}
}

async function registerGame(dir){
  if(!authenticated())throw new Friendly('Please sign in again.');
  await idle();
  let id;
  try { id=await native.add(dir); }
  catch {throw new Friendly('Choose a separate game folder with a regular project.godot file.');}
  // Keep the current document and its unsaved takes while the catalog reconnects.
  await native.stop();
  if(!authenticated())throw new Friendly('Please sign in again.');
  await native.start();
  // A declined or unavailable optional import must not undo registration.
  try{if((await local.status()).godot)await enableImports(id);}
  catch{gameStatus({...runner.state(),error:'Project registered. Enable background imports later in Run history.'});}
  return id;
}

async function enableImports(id){
  const home=profile,source=native;
  await imports.enable(home,id,confirm,()=>home===profile&&source===native&&usable()&&!closing);
  gameStatus(runner.state());
}

async function pollImports(){
  const source=native,home=profile,window=win;
  const active=()=>source===native&&home===profile&&window===win&&usable()&&!closing&&win.webContents.getURL()===url+'/';
  await imports.poll(()=>getJSON('/api/projects'),()=>active()&&!busy&&!accountWrites&&runner.canPrepare(),
    async(id,entry)=>{
      if(entry.home!==home)throw Error();
      busy='playGame';
      try{await runner.prepare(home,id,()=>active()&&folderIdentity(entry.root)===entry.folder,entry.root);}
      finally{busy='';}
    },()=>gameStatus({...runner.state(),error:'Background imports suspended for this session. Check the folder and Godot installation.'}));
}

async function render() {
  const source = await dialog.showOpenDialog(win,{title:'Choose a trusted, self-contained GLB',
    properties:['openFile'],filters:[{name:'glTF binary',extensions:['glb']}]});
  if (source.canceled) return;
  const target = await dialog.showOpenDialog(win,{title:'Choose a destination outside your game',
    properties:['openDirectory','createDirectory']});
  if (target.canceled || !authenticated()) return;
  const result = await local.render(source.filePaths[0],target.filePaths[0]);
  // Successful manual exports bypass Copper's stage meter. Use the same
  // receipt on retry so a lost response cannot debit two renders.
  const body=JSON.stringify({event:require('node:crypto').randomUUID()});
  let recorded=false;
  for(let n=0;n<2&&usable()&&!recorded;n++){
    try{
      const res=await fetch(url+'/api/metrics/render',{method:'POST',redirect:'error',body,
        signal:AbortSignal.timeout(3500),headers:{'Content-Type':'application/json',
          'X-Copper-Action':'studio','X-Desktop-Session':native.key}});
      recorded=res.ok;
      await res.body?.cancel();
    }catch{/* The completed file is still available. */}
  }
  shell.showItemInFolder(result.folder);
  notify('Native Blender render complete.',win);
  return {seconds:result.seconds,triangles:result.triangles,recorded};
}

const reportPath = name => path.join(reportDirectory,name+'.json');
class Friendly extends Error {}
const failures = {
  provider:'Could not save the chat provider. Check your local settings.',
  recover:'Cannot reconnect. Check free disk space and port 19150.',
  stop:'Could not stop the Desktop service. Try again.',
  signOut:'Could not sign out. Try again.',
  foundation:'Could not create the local game.',
  revealGame:'Could not find project.godot. Reconnect the local game folder and try again.',
  backgroundImport:'Could not change background imports. Check the registered project folder.',
  joinImport:'That import is no longer available. Check the project and try Play game.',
  playtestPreset:'Could not save the playtest preset. Check the project folder and try again.',
  playGame:'Could not launch the selected project. Check project.godot and Godot in Applications.',
  stopGame:'Could not stop Godot. Close the game window.',
  gameChanges:'Could not verify the approval, game files or backup. Refresh Feedback and check the selected project.',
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

let accountWrites=0;
async function action(name,arg){
  if((name==='playGame'||name==='joinImport')&&accountWrites)throw new Friendly('Wait for account changes to finish before playing.');
  if(!accountChange(name,arg))return perform(name,arg);
  if(busy==='creationImport')throw new Friendly('Finish the model import before changing accounts.');
  if(busy==='assetHistory')throw new Friendly('Finish the history action before changing accounts.');
  if(busy==='playGame'||runner.state().phase!=='idle')throw new Friendly('Finish or stop the import or game before changing accounts or settings.');
  accountWrites++;
  try{return await perform(name,arg);}finally{accountWrites--;}
}
async function perform(name, arg) {
  if(name==='creationImport')return importAction(arg);
  if(name==='assetHistory')return historyAction(arg);
  if(!closing&&name==='pauseImport'){
    try{return withImports(runner.control(arg.id,arg.paused?'pause':'resume'));}catch{throw new Friendly('Could not pause or resume the import. Check its progress and try again.');}
  }
  if(!closing&&name==='stopGame'){
    try{return withImports(runner.control(arg,'stop'));}catch{throw new Friendly(failures.stopGame);}
  }
  if(name==='readPaste'&&canReadPaste){
    const studio=win;
    const text=await require('./companion.cjs').readPaste(path.join(process.resourcesPath,'../Helpers/ReadCopperPaste'),arg);
    if(win===studio&&usable())return text;
    throw Error('Studio closed');
  }
  if(name==='companion')return copper.run(arg,win);
  if(['workspace','cloud','member','members','consent','manage','saveProfile','remember','remembered','generation','saveGeneration','testRefill'].includes(name))return account(name,arg);
  if(name==='usage')return (await syncUsage())??await syncUsage();
  if (name === 'status') return {...await local.status(), reports:await reports(),provider:await preference(profile,!localOnly),busy,game:withImports(runner.state()),native:native.online(),version:app.getVersion()};
  if(!closing&&name==='playtestPreset'&&arg.preset===undefined)return playtestPreset(profile,arg.project);
  if (busy || closing || !Object.hasOwn(failures,name)) throw new Friendly('Another task is running.');
  busy = name;
  try {
    switch (name) {
      case 'backgroundImport':
        if(arg.enabled)await enableImports(arg.project);
        else{
          imports.remove(arg.project);
          runner.stopBackground(arg.project);
          gameStatus(runner.state());
        }
        return withImports(runner.state());
      case 'playtestPreset': {
        const job=runner.state();
        if(job.phase!=='idle'&&!job.progress?.background)throw new Friendly('Stop the current game before changing presets.');
        const home=profile,source=native,window=win;
        return await playtestPreset(home,arg.project,arg.preset,()=>home===profile&&source===native&&window===win&&
          !closing&&usable()&&win.webContents.getURL()===url+'/');
      }
      case 'joinImport':
        return withImports(await runner.join(arg,confirmPlay));
      case 'playGame': {
        const source=native,home=profile,window=win;
        const job=runner.state();
        if(job.phase!=='idle'&&!job.progress?.background)throw new Friendly('Stop the current game first.');
        await idle();
        return withImports(await runner.start(home,arg,confirmPlay,()=>source===native&&home===profile&&window===win&&
          !closing&&usable()&&win.webContents.getURL()===url+'/'));
      }
      case 'gameChanges': {
        if(arg.action!=='status'&&runner.state().phase!=='idle')throw new Friendly('Stop the game before applying or restoring files.');
        const source=native,home=profile,window=win;
        const active=()=>source===native&&home===profile&&window===win&&usable()&&win.webContents.getURL()===url+'/';
        const {gameChanges,InstallError}=createRequire(path.join(root,'package.json'))('./dist/api/game-changes.js');
        if(arg.action!=='status')await idle();
        try{
          return await gameChanges(home,arg,({key})=>{
            if(!active())throw Error('Closed');
            return getJSON('/api/copper/library/'+arg.project+'/feedback/approved/'+key);
          },(message,detail,button)=>active()?confirm(message,detail,button):Promise.resolve(false),active);
        }catch(error){
          if(error instanceof InstallError)throw new Friendly(error.message);
          throw error;
        }
      }
      case 'provider':
        await savePreference(profile,arg);
        return true;
      case 'recover':
        if(!native.online())await native.start();
        return true;
      case 'signOut':
      case 'stop':{
        if(localOnly){
          if(!await confirm('Quit your local studio?','Save any unfinished takes first.','Quit'))return false;
          await idle();
          setImmediate(()=>app.quit());
          return true;
        }
        const stop=name==='stop';
        const {detail,back}=exitPrompt(arg);
        if (!await confirm(stop?'Stop Studio and sign out?':'Sign out of Prop Dragon?',
          detail,stop?'Stop':'Sign out',back))return false;
        if (native.online()) await idle();
        await lockStudio('You’re signed out.');
        return true;
      }
      case 'revealGame': {
        const home=profile,studio=win;
        const {root}=await registered(home,arg);
        if(home!==profile||studio!==win||closing||!authenticated()||!native.online())throw Error();
        shell.showItemInFolder(path.join(root,'project.godot'));
        return true;
      }
      case 'foundation': return await createGame(arg);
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

// Browser storage is tied to a window's session at construction time.
// Keep the replacement hidden until the previous window has been retired.
function openWindow(next){
  copper.dock();
  const previous=win;
  const bounds=previous?.getBounds();
  const display=bounds?screen.getDisplayMatching(bounds):openingDisplay(state,screen);
  const layout=openingBounds(state,display.workArea);
  configureSession(session.fromPartition(next));
  win = new BrowserWindow({title:'Prop Dragon',...layout,...bounds,
    backgroundColor:'#131619',show:false,webPreferences:{...preferences,partition:next,
      additionalArguments:[...(localOnly?['--pd-local']:[]),...(canReadPaste?['--pd-paste-text']:[])],preload:path.join(__dirname,'preload.cjs')}});
  rememberSize(win,state,screen);
  rememberDisplay(win,state,screen);
  partition=next;
  lockWindow(win);
  win.webContents.on('render-process-gone',()=>copper.dock());
  win.webContents.on('did-start-navigation',event=>{
    if(event.isMainFrame&&!event.isSameDocument)copper.dock();
    if(busy==='login')auth.cancel();
  });
  win.on('close',e=>{if (!closing) {e.preventDefault();win.hide();}});
  watchReviews();
  if(!localOnly)watchAccount(win);
  previous?.destroy();
}

async function start() {
  await mkdir(state,{mode:0o700,recursive:true});
  if ((await stat(state)).mode & 0o022) throw Error('Unsafe state permissions');
  if(process.argv.includes('--prepare-installation')&&!localOnly){
    if(!app.isPackaged)throw Error('Package required');
    const pub=await require('./installation.cjs').prepare(state,safeStorage);
    console.log('Desktop public key '+pub);
    app.quit();
    return;
  }
  if(!localOnly)try {
    const {createAuth}=require('./auth.cjs');
    const {sessionStore}=require('./session-store.cjs');
    const {signer}=require('./installation.cjs');
    const jose=createRequire(path.join(root,'package.json'))('jose');
    const config=require('./identity.json');
    auth=createAuth(config,{jose,onLive:notice=>{
      if(usable()&&win.webContents.getURL()===url+'/')win.webContents.send('live',notice);
    },signRequest:signer(state,safeStorage),store:sessionStore(state,config,safeStorage),openExternal:href=>shell.openExternal(href)});
  } catch { /* Never start an anonymous studio with missing or invalid configuration. */ }
  session.defaultSession.setPermissionRequestHandler((_wc,_p,done)=>done(false));
  openWindow(partition);
  ipcMain.handle('desktop',async (event,command,arg)=>{
    if ((localOnly&&!localActions.has(command))||event.sender!==win.webContents || !event.senderFrame || event.senderFrame!==win.webContents.mainFrame ||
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
  function spaceHelp(){
    showWindow();
    return dialog.showMessageBox(win,{
      type:'info',buttons:['OK'],message:'Open Prop Dragon in one Space',
      detail:'Switch to the desktop you want, then Control-click Prop Dragon in the Dock. Under Options → Assign To, choose This Desktop or the entry for your display.\n\nThe assignment menu appears when you have multiple Spaces. Choose None to remove the assignment.'
    });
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
    {role:'windowMenu'},
    ...(process.platform==='darwin'?[{role:'help',submenu:[
      {label:'How to Choose a Desktop Space…',click:spaceHelp}
    ]}]:[])
  ]));
  app.on('activate',showWindow);
  app.on('will-quit',()=>copper.dock());
  await showStartup(auth||localOnly?undefined:'Account setup is missing. Reinstall Prop Dragon or contact support.');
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
          runner.stopAll();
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
