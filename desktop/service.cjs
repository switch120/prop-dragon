'use strict';
// Run as a Node child, with a private Unix socket and no database TCP listener.
const fs=require('node:fs');
const {join}=require('node:path');
const {execFileSync,spawn}=require('node:child_process');
const {parseEnv}=require('node:util');
const home=process.env.PD_NATIVE_HOME;
const root=process.cwd();
const bin=join(root,fs.existsSync('postgres/bin')?'postgres/bin':'desktop/node_modules/@embedded-postgres/darwin-arm64/native/bin');
const db=join(home,'database');
const env={HOME:home,PATH:'/usr/bin:/bin',LC_ALL:'C',PGDATA:db};
const settingsFile=join(home,'settings.json');
const settings=fs.existsSync(settingsFile)?JSON.parse(fs.readFileSync(settingsFile,'utf8')):{};
const socket=fs.mkdtempSync('/private/tmp/pd-db-');
let worker,started=false;
function pg(program,...args){
  execFileSync(join(bin,program),args,{env,timeout:60000,stdio:['ignore','ignore','pipe']});
}
process.on('exit',()=>{
  worker?.kill();
  if(started)try{pg('pg_ctl','stop','-m','fast','-w');}catch{return;}
  fs.rmSync(socket,{recursive:true,force:true});
});
// Cancellation or loss of the desktop parent can happen after pg_ctl starts
// but before Nest installs its shutdown hooks. Hand the signals over once.
const startupSignals=['SIGTERM','SIGINT','SIGHUP'];
const stopDuringStartup=()=>process.exit(0);
for(const signal of startupSignals)process.on(signal,stopDuringStartup);
function handOffSignals(){
  for(const signal of startupSignals)process.off(signal,stopDuringStartup);
}
process.on('disconnect',()=>process.kill(process.pid,'SIGTERM'));
function setup(){
  if(!fs.existsSync(join(db,'PG_VERSION'))){
    const tmp=fs.mkdtempSync(join(home,'init-'));
    try{
      pg('initdb','-D',tmp,'--encoding=UTF8','--locale=C','--auth-host=reject','--auth-local=trust','--username=workshop');
      fs.renameSync(tmp,db);
    }finally{fs.rmSync(tmp,{recursive:true,force:true});}
  }
  pg('pg_ctl','start','-w','-l',join(home,'postgres.log'),'-o',"-h '' -k "+socket+" -c unix_socket_permissions=0700");
  started=true;
  fs.writeFileSync(join(home,'socket'),socket,{mode:0o600});
  Object.assign(process.env,{PGHOST:socket,PGDATABASE:'postgres',PGUSER:'workshop',COPPER_AUTO_LABELS:'off'});
  process.env.GAM_PINNED=(settings.pinned??[]).join(',');
  const file=join(home,'providers.env');
  // Connected defaults use the signed main-process bridge. Never read a
  // personal key or start a subscription worker as a hosted fallback.
  const hosted=process.env.PD_CONNECTED==='1'&&!['codex','openai'].includes(settings.chatProvider);
  if(hosted)process.env.PD_AI='1';
  if(fs.existsSync(file)){
    const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    let config;
    try{
      const info=fs.fstatSync(fd);
      if(!info.isFile()||info.uid!==process.getuid()||(info.mode&0o077)||info.nlink!==1)
        throw Error('Use a private providers.env file owned by your account with mode 0600.');
      config=parseEnv(fs.readFileSync(fd,'utf8'));
    }finally{fs.closeSync(fd);}
    for(const name of ['OPENAI_API_KEY','COPPER_KEY_EXPIRES','COPPER_TASK_USD','COPPER_MONTHLY_USD','COPPER_PROJECT_LIMITS',
      'COPPER_CHAT_MODEL','COPPER_LABEL_MODEL','COPPER_PLAN_EFFORT','COPPER_DISCUSS_EFFORT','COPPER_LABELS_EFFORT',
      'OPENVERSE_CLIENT_ID','OPENVERSE_CLIENT_SECRET','GAM_FREESOUND_PREVIEWS',
      'COPPER_MODE','COPPER_PLAN_MODEL','COPPER_REVIEW_MODEL','COPPER_PERFORMANCE_MODEL','COPPER_DISCUSS_PROVIDER',
      'COPPER_CODEX_MODEL','COPPER_REVIEW_EFFORT','COPPER_PERFORMANCE_EFFORT']){
      if(hosted&&(name.startsWith('COPPER_')||name==='OPENAI_API_KEY'))continue;
      if(config[name])process.env[name]=config[name];
    }
  }
  if(hosted)return;
  if(settings.taskLimit)process.env.COPPER_TASK_USD=String(Math.min(Number(settings.taskLimit),Number(process.env.COPPER_TASK_USD||100)));
  if(settings.codex)process.env.COPPER_CODEX_MODEL=settings.codex;
  if(settings.chatProvider==='codex'||settings.chatProvider==='openai')
    process.env.COPPER_DISCUSS_PROVIDER=settings.chatProvider;
  else if(settings.chatProvider!=='default'&&settings.codex)process.env.COPPER_DISCUSS_PROVIDER='codex';
  if(process.env.COPPER_DISCUSS_PROVIDER==='codex'||process.env.COPPER_MODE==='economy'){
    const exchange=join(socket,'exchange');
    fs.mkdirSync(exchange);
    process.env.PD_EXCHANGE=exchange;
    worker=spawn(process.execPath,['workers/codex/worker.cjs'],{stdio:'ignore',
      env:{ELECTRON_RUN_AS_NODE:'1',HOME:process.env.HOME,PD_EXCHANGE:exchange,
        PATH:'/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS:/Applications/Codex.app/Contents/Resources:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'}});
    worker.on('error',()=>{});
  }
}
function failed(e){
  if(process.env.PD_TEST_DIAGNOSTICS==='1')console.error(e.message.slice(-550));
  process.exit(1);
}
try {setup();require(join(root,'dist/api/main.js')).bootstrap(handOffSignals).catch(failed);}
catch(e){failed(e);}
