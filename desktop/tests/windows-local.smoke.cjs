'use strict';
// Test-only Windows Local host. No member credentials, network providers or installer.
// Stage copies under the ACL set by windows-desktop-smoke.yml, never edit the checkout.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {_electron}=require('playwright');
const {createHash,randomBytes}=require('node:crypto');
const {join}=path;
assert.equal(process.platform,'win32');
assert.equal(process.env.GITHUB_ACTIONS,'true');
const base=fs.realpathSync(process.env.PD_WIN_ROOT);
assert.equal(path.dirname(base).toLowerCase(),fs.realpathSync(process.env.RUNNER_TEMP).toLowerCase());
const profile=join(base,'Test profile'),native=join(profile,'native');
const root=join(base,'Studio'),dir=join(root,'desktop');
const evidence=join(process.env.RUNNER_TEMP,'win-evidence');
const game=join(base,'Café Orchard'),model=join(game,'Relay.glb');
const digest=()=>createHash('sha256').update(fs.readFileSync(model)).digest('hex');
for(const folder of [dir,native,game,evidence])fs.mkdirSync(folder,{recursive:true});
const from=path.resolve('desktop');
for(const f of ['main.cjs','native.cjs','window-size.cjs','host.cjs','game-runner.cjs','provider.cjs','index.html','style.css','dragon.svg','preload.cjs','desktop.js'])
 fs.copyFileSync(join(from,f),join(dir,f));
fs.writeFileSync(join(dir,'package.json'),JSON.stringify({...require('../package.json'),localOnly:true}));
require('../foundation-build.cjs')(join(dir,'foundation-game.cjs'));
fs.copyFileSync('preview/samples/rig.glb',model);
fs.writeFileSync(join(game,'project.godot'),'config_version=5\n[application]\nconfig/name="Orchard"\n');
const id=createHash('sha256').update(game).digest('hex').slice(0,16);
fs.writeFileSync(join(native,'projects.json'),JSON.stringify({[id]:game}));
const before=digest();
const bin=join(process.env.NODE_PATH,'@embedded-postgres','windows-x64','native','bin');
const db=join(base,'database'),key=join(base,'pg-pass');
const password=randomBytes(24).toString('hex');
const pg=(tool,...args)=>execFileSync(join(bin,tool+'.exe'),args,{timeout:80000,stdio:'inherit'});
function patch(name,old,next){
 const f=join(dir,name),src=fs.readFileSync(f,'utf8');
 assert.equal(src.split(old).length,2,'Review Windows adapter for '+name);
 fs.writeFileSync(f,src.replace(old,()=>next));
}
// This disposable profile is owned by the Windows runner with inheritance disabled.
// Limit the platform adaptation to its two exact directories.
patch('main.cjs','if ((await stat(state)).mode & 0o022)',"if (require('node:fs').realpathSync(state)!=="+JSON.stringify(join(profile,'studio'))+")");
patch('native.cjs','((await fs.stat(home)).mode&0o077)','home!=='+JSON.stringify(native));
patch('native.cjs',"PATH:'/usr/bin:/bin',NODE_ENV:'production'",'SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,NODE_ENV:"production"');
// The Mac pg_ctl Unix socket launcher is not portable. Start PostgreSQL privately
// below and bootstrap the real Nest server, with the normal Desktop session guard.
fs.writeFileSync(join(dir,'service.cjs'),`
const fs=require('node:fs');
const secret=fs.readFileSync(${JSON.stringify(key)},'utf8').trim();
Object.assign(process.env,{PGHOST:'127.0.0.1',PGPORT:'46382',PGUSER:'workshop',PGDATABASE:'postgres',PGPASSWORD:secret,COPPER_AUTO_LABELS:'off'});
require('../dist/api/main.js').bootstrap().catch(()=>process.exit(1));
`);
// Package a disposable x64 executable. No app or database leaves the runner.
async function build(){
 const {packager}=await import(require('node:url').pathToFileURL(require.resolve('@electron/packager')).href);
 const name='Prop Dragon Local Test';
 const [out]=await packager({dir,out:join(base,'out'),platform:'win32',arch:'x64',name,
  electronVersion:require('../package.json').devDependencies.electron,prune:false,asar:true,
  windowsMetadata:{CompanyName:'Aethercode Labs LLC',FileDescription:name}});
 const studio=join(out,'resources','studio');
 fs.mkdirSync(join(studio,'desktop'),{recursive:true});
 fs.copyFileSync(join(dir,'service.cjs'),join(studio,'desktop','service.cjs'));
 fs.cpSync('dist',join(studio,'dist'),{recursive:true});
 fs.copyFileSync('package.json',join(studio,'package.json'));
 // Use the checkout's locked dependencies without copying developer tools into the app.
 fs.copyFileSync('package-lock.json',join(studio,'package-lock.json'));
 execFileSync('cmd.exe',['/d','/c','npm ci --omit=dev --no-audit --no-fund --no-bin-links'],{cwd:studio,stdio:'inherit',timeout:180000});
 assert(fs.existsSync(join(out,'resources','app.asar')));
 return join(out,name+'.exe');
}
let app,page,executablePath;
const button=name=>page.getByRole('button',{name,exact:true});
const field=name=>page.getByLabel(name,{exact:true});
async function closeApp(){
 const proc=app.process();
 const timer=setTimeout(()=>{console.error('Windows shutdown exceeded 20s');proc.kill();process.exitCode=1;},20000);
 try{await app.close();}finally{clearTimeout(timer);app=null;}
}
async function launch(){
 console.log('Starting isolated Windows Desktop');
 app=await _electron.launch({timeout:45000,executablePath,cwd:root,args:['--user-data-dir='+profile,'--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--enable-unsafe-swiftshader']});
 app.process().stderr.on('data',d=>{if(/Error|Index failed/.test(d))console.error(String(d).slice(0,300));});
 console.log('Connected to Electron main process');
 page=await app.firstWindow({timeout:30000});
 console.log('Desktop window opened');
 page.setDefaultTimeout(20000);
 page.on('response',r=>{if(new URL(r.url()).pathname.endsWith('/thumbnail'))console.log('Thumbnail response',r.status());});
 page.on('pageerror',e=>console.error(e.message.slice(0,200)));
 await page.waitForURL('http://127.0.0.1:19150/',{timeout:65000});
 assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile);
 assert.equal(await app.evaluate(({app})=>app.isPackaged),true);
 console.log('PASS packaged Windows executable',await app.evaluate(()=>process.versions.electron));
 assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
 assert.equal((await fetch('http://127.0.0.1:19150/api/projects')).status,403);
 await button('Project checks').waitFor();
 console.log('PASS real Electron renderer, isolated profile and local service');
}
async function run(){
 let started=false;
 try{
  executablePath=await build();
  fs.writeFileSync(key,password+'\n',{flag:'wx'});
  pg('initdb','-D',db,'--username=workshop','--auth=scram-sha-256','--encoding=UTF8','--locale=C','--pwfile='+key);
  pg('pg_ctl','start','-D',db,'-w','-l',join(base,'pg.log'),'-o','-h 127.0.0.1 -p 46382');
  started=true;
  await launch();
  await page.evaluate(id=>localStorage.setItem('project',id),id);
  await page.reload();
  await button('Models').first().click();
  const row=page.locator('.model-row').filter({hasText:'Relay'}).first();
  await row.click();
  await field('Asset category').selectOption('Weapons');
  await field('Filter by category').selectOption('Weapons');
  await row.locator('gam-model-thumb img.ready').waitFor();
  await page.screenshot({path:join(evidence,'models.png')});
  await button('Checks for Weapons').click();
  assert.equal(await field('Checks category').inputValue(),'Weapons');
  await button('Guided review').click();
  const guide=page.locator('gam-performance .guide');
  await guide.locator('.thumb.model img.ready').waitFor();
  await button('Inspect model').click();
  await button('Back to Checks').click();
  await guide.getByRole('heading',{name:'Relay'}).waitFor();
  await button('Record feedback').click();
  const feedback=page.locator('pd-feedback dialog[open]');
  await feedback.getByText('Project checks · No direct link').waitFor();
  await feedback.locator('textarea').fill('Verify how the scene loads this model.');
  await button('Queue feedback').click();
  await guide.getByText('Feedback queued').waitFor();
  console.log('PASS thumbnails, inspect, return to Checks and local feedback queue');
  await page.screenshot({path:join(evidence,'checks.png')});
  await button('All checks').click();
  await button('Models').first().click();
  await page.keyboard.press('Control+,');
  await button('Close settings').click();
  console.log('PASS local project, model scan, category, guided Checks and Windows keyboard shortcut');
  await closeApp();
  await launch();
  await button('Models').first().click();
  await page.locator('.model-row').filter({hasText:'Relay'}).first().waitFor();
  assert.equal(await field('Filter by category').inputValue(),'Weapons');
  assert.equal(before,digest());
  console.log('PASS restart, saved category and unchanged model in a Unicode path');
 }catch(e){
  console.error('Desktop check failed',e.message.slice(0,380));
  if(page&&!page.isClosed()){
   await page.screenshot({path:join(evidence,'failure.png'),timeout:5000}).catch(()=>{});
   console.log((await page.locator('body').innerText({timeout:3000}).catch(()=>'' )).slice(0,420));
  }
  throw e;
 }finally{
  try{if(app)await closeApp();}finally{
   if(started)pg('pg_ctl','stop','-D',db,'-m','fast','-w');
   fs.rmSync(key,{force:true});
  }
 }
}
// A hung launch can leave an Electron child and an open Playwright connection.
setTimeout(()=>{console.error('Windows smoke timeout');process.exit(1);},300000).unref();
run().catch(e=>{console.error(e);process.exitCode=1;});
