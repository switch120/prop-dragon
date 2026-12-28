import {constants} from 'node:fs';
import {copyFile,open,lstat,readFile,writeFile,mkdir,readdir,realpath,statfs} from 'node:fs/promises';
import {join,extname,sep,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';

// Only engine inputs. No export credentials, VCS, editor state, previews,
// native plugins, saves, existing .godot imports or linked folders.
const folders=new Set(['build','dist','node_modules','previews','art_studies','test-results','exports','website','coverage','__copper']);
const resource=/^\.(gd|gdshader|gdshaderinc|uid|tscn|scn|tres|res|glb|gltf|bin|obj|mtl|mesh|material|anim|import|png|bmp|jpg|jpeg|svg|webp|exr|hdr|ktx|dds|tga|wav|ogg|mp3|ogv|ttf|otf|woff2?|ttc|fontdata|theme|json|csv|translation|atlastex|buslayout|curve|multimesh)$/;
export async function sha(file:string){
  const sum=createHash('sha256');
  if(await realpath(file)!==file)throw new ReviewError('Linked sandbox resource.');
  const fd=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    if(!(await fd.stat()).isFile())throw new ReviewError('Expected a regular resource.');
    for await(const data of fd.createReadStream({autoClose:false}))sum.update(data);
  }finally{await fd.close();}
  return sum.digest('hex');
}
export class ReviewError extends Error{}
export async function stage(root:string,copy:string,signal:AbortSignal,omit:ReadonlySet<string>=new Set()){
  if(!isAbsolute(root)||root===sep||await realpath(root)!==root||copy.startsWith(root+sep))throw new ReviewError('Choose an independent local project folder.');
  const free=await statfs(copy);
  const limit=Math.min(8*1024**3,(free.bavail*free.bsize-1.5*1024**3)/2);
  let count=0,bytes=0;
  async function walk(rel:string,depth:number){
    if(depth>32)throw new ReviewError('Too many nested folders.');
    const folder=join(root,rel);
    if(await realpath(folder)!==folder)throw new ReviewError('A folder moved. Rescan the project.');
    for(const entry of await readdir(folder,{withFileTypes:true})){
      signal.throwIfAborted();
      const n=entry.name;
      if(++count>65000)throw new ReviewError('Project exceeds the sandbox file limit.');
      if(n.startsWith('.')||/(?:^|[._-])(?:credentials?|secrets?|tokens?|service[-_]?account|private[-_]?keys?)(?:[._-]|$)/i.test(n)||/[\\\x00-\x1f]/.test(n)||entry.isSymbolicLink())continue;
      const child=join(rel,n),src=join(root,child),dest=join(copy,child);
      if(omit.has(child))continue;
      if(entry.isDirectory()){
        if(folders.has(n.toLowerCase())||/\.app$/i.test(n))continue;
        await mkdir(dest);
        await walk(child,depth+1);
      }else if(entry.isFile()&&(child==='project.godot'||resource.test(extname(n).toLowerCase()))){
        const before=await lstat(src);
        if(!before.isFile()||before.nlink!==1||await realpath(src)!==src)continue;
        if((bytes+=before.size)>limit)throw new ReviewError('Insufficient free space or project exceeds the 8 GiB sandbox limit.');
        await copyFile(src,dest,constants.COPYFILE_FICLONE|constants.COPYFILE_EXCL);
        // Software rendering cannot use the project's hardware-specific VRAM
        // formats. Keep original image bytes. Only the copy's import settings change.
        if(child.endsWith('.import')&&before.size<256*1024){
          const data=await readFile(dest,'utf8');
          if(/^importer="texture"\s*$/m.test(data)){
            const preview=data.replace(/^compress\/mode=2$/gm,'compress/mode=0')
              .replace(/^detect_3d\/compress_to=\d+$/gm,'detect_3d/compress_to=0')
              .replace(/^process\/size_limit=(\d+)$/gm,(_,n)=>'process/size_limit='+Math.min(1024,Number(n)||1024));
            if(preview!==data)await writeFile(dest,preview);
          }
        }
        const after=await lstat(src);
        if(after.ino!==before.ino||after.dev!==before.dev||after.mtimeMs!==before.mtimeMs||await realpath(src)!==src)
          throw new ReviewError('Project files changed. Rescan before running.');
      }
    }
  }
  await walk('',0);
  return bytes;
}
