'use strict';
// Manual pre-release run. See docs/beta-computer-use.md for the unaided pass.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {parseArgs}=require('node:util');
const {setTimeout:delay}=require('node:timers/promises');
const {values:flags}=parseArgs({options:{full:{type:'boolean'},native:{type:'boolean'},'stripe-test':{type:'boolean'},
  matrix:{type:'boolean'},public:{type:'boolean'},webhooks:{type:'boolean'},'annual-return':{type:'boolean'},'cards-only':{type:'boolean'},'strict-ux':{type:'boolean'}}});
if(flags.webhooks&&(!flags['stripe-test']||flags['annual-return']))throw Error('Use --webhooks with --stripe-test in a separate run.');
if(flags['annual-return']&&!flags['stripe-test'])throw Error('Annual settlement requires explicit --stripe-test.');
if(flags['cards-only']&&Object.keys(flags).length>1)throw Error('Use --cards-only on its own.');
const root=path.resolve(__dirname,'..');
process.chdir(root);
process.umask(0o077);
const image='amazon/dynamodb-local@sha256:6ada631ec7aa5fc83446855eb17233e3dad184fec47477e8140c6c569cfe0c86';
const exec=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8'}).trim();
const head=exec('git','rev-parse','HEAD');
const dir=path.join(root,'.local','beta-runs');
fs.mkdirSync(dir,{recursive:true});
const run=fs.mkdtempSync(path.join(dir,new Date().toISOString().replace(/[:.]/g,'-')+'-'));
const src=path.join(run,'src');
console.log('Private run:',run);
const env={...process.env};
for(const name of Object.keys(env))if(/^(PD_|MESHY_|AWS_|STRIPE_|PROOF$|SHOTS$|ADVICE_SHOT$|.*_SHOT$|FOUNDATION_GODOT$)/.test(name))delete env[name];
env.NODE_PATH=[path.join(root,'.local/beta-deps/node_modules'),...((env.NODE_PATH||'').split(path.delimiter).filter(Boolean).map(p=>path.resolve(p)))].join(path.delimiter);
for(const name of ['WEB','SAMPLES','PW_CHROMIUM'])if(env[name])env[name]=path.resolve(env[name]);
const brave='/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
if(!env.PW_CHROMIUM&&fs.existsSync(brave))env.PW_CHROMIUM=brave;
const results=[],ux=[];
let digest='',state='Running';
// A first-time tester should see one mission, with no hints from the answer key.
function cards(){
  const guide=fs.readFileSync('docs/beta-computer-use.md','utf8');
  const intro=guide.match(/^> (.+)$/m)?.[1];
  const rows=[...guide.matchAll(/^\| (\d{2}) \| ([^|]+) \| “([^|]+)” \|$/gm)];
  for(const [source,prefix,count] of [['creative','C',32],['entry','E',5],['cohort','U',16],['foundations','F',15]]){
    const doc=fs.readFileSync('docs/beta-'+source+'.md','utf8').split('## Coordinator')[0];
    const missions=[...doc.matchAll(/^\| ([CEUF]\d+) \| ([^|]+) \| ([^|]+) \|$/gm)];
    if(missions.length!==count||missions.some(([,id],i)=>id[0]!==prefix||Number(id.slice(1))!==i+1))
      throw Error('Review the '+source+' mission table.');
    rows.push(...missions);
  }
  const record=guide.match(/```text\n([\s\S]+?)\n```/)?.[1];
  if(!intro||!record||rows.length!==83||new Set(rows.map(r=>r[1])).size!==rows.length)
    throw Error('Review the mission card format before running the rehearsal.');
  fs.mkdirSync(path.join(run,'cards'));
  const sheet=['# Computer-use observations','',new Date().toISOString()+' · Base '+head,'',
    'Give the tester only the selected card, a safe starting profile and the approved files. Record the first attempt before revealing any help. Keep credentials, private links and personal files out of the record.','',
    '| Mission | Start | Result | Evidence and retest |','|---|---|---|---|'];
  const maker=fs.readFileSync('docs/beta-foundations.md','utf8').split('\n\n')[1];
  for(const [,id,start,task] of rows){
    fs.writeFileSync(path.join(run,'cards',id+'.md'),[
      '# Mission '+id+' · '+start,'',intro,'','## Your task','',...(id.startsWith('F')?[maker,'']:[]),task,'',
      'Use only the prepared test profile. Stop if the environment, identity or payment mode is uncertain. Do not read the other cards, implementation or operator notes.',''
    ].join('\n'),{flag:'wx'});
    sheet.push('| ['+id+'](cards/'+id+'.md) | '+start+' | Unrun | |');
  }
  sheet.push('','## Copy for each attempt','','```text',record,'```','',
    '## Decision','','Free Web · HOLD  ','Connected Desktop · HOLD  ','Payments · HOLD','');
  fs.writeFileSync(path.join(run,'observations.md'),sheet.join('\n'),{flag:'wx'});
  fs.writeFileSync(path.join(run,'missions.json'),JSON.stringify(rows.map(([,id,start,task])=>
    ({id,start,task:id.startsWith('F')?maker+' '+task:task,card:'cards/'+id+'.md',outcome:'unrun'})),null,2)+'\n',{flag:'wx'});
}
function report(){
  const rows=results.map(r=>'| '+r.name+' | '+r.status+' | '+r.seconds+' | ['+r.name+'.log]('+r.name+'.log) |');
  fs.writeFileSync(path.join(run,'results.json'),JSON.stringify({head,digest,state,results,ux},null,2)+'\n');
  fs.writeFileSync(path.join(run,'results.md'),[
    '# Prop Dragon rehearsal','','**'+state+'**. Invite decision requires computer use and operator review.',
    '','Base commit `'+head+'`. Snapshot SHA-256 `'+digest+'`.',
    '','The journey log identifies the Web and Desktop bundles. All identities are synthetic. Browser redirects are intercepted.',
    flags.public?(process.env.PD_BETA_SITE?'Local site and Studio with read-only public contact form.':'Public entry tests read the real sites with writes blocked.'):'Public sites were not requested.',
    flags['stripe-test']?'Stripe test API enabled only for the separate stripe run.':'No Stripe API calls requested.',
    '','| Check | Result | Seconds | Evidence |','|---|---|---:|---|',...rows,
    '','## Usability observations','',...ux.map(s=>'- '+s),'',
    '## Computer-use decision','','[Mission cards and private observation sheet](observations.md). Leave untested lanes open.',
    '','Free invites · HOLD pending review  ','Connected Desktop · HOLD pending review  ','Payments · HOLD pending review',''
  ].join('\n'));
}
function snapshot(){
  // Include edits in the working tree, excluding credentials and ignored local builds.
  const files=new Set(exec('git','ls-files','-z').split('\0').filter(Boolean));
  for(const name of ['scripts/beta-release.cjs','preview/beta-journey.smoke.cjs','preview/beta-sandbox.cjs',
    'preview/foundation-recovery.smoke.cjs','preview/foundation-stock.smoke.cjs','preview/beta-keyboard.smoke.cjs','desktop/tests/beta-native.cjs','desktop/tests/beta-fixture.cjs',
    'preview/beta-entry.cjs','preview/beta-plans.smoke.cjs','preview/beta-plans-fixture.cjs','preview/beta-webhooks.cjs',
    'scripts/beta-persona.cjs','scripts/beta-linux.sh','scripts/beta-check-export.cjs',
    'docs/beta-cohort.md','docs/beta-entry.md','docs/beta-plans.md','docs/beta-creative.md'])files.add(name);
  const hash=createHash('sha256');
  for(const name of [...files].sort()){
    if(!fs.existsSync(name))continue;
    if(!fs.lstatSync(name).isFile())throw Error('Review snapshot input: '+name);
    const bytes=fs.readFileSync(name),target=path.join(src,name);
    hash.update(name+'\0'+bytes.length+'\0').update(bytes);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,bytes,{mode:fs.statSync(name).mode});
  }
  digest=hash.digest('hex');
  for(const modules of ['node_modules','desktop/node_modules']){
    if(fs.existsSync(modules))fs.symlinkSync(path.resolve(modules),path.join(src,modules),'dir');
  }
  env.PD_WEB_CONFIG=path.join(run,'pilot.json');
  fs.writeFileSync(env.PD_WEB_CONFIG,JSON.stringify({client:'fixture',emailLogin:true,origin:'https://propdragon.app',
    api:'https://fixtureapi.execute-api.us-east-1.amazonaws.com',starter:'https://fixturestarter.execute-api.us-east-1.amazonaws.com',
    domain:'https://fixture.auth.us-east-1.amazoncognito.com'}));
  if(flags['stripe-test']){
    const ids='.local/billing/stripe-ids.json';
    fs.mkdirSync(path.join(src,'.local/billing'),{recursive:true});
    fs.copyFileSync(ids,path.join(src,ids));
  }
}
function check(name,args,extra={},cmd=process.execPath){
  const start=Date.now(),shots=path.join(run,name),log=shots+'.log';
  fs.mkdirSync(shots);
  const fd=fs.openSync(log,'w');
  let r;
  try{
    r=spawnSync(cmd,args,{cwd:src,env:{...env,SHOTS:shots,...extra},stdio:['ignore',fd,fd],
      timeout:name.startsWith('stripe')?undefined:300000});
  }finally{fs.closeSync(fd);}
  const output=fs.readFileSync(log,'utf8');
  const skipped=/^# skipped [1-9]/m.test(output);
  const status=r.status===0&&!r.error?(skipped?'INCOMPLETE':'PASS'):'FAIL';
  for(const file of fs.readdirSync(shots).filter(f=>f==='plan-results.json'||/^entry-.*-report.json$/.test(f))){
    const data=JSON.parse(fs.readFileSync(path.join(shots,file),'utf8'));
    for(const note of data.observations||[])ux.push(name+' · '+note);
    for(const screen of data.reports||[])for(const note of screen.warnings||[])ux.push(name+' '+screen.width+' · '+note);
  }
  for(const line of output.split('\n'))if(line.startsWith('UX review:'))ux.push(name+' · '+line.slice(11));
  const seconds=Math.ceil((Date.now()-start)/1000);
  results.push({name,status,seconds});
  console.log(status,name,seconds+'s');
  report();
  return status==='PASS';
}
async function main(){
  cards();
  if(flags['cards-only'])return;
  snapshot();
  report();
  const suite=folder=>fs.readdirSync(path.join(src,folder)).filter(s=>s.endsWith('.test.cjs')).map(s=>folder+'/'+s);
  if(!check('build',['run','build:web'],{},'npm')||!check('pilot-build',['preview/build.mjs'])||
    !check('offline-build',['preview/build.mjs'],{PD_WEB_CONFIG:''}))throw Error('Build failed. See logs.');
  if(flags.native){
    if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('Native rehearsal requires Apple silicon macOS.');
    env.SAMPLES??=path.join(root,'desktop/out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/Resources/studio/samples');
    if(!fs.existsSync(path.join(env.SAMPLES,'blender.json')))throw Error('Set SAMPLES to the packaged Workshop samples.');
    if(!check('native-build',['run','build:api'],{},'npm'))throw Error('Native API build failed.');
  }
  const strict=flags['strict-ux']?['--strict-ux']:[];
  if(flags.native)check('feedback-changes',['preview/feedback.smoke.cjs']);
  check('keyboard',['preview/beta-keyboard.smoke.cjs',...strict]);
  const container=exec('docker','run','--rm','-d','-p','127.0.0.1::8000',image,'-jar','DynamoDBLocal.jar','-inMemory','-sharedDb');
  try{
    const match=exec('docker','port',container,'8000/tcp').match(/^127\.0\.0\.1:(\d+)$/);
    if(!match)throw Error('Expected a private loopback database.');
    env.PD_DYNAMO_PORT=match[1];
    for(let n=0;n<40;n++){
      try{
        const res=await fetch('http://127.0.0.1:'+match[1],{redirect:'error',signal:AbortSignal.timeout(1500)});
        await res.text();
        break;
      }catch(e){if(n===39)throw e;await delay(500);}
    }
    const journey=['preview/beta-journey.smoke.cjs',...strict];
    if(flags.native)journey.push('--native');
    const artifact=process.env.PD_BETA_HTML?{PD_BETA_HTML:path.resolve(process.env.PD_BETA_HTML)}:{};
    const passed=check('journey',journey,artifact);
    if(flags['stripe-test']){
      const lane=flags.webhooks?'stripe-webhooks':flags['annual-return']?'stripe-annual':'stripe';
      if(passed)check(lane,flags.webhooks?['preview/beta-webhooks.cjs','--stripe-test']:
        [...journey,'--stripe-test',...(flags['annual-return']?['--annual-return']:[])],artifact);
      else{
        fs.writeFileSync(path.join(run,lane+'.log'),'Closed journey did not pass. No Stripe call attempted.\n');
        results.push({name:lane,status:'BLOCKED',seconds:0});
      }
    }
    for(const engine of flags.matrix?['chromium','firefox','webkit']:['chromium']){
      const profile={...artifact,PD_BROWSER:engine};
      check('foundation-recovery-'+engine,['preview/foundation-recovery.smoke.cjs'],profile);
      if(flags.matrix){
        check('foundation-stock-'+engine,['preview/foundation-stock.smoke.cjs'],profile);
        if(engine!=='chromium')check('journey-'+engine,['preview/beta-journey.smoke.cjs',...strict],profile);
        check('plans-'+engine,['preview/beta-plans.smoke.cjs'],profile);
      }
      if(flags.public)check('entry-'+engine,['preview/beta-entry.cjs'],{...profile,
        ...(process.env.PD_BETA_SITE?{PD_BETA_SITE:path.resolve(process.env.PD_BETA_SITE)}:{})});
    }
    if(flags.full){
      check('starter-service',['--test',...suite('infra/starter')],{PD_LOCAL_DYNAMO:'1'});
    }
  }finally{exec('docker','stop',container);}
  if(flags.full){
    check('api',['test'],{},'npm');
    check('desktop',['--test',...['desktop/tests','infra/community','infra/members','infra/pilot'].flatMap(suite)]);
    for(const part of ['identity','release'])check(part,['-B','-m','unittest','discover','-s','infra/'+part],{},'python3');
    for(const name of ['sign-in','pilot','tour','foundations','workspace','projects','session','assets','picker','starter','catalog','full','billing','metrics','recordings']){
      const variants={tour:{PD_TOUR_CHECK:path.join(run,name)},catalog:{PD_CATALOG_ONLY:'1'},full:{PD_FULL_CATALOG:'1'}};
      check(name,['preview/'+(Object.hasOwn(variants,name)?'starter':name)+'.smoke.cjs'],variants[name]);
    }
    check('models',['desktop/tests/models.smoke.cjs'],{SAMPLES:env.SAMPLES||path.join(root,'desktop/out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/Resources/studio/samples')});
  }
  state=results.some(r=>r.status!=='PASS')?'Checks incomplete or failed':ux.length?'Functional checks passed with usability findings':'Automated checks passed';
  report();
  if(results.some(r=>r.status!=='PASS')||(flags['strict-ux']&&ux.length))process.exitCode=1;
}
main().catch(e=>{state='Stopped before completion';report();console.error(e.message);process.exitCode=1;});
