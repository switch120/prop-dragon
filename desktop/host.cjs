'use strict';
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {stat, access} = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');

const execute = promisify(execFile);
const project = 'prop-dragon-desktop';
const port = 19149;
const installs = {
  desktop: {project, port},
  existing: {project: 'godot-asset-manager', port: 9147}
};

function environment(state, home, tmp) {
  // Finder has a minimal PATH. Never inherit provider keys, a remote Docker
  // daemon, a different Compose project or interpreter overrides from a shell.
  return {
    HOME: home, TMPDIR: tmp, LANG: 'en_US.UTF-8',
    PATH: '/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    // An empty environment alone still follows Docker's saved context and builder.
    DOCKER_HOST: 'unix://' + path.join(home,'.docker/run/docker.sock'), BUILDX_BUILDER: 'default',
    GAM_DESKTOP_STATE: state, GAM_IMAGE_PREFIX: 'local/prop-dragon',
    COMPOSE_PROJECT_NAME: project, GAM_PORT: String(port)
  };
}

function origin(which) {
  if (!Object.hasOwn(installs, which)) throw Error('Unknown installation');
  return 'http://127.0.0.1:' + installs[which].port;
}

async function getJSON(which, route) {
  const response = await fetch(origin(which) + route, {redirect: 'error', signal: AbortSignal.timeout(3500)});
  if (!response.ok) throw Error('Service unavailable');
  return response.json();
}

function completed(previous, items) {
  if (!previous) return false;
  return items.some(n => n.review && !n.working && previous.has(n.id));
}

function parseReport(raw, tool) {
  const r = JSON.parse(raw);
  if (r.tool !== tool || r.unit !== (tool === 'Blender' ? 's' : 'ms') ||
      !Number.isInteger(r.runs) || r.runs < 1 || !Array.isArray(r.results) ||
      r.results.length < 2 || !r.results.every(row =>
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

function host(root, state, home, tmp) {
  const env = environment(state, home, tmp);
  const invoke = async (exe, args, timeout, progress, extra = {}) => {
    const proc = execute(exe, args, {cwd:root, env:{...env, ...extra}, timeout, maxBuffer: 16 * 1024 * 1024});
    if (progress) proc.child.stderr.on('data', data => {
      for (const line of data.split('\n')) {
        if (/^(Docker CPU|Native (CPU|Metal)|Godot (Docker|Native)|Generating Workshop|Skipping Metal)/.test(line))
          progress(line.slice(0,110));
      }
    });
    return (await proc).stdout.trim();
  };
  const docker = (...args) => invoke('docker', args, 8000);
  const python = async (args, timeout, progress, extra) => {
    await invoke('python3', ['-I','-c','import sys;sys.exit(sys.version_info < (3,11))'], 6000);
    return invoke('python3', ['-I', '-B', ...args], timeout, progress, extra);
  };
  const image = async (tool) => {
    for (const prefix of [env.GAM_IMAGE_PREFIX,'local/gam']) {
      try { await docker('image','inspect','--format','{{.Id}}',prefix+'-'+tool+':dev'); return prefix; }
      catch { /* try the CLI installation */ }
    }
    return null;
  };
  const available = async (which) => {
    try {
      const info = installs[which];
      const container = await docker('ps','--filter','label=com.docker.compose.project='+info.project,
        '--filter','label=com.docker.compose.service=app','--format','{{.ID}}');
      if (!/^[a-f0-9]{12}$/.test(container)) return false;
      if (await docker('port',container,'8080/tcp') !== '127.0.0.1:'+info.port) return false;
      const status = await getJSON(which,'/api/health');
      return status.database === 'online' && status.access === 'read-only';
    } catch { return false; }
  };
  return {
    available,
    async status() {
      const [dockerOK, pythonOK, blender, godot] = await Promise.all([
        docker('info','--format','{{.ServerVersion}}').then(Boolean,()=>false),
        python(['-c','pass'],5000).then(()=>true,()=>false),
        executable('/Applications/Blender.app/Contents/MacOS/Blender'),
        executable('/Applications/Godot.app/Contents/MacOS/Godot')
      ]);
      const [desktop,existing,blenderImage,godotImage] = dockerOK ? await Promise.all([
        available('desktop'),available('existing'),image('blender'),image('godot')
      ]) : [false,false,null,null];
      return {docker:dockerOK,python:pythonOK,blender,godot,desktop,existing,
        blenderImage:!!blenderImage,godotImage:!!godotImage};
    },
    async gam(action, folder) {
      if (!['up','refresh','stop','add','forget'].includes(action)) throw Error('Unknown action');
      return python(['gam',action,...(folder ? ['--',folder] : [])], 30*60_000);
    },
    async render(file, folder) {
      return JSON.parse(await python(['desktop/render.py',file,folder], 210000));
    },
    async compare(tool,progress) {
      if (!['Blender','Godot'].includes(tool)) throw Error('Unknown tool');
      const name = tool.toLowerCase();
      const prefix = await image(name);
      if (!prefix) throw Error('Missing worker image');
      return parseReport(await python(['desktop/bench/'+name+'.py'], 25*60_000, progress,
        {GAM_IMAGE_PREFIX:prefix}),tool);
    }
  };
}
module.exports = {host, origin, environment, getJSON, completed, parseReport};
