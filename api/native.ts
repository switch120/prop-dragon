import {spawn} from 'node:child_process';
import {constants} from 'node:fs';
import {copyFile, lstat, mkdtemp, readFile, realpath, rm, mkdir,writeFile} from 'node:fs/promises';
import type {Shape} from './scene-layout';
import {join} from 'node:path';
import {CopperError} from './usage';

// Only bundled scripts and staged input bytes enter the sandbox. The process
// inherits neither the studio credential nor access to the game directory.
const profile = `(version 1)
(allow default)
(deny network*)
(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/private/tmp"))
(deny file-write*)
(allow file-read* file-write* (subpath (param "JOB")) (literal "/dev/null"))`;
const blender='/Applications/Blender.app/Contents/MacOS/Blender';
const godot='/Applications/Godot.app/Contents/MacOS/Godot';

async function launch(job:string,binary:string,args:string[],signal:AbortSignal,timeout:number){
  signal.throwIfAborted();
  const child=spawn('/usr/bin/sandbox-exec',['-D','JOB='+job,'-p',profile,'/usr/bin/arch','-arm64',binary,...args],{
    detached:true,cwd:job,stdio:['ignore','ignore','pipe'],
    env:{PATH:'/usr/bin:/bin',HOME:job,TMPDIR:job,OMP_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'1'}
  });
  const stop=()=>{if(child.pid)try{process.kill(-child.pid,'SIGKILL');}catch{/* already finished */}};
  const timer=setTimeout(stop,timeout);
  signal.addEventListener('abort',stop,{once:true});
  let tail='';
  child.stderr.on('data',chunk=>{tail=(tail+chunk).slice(-1600);});
  try{
    const code=await new Promise((resolve,reject)=>{
      child.once('close',resolve);
      child.once('error',reject);
    });
    signal.throwIfAborted();
    if(code!==0){
      if(process.env.PD_TEST_DIAGNOSTICS==='1')console.error(tail);
      throw new CopperError('Native '+(binary===godot?'Godot':'Blender')+' failed. Check the installation in Applications.');
    }
  }finally{
    clearTimeout(timer);
    signal.removeEventListener('abort',stop);
  }
}

async function copy(from:string,to:string){
  const file=await lstat(from);
  if(!file.isFile()||file.nlink!==1||await realpath(from)!==from)throw Error('Unexpected worker file');
  await copyFile(from,to,constants.COPYFILE_EXCL);
}

export async function nativeBlender(folder:string,pass:number,signal:AbortSignal){
  const job=await mkdtemp(process.platform==='darwin'?'/private/tmp/pd-blend-':'/tmp/pd-blend-');
  try{
    const out=join(job,'out');
    await mkdir(out);
    for(const name of ['copper.py','editing.py'])await copy(join(process.cwd(),'workers/blender',name),join(job,name));
    await copy(join(folder,'model.glb'),join(job,'input.glb'));
    const outputs=['model.blend','front.png','side.png','metrics.json'];
    for(const name of ['comparison','recipe.json']){
      if(await lstat(join(folder,name)).catch(()=>null)){
        await copy(join(folder,name),join(out,name));
        if(name==='recipe.json')outputs.unshift('output.glb');
      }
    }
    const args=['--background','--factory-startup','--disable-autoexec','--offline-mode','-noaudio','-t','2',
      '--python-exit-code','1','--python',join(job,'copper.py'),'--',join(job,'input.glb'),out];
    if(pass){
      await copy(join(folder,'../original/metrics.json'),join(job,'reference.json'));
      args.push('--reference',join(job,'reference.json'));
    }
    try{await launch(job,blender,args,signal,135000);}
    catch(e){
      if(signal.aborted||!await lstat(join(out,'failure')).catch(()=>null))throw e;
      return await copy(join(out,'failure'),join(folder,'failure'));
    }
    for(const name of outputs)await copy(join(out,name),join(folder,name));
  }finally{await rm(job,{recursive:true,force:true});}
}

export async function nativeScene(shapes:Shape[], buffers:Buffer[], studies:boolean, signal:AbortSignal){
  const job=await mkdtemp('/private/tmp/pd-scene-');
  try{
    for(const name of ['project.godot','scene-preview.gd'])await copy(join(process.cwd(),'workers/godot',name),join(job,name));
    await writeFile(join(job,'layout.json'),JSON.stringify({shapes,studies}),{flag:'wx'});
    for(const [i,buffer] of buffers.entries())await writeFile(join(job,i+'.bin'),buffer,{flag:'wx'});
    await launch(job,godot,['--path',job,'--audio-driver','Dummy','--log-file',join(job,'godot.log'),
      '--position','-10000,-10000','--resolution','1280x720','--rendering-method','gl_compatibility',
      '--rendering-driver','opengl3','--disable-vsync','--script','res://scene-preview.gd'],signal,25000);
    const output=join(job,'frame.png'),stat=await lstat(output);
    if(!stat.isFile()||stat.size>5*1024*1024||await realpath(output)!==output)throw Error('Invalid frame');
    const png=await readFile(output);
    if(png.readUInt32BE(0)!==0x89504e47||png.readUInt32BE(16)!==1280||png.readUInt32BE(20)!==720)
      throw Error('Invalid frame size');
    return png;
  }finally{await rm(job,{recursive:true,force:true});}
}

export async function nativeGodot(folder:string,bias:number,signal:AbortSignal){
  const job=await mkdtemp('/private/tmp/pd-lod-');
  try{
    for(const name of ['project.godot','bench.gd','lod.gd'])await copy(join(process.cwd(),'workers/godot',name),join(job,name));
    for(let i=0;i<4;i++)await copy(join(folder,'mesh'+i+'.glb'),join(job,'mesh'+i+'.glb'));
    const args=['--path',job,'--audio-driver','Dummy','--log-file',join(job,'godot.log')];
    await launch(job,godot,[...args,'--headless','--import'],signal,90000);
    await launch(job,godot,[...args,'--position','-10000,-10000','--resolution','1280x720',
      '--rendering-method','gl_compatibility','--rendering-driver','opengl3','--disable-vsync',
      '--script','res://bench.gd','--',String(bias)],signal,210000);
    const report=JSON.parse(await readFile(join(job,'result.json'),'utf8'));
    if(!/apple/i.test(report.adapter))throw new CopperError('Godot did not use the native GPU.');
    return report;
  }finally{await rm(job,{recursive:true,force:true});}
}
