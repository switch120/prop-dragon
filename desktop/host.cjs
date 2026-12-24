'use strict';
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {stat, access} = require('node:fs/promises');
const {constants} = require('node:fs');

const execute = promisify(execFile);
function environment(home,tmp) {
  return {HOME:home,TMPDIR:tmp,LANG:'en_US.UTF-8',
    PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'};
}

// Only the top-level startup document can switch into Studio. The app never
// accepts paths, shell commands or general IPC channels from the web client.
function permits(page,boot,studio,online,action,arg) {
  if(action==='compare')return page===studio && online && ['Blender','Godot'].includes(arg);
  if(arg!==undefined)return false;
  if(page===boot)return action==='start';
  return page===studio && (action==='status' || (online ?
    ['render','export','add','stop'].includes(action) : action==='recover'));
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
module.exports = {host, environment, completed, parseReport, permits};
