'use strict';
const starterModes={
  adventure:['trail','airmail','rally'],rpg:['post','spirit','lotus'],platform:['star','clock'],
  shooter:['umbra','swarm','reactor'],sim:['harbor','outpost'],
  depth:['vault','tide'],puzzle:['prism','burrow'],strategy:['batter','corsair'],survival:['kindle','cinder','trench']
};
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {stat, access} = require('node:fs/promises');
const {constants} = require('node:fs');

const execute = promisify(execFile);
function environment(home,tmp) {
  return {HOME:home,TMPDIR:tmp,LANG:'en_US.UTF-8',
    PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'};
}

// The renderer can flag categories, never supply native dialog text or file names.
const exitMessages={
  recording:'A recording is in progress. Stop and save it in Studio first.',
  message:'An unsent Copper message will be lost. Review your drafts before leaving.',
  decision:'An optimization review could not be saved. Return to the comparison before leaving.',
  sound:'Unsaved sound takes will be lost. Review them in Studio → Sound.',
  performance:'A performance has unsaved changes. Save it in Studio before leaving.',
  model:'Model changes are not safely saved. Keep Studio open until sync finishes.',
  conflict:'Model edits conflict. Resolve them in My Creations before leaving.',
  game:'The game preview has unsaved edits. Save them before leaving.',
  profile:'Your account changes have not been saved.',
  details:'Project asset details have unsaved edits.',
  assets:'Project files are waiting to sync. Check Project assets before leaving.',
  waiting:'Model edits are saved on this Mac and waiting to sync. Return here to finish syncing.',
  unknown:'Some work could not be checked. Review drafts and recordings before leaving.'
};
function exitPrompt(flags){
  const risks=flags??['unknown'];
  const detail=risks.length?risks.map(k=>exitMessages[k]).join('\n'):
    'No pending edits detected in this workspace.';
  return {detail:detail+'\n\nSaved projects and review history will be preserved.',back:risks.length?'Review work':'Cancel'};
}
// Only the top-level startup document can switch into Studio. The app never
// accepts paths, shell commands or general IPC channels from the web client.
function permits(page,boot,studio,online,action,arg,authenticated) {
  if(page===boot)return action==='start'?typeof arg==='boolean':arg===undefined && ['resume','cancel'].includes(action);
  if(page!==studio || authenticated!==true)return false;
  if(action==='companion')return arg==='dock'||online&&['still','idle','float','pause','resume'].includes(arg);
  if(action==='readPaste'){
    if(!online||!(arg instanceof Uint8Array)||arg.byteLength<33||arg.byteLength>6*1024*1024)return false;
    const header=Buffer.from(arg.buffer,arg.byteOffset,24);
    const w=header.readUInt32BE(16),h=header.readUInt32BE(20);
    return header.subarray(0,16).toString('hex')==='89504e470d0a1a0a0000000d49484452'&&w>0&&h>0&&w<=8192&&h<=8192&&w*h<=24000000;
  }
  if(action==='creationImport')return online&&require('./creation-import.cjs').valid(arg);
  if(action==='assetHistory')return online&&require('./asset-history.cjs').validHistoryRequest(arg);
  if(action==='consent'||action==='remember')return typeof arg==='boolean';
  if(action==='playGame'||action==='revealGame')return online&&typeof arg==='string'&&/^[0-9a-f]{16}$/.test(arg);
  if(action==='playtestPreset')return online&&typeof arg?.project==='string'&&/^[0-9a-f]{16}$/.test(arg.project)&&
    (Object.keys(arg).length===1&&arg.preset===undefined||Object.keys(arg).length===2&&require('./playtest-presets.cjs').validChange(arg.preset));
  if(action==='backgroundImport')return online&&typeof arg?.project==='string'&&/^[0-9a-f]{16}$/.test(arg.project)&&typeof arg.enabled==='boolean'&&Object.keys(arg).length===2;
  const runId=id=>typeof id==='string'&&/^\d{1,16}-[a-f0-9-]{36}$/.test(id);
  if(action==='pauseImport')return runId(arg?.id)&&typeof arg.paused==='boolean'&&Object.keys(arg).length===2;
  if(action==='joinImport')return online&&runId(arg);
  if(action==='stopGame')return runId(arg);
  if(action==='gameChanges'){
    if(!online||!arg||typeof arg.project!=='string'||!/^[a-f0-9]{16}$/.test(arg.project))return false;
    if(arg.action==='status'||arg.action==='undo')return Object.keys(arg).length===2;
    return arg.action==='apply'&&Object.keys(arg).length===3&&Array.isArray(arg.items)&&arg.items.length>0&&arg.items.length<=8&&
      arg.items.every(v=>v&&Object.keys(v).length===3&&typeof v.token==='string'&&/^[a-f0-9-]{36}$/.test(v.token)&&
        [v.key,v.digest].every(h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h)));
  }
  if(action==='foundation')return online&&!!arg&&Object.keys(arg).length===2&&typeof arg.name==='string'&&
    !!arg.name.trim()&&arg.name.length<=80&&(arg.recipe?.v===1||arg.recipe?.v===2||
      arg.recipe?.v===3&&Object.hasOwn(starterModes,arg.recipe.mode)&&starterModes[arg.recipe.mode].includes(arg.recipe.scenario))&&JSON.stringify(arg).length<1024;
  if(action==='workspace')return online&&!!arg&&['library','assignCreation','creation','duplicate','history','rollback','revise','getPieces','projectChat','projectSync','putPieces','editFolder','editFiles','workspace','saveCreator','saveProject','organize','tune','kits','concept','reference','generateArt','gallery','artwork','approveArt','deleteProject','meshy','community','reportBug'].includes(arg.op)&&JSON.stringify(arg).length<=(arg.op==='community'?410000:['putPieces','projectSync'].includes(arg.op)?2900000:arg.op==='generateArt'?(arg.type==='judge'?385000:195000):arg.op==='revise'?24000:12000);
  if(action==='cloud')return online&&arg&&typeof arg==='object'&&
    ['list','create','begin','write','read','remove','driveStart','driveFinish','driveGet','driveClose'].includes(arg.op)
    &&JSON.stringify(arg).length<=4250000;
  if(action==='provider')return online&&['default','codex','openai'].includes(arg);
  if(action==='testRefill')return online&&require('./auth.cjs').validOrder(arg);
  if(action==='saveProfile')return require('./auth.cjs').validSettings(arg);
  if(action==='saveGeneration')return require('./auth.cjs').validGenerationChange(arg);
  if(action==='members')return arg===undefined || (typeof arg==='string' && /^[\w-]{1,64}$/.test(arg));
  if(action==='manage')return !!arg && typeof arg==='object' && !Array.isArray(arg) &&
    typeof arg.id==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(arg.id) &&
    Object.keys(arg).length===2 && Object.hasOwn(arg,'id') &&
    ((Object.hasOwn(arg,'plan') && ['Community','Creator','Workshop','Studio'].includes(arg.plan)) ||
     (Object.hasOwn(arg,'status') && ['active','suspended'].includes(arg.status)));
  if(action==='compare')return page===studio && online && ['Blender','Godot'].includes(arg);
  if((action==='signOut'||action==='stop'&&online)&&Array.isArray(arg)){
    return arg.length<=Object.keys(exitMessages).length && new Set(arg).size===arg.length &&
      Array.from(arg).every(k=>typeof k==='string'&&Object.hasOwn(exitMessages,k));
  }
  if(arg!==undefined)return false;
  return ['status','member','signOut','remembered','generation'].includes(action) || (online ?
    ['render','export','add','stop','usage'].includes(action) : action==='recover');
}

function completed(previous, items) {
  if (!previous) return false;
  return items.some(n => n.review && !n.working && previous.has(n.id));
}

function parseReport(raw, tool) {
  const r = JSON.parse(raw);
  if (r.tool !== tool || r.unit !== (tool === 'Blender' ? 's' : 'ms') ||
      !Number.isInteger(r.runs) || r.runs < 1 || !Array.isArray(r.results) ||
      r.results.length < 1 || !r.results.every(row =>
        typeof row.backend === 'string' && Number.isFinite(row.median) && row.median > 0 &&
        Array.isArray(row.samples) && row.samples.length === r.runs &&
        row.samples.every(n => Number.isFinite(n) && n > 0))) throw Error('Invalid benchmark');
  return r;
}

async function executable(file) {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch { return false; }
}

function host(root, home, tmp) {
  const env = environment(home, tmp);
  const invoke = async (exe, args, timeout, progress, extra = {}) => {
    const proc = execute(exe, args, {cwd:root, env:{...env, ...extra}, timeout, maxBuffer: 16 * 1024 * 1024});
    if (progress) proc.child.stderr.on('data', data => {
      for (const line of data.split('\n')) {
        if (/^(Native (CPU|Metal)|Godot Native|Generating Workshop|Skipping Metal)/.test(line))
          progress(line.slice(0,110));
      }
    });
    return (await proc).stdout.trim();
  };
  const python = async (args, timeout, progress, extra) => {
    await invoke('python3', ['-I','-c','import sys;sys.exit(sys.version_info < (3,11))'], 6000);
    return invoke('python3', ['-I', '-B', ...args], timeout, progress, extra);
  };
  return {
    async status() {
      const [pythonOK,blender,godot]=await Promise.all([
        python(['-c','pass'],5000).then(()=>true,()=>false),
        executable('/Applications/Blender.app/Contents/MacOS/Blender'),
        executable('/Applications/Godot.app/Contents/MacOS/Godot')
      ]);
      return {python:pythonOK,blender,godot};
    },
    async render(file, folder) {
      return JSON.parse(await python(['desktop/render.py',file,folder], 210000));
    },
    async compare(tool,progress) {
      if (!['Blender','Godot'].includes(tool)) throw Error('Unknown tool');
      const name = tool.toLowerCase();
      return parseReport(await python(['desktop/bench/'+name+'.py'],25*60_000,progress),tool);
    }
  };
}
function sourceLink(href){
  if(typeof href==='string'&&href.startsWith('https://www.meshy.ai/oauth/authorize?')&&href.length<1200){
    const url=new URL(href),params=url.searchParams;
    const expected={client_id:'https://propdragon.app/meshy-client.json',
      redirect_uri:'https://propdragon.app/meshy.html',resource:'https://mcp.meshy.ai/mcp',
      response_type:'code',code_challenge_method:'S256'};
    return !url.hash&&params.size===7&&Object.entries(expected).every(([k,v])=>params.get(k)===v)&&
      ['state','code_challenge'].every(k=>/^[\w-]{43}$/.test(params.get(k)||''));
  }
  if(['plans','plans-annual','cloud-metrics','beta-invites'].some(panel=>href==='https://propdragon.app/studio#'+panel))return true;
  if(['https://docs.openverse.org/terms_of_service','https://freesound.org/help/tos_web/'].includes(href))return true;
  const match=/^https:\/\/freesound\.org\/people\/([^/?#]+)\/sounds\/[1-9][0-9]{0,9}\/$/.exec(href);
  if(!match)return false;
  try{
    const author=decodeURIComponent(match[1]);
    return author.length<=150 && !/^(?:\.|\.\.)$|[\/\\\p{Cc}]/u.test(author) && new URL(href).href===href;
  }catch{return false;}
}

function previewHeaders(details){
  if(details.resourceType!=='media'||details.method!=='GET')return;
  const match=/^https:\/\/cdn\.freesound\.org\/previews\/([0-9]{1,7})\/([1-9][0-9]{0,9})_[0-9]{1,10}-hq\.mp3$/.exec(details.url);
  if(match&&match[1]===String(Math.floor(Number(match[2])/1000))){
    return Object.fromEntries(Object.entries(details.requestHeaders).filter(([k])=>/^(range|accept|user-agent)$/i.test(k)));
  }
}
// Keep account writes and launches mutually exclusive, including the time
// spent in the native confirmation dialog. Reads and project work stay open.
function accountChange(action,arg){
  if(action==='workspace')return arg.op==='saveCreator'||
    (arg.op==='community'&&['profile','hide'].includes(arg.action))||
    (arg.op==='meshy'&&['begin','finish','disconnect'].includes(arg.action));
  return ['signOut','stop','provider','saveProfile','manage','consent','remember','saveGeneration','testRefill'].includes(action);
}
module.exports = {accountChange,host, environment, completed, parseReport, permits,sourceLink,previewHeaders,exitPrompt};
