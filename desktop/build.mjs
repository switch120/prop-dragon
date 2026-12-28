import {packager} from '@electron/packager';
import buildFoundation from './foundation-build.cjs';
import sharp from 'sharp';
import {signingIdentity,signApp,signingMode} from './signing.mjs';
import {execFileSync} from 'node:child_process';
import {cp,copyFile, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join, dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const info = JSON.parse(await readFile(join(here,'package.json'),'utf8'));
if (process.platform !== 'darwin' || process.arch !== 'arm64') throw Error('Use an Apple silicon Mac.');
const mode=signingMode(process.argv.slice(2));
const localOnly=mode==='local';
if(localOnly)Object.assign(info,{productName:'Prop Dragon Local',name:'prop-dragon-local',localOnly:true});
const signingKey=localOnly?null:signingIdentity(mode);
const tmp = await mkdtemp(join(tmpdir(),'pd-build-'));
try {
  const client = join(tmp,'client'), studio = join(tmp,'studio');
  await mkdir(client);
  buildFoundation(join(client,'foundation-game.cjs'));
  const {devDependencies,...manifest} = info;
  await writeFile(join(client,'package.json'),JSON.stringify(manifest));
  await mkdir(join(client,'perch'));
  for (const file of ['companion.cjs','perch/index.html','perch/perch.css','perch/perch.js','perch/preload.cjs',
    'perch/idle.webp','perch/curious.webp','perch/rest.webp','perch/still.webp',
    'index.html','style.css','desktop.js','preload.cjs','main.cjs','window-size.cjs','host.cjs','game-runner.cjs','native.cjs',
    'dragon.svg','provider.cjs',...(localOnly?[]:['auth.cjs','live.cjs','browser-login.cjs','session-store.cjs','installation.cjs','identity.json'])])
    await copyFile(join(here,file),join(client,file));
  // Include only fixed production entry points. No local profile or development tree.
  const files=['gam','package.json','package-lock.json','scripts/lod-bridge.cjs','scripts/lod_host.py','scripts/rotate-key.py',
    'desktop/service.cjs','desktop/render.py','desktop/bench/blender.py','desktop/bench/blender_job.py',
    'desktop/bench/godot.py','desktop/bench/godot.gd','workers/codex/worker.cjs',
    'workers/blender/verify.py','workers/blender/copper.py','workers/blender/editing.py',
    'workers/godot/project.godot','workers/godot/lod.gd','workers/godot/bench.gd','workers/godot/render.gd',
    'workers/godot/scene-preview.gd'];
  for (const file of files) {
    if (/(^|\/)(\.local|\.env[^/]*|node_modules|dist)(\/|$)/.test(file)) throw Error('Unexpected private file');
    const output = join(studio,file);
    await mkdir(dirname(output),{recursive:true});
    await copyFile(join(root,file),output);
  }
  if(localOnly){
    const cli=join(studio,'gam');
    await writeFile(cli,(await readFile(cli,'utf8')).replace('Support/Prop Dragon/native','Support/Prop Dragon Local/native'));
  }
  const run=(bin,args,cwd,env={})=>execFileSync(bin,args,{cwd,stdio:'inherit',timeout:240000,
    env:{PATH:process.env.PATH,HOME:process.env.HOME,NG_CLI_ANALYTICS:'false',...env}});
  run('npm',['run','build'],root);
  for(const child of ['api','web/browser'])await cp(join(root,'dist',child),join(studio,'dist',child),{recursive:true});
  run('npm',['ci','--omit=dev','--no-bin-links','--no-audit','--no-fund'],studio);
  const postgres=join(here,'node_modules/@embedded-postgres/darwin-arm64');
  await cp(join(postgres,'native'),join(studio,'postgres'),{recursive:true,verbatimSymlinks:true});
  await copyFile(join(postgres,'LICENSE.md'),join(studio,'postgres/LICENSE.md'));
  const samples=join(studio,'samples');
  await mkdir(samples);
  const sampleEnv={PD_SAMPLE_OUTPUT:samples,HOME:tmp,TMPDIR:tmp};
  run('/Applications/Blender.app/Contents/MacOS/Blender',['-b','--factory-startup','--disable-autoexec','--offline-mode',
    '-noaudio','-t','2','--python-exit-code','1','--python',join(studio,'workers/blender/verify.py')],tmp,sampleEnv);
  for(const file of ['project.godot','render.gd'])await copyFile(join(studio,'workers/godot',file),join(tmp,file));
  run('/Applications/Godot.app/Contents/MacOS/Godot',['--path',tmp,'--position','-10000,-10000','--resolution','1280x720',
    '--rendering-method','gl_compatibility','--rendering-driver','opengl3','--audio-driver','Dummy','--script','res://render.gd'],tmp,sampleEnv);
  for(const file of ['blender.json','godot.json'])JSON.parse(await readFile(join(samples,file),'utf8'));
  const iconset = join(tmp,'app.iconset');
  await mkdir(iconset);
  const dragon = (await readFile(join(client,'dragon.svg'),'utf8')).replace('<svg ', '<svg x="132" y="132" width="760" height="760" ');
  const icon = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">'+
    '<rect x="50" y="50" width="924" height="924" fill="#20252c" rx="214"/>'+dragon+'</svg>');
  for (const size of [16,32,128,256,512]) for (const scale of [1,2]) {
    const name = 'icon_'+size+'x'+size+(scale===2?'@2x':'')+'.png';
    await sharp(icon).resize(size*scale).png().toFile(join(iconset,name));
  }
  execFileSync('/usr/bin/iconutil',['-c','icns',iconset]);
  const [out] = await packager({dir:client,out:mode==='distribution'?join(here,'out','developer-id'):join(here,'out'),overwrite:true,
    electronVersion:devDependencies.electron,platform:'darwin',arch:'arm64',name:info.productName,
    appBundleId:localOnly?'com.aethercode.prop-dragon.local':'com.aethercode.prop-dragon',icon:join(tmp,'app.icns'),prune:false,
    asar:true,extraResource:[studio],extendInfo:{
      NSCameraUsageDescription:'Perform uses camera recordings for local pose reference.',
      NSMicrophoneUsageDescription:'Record a take in Sound Studio or add narration in Perform.'
    }});
  const app = join(out,info.productName+'.app');
  const helpers=join(app,'Contents/Helpers');
  await mkdir(helpers,{recursive:true});
  run('/usr/bin/xcrun',['swiftc','-O','-target','arm64-apple-macosx13.0',join(here,'read-paste.swift'),
    '-o',join(helpers,'ReadCopperPaste')],tmp);
  for (const name of ['LICENSE','LICENSES.chromium.html'])
    await copyFile(join(out,name),join(app,'Contents/Resources',name));
  await signApp(app,signingKey,tmp,mode);
  // Test the actual release archive through Electron's ASAR reader. A source
  // checkout can have a working companion even when packaging drops a file.
  execFileSync(join(app,'Contents/MacOS',info.productName),
    [join(here,'verify-perch.cjs'),join(app,'Contents'),here],
    {env:{ELECTRON_RUN_AS_NODE:'1',PATH:'/usr/bin:/bin'},stdio:'inherit',timeout:15000});
  console.log(app);
} finally {
  await rm(tmp,{recursive:true,force:true});
}
