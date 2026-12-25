import {dirname,join} from 'node:path';
import {lstat,mkdir,realpath,writeFile} from 'node:fs/promises';
import {valid,type Recipe} from '../ui/foundation';
import {generate} from '../ui/foundation-godot';

export async function createGame(parent:string,{name,recipe}:{name:string;recipe:Recipe}){
  if(!valid(recipe)||typeof name!=='string'||!name.trim()||name.length>80)throw Error('Invalid foundation');
  const title=name.replace(/[^\p{L}\p{N} _-]/gu,' ').trim()||'Foundation';
  const base=await realpath(parent);
  for(let path=base;;path=dirname(path)){
    const inside=await lstat(join(path,'project.godot')).catch(error=>{
      if(error.code!=='ENOENT')throw error;
    });
    if(inside)throw Error('Choose a location outside an existing game.');
    if(dirname(path)===path)break;
  }
  const files=await generate(recipe,name);
  const root=join(base,title);
  // Exclusive creation also rejects symlinks, case collisions and double clicks.
  await mkdir(root,{mode:0o700});
  const dirs=new Set<string>();
  // Write the project marker last. A partial write cannot be registered as a game.
  for(const key of [...Object.keys(files).filter(k=>k!=='project.godot'),'project.godot']){
    if(!/^(?:(?:assets|textures|sounds)\/)?[\w-]+\.[\w]+$/.test(key))throw Error('Invalid generated filename');
    const path=join(root,key),dir=dirname(path);
    if(dir!==root&&!dirs.has(dir)){
      await mkdir(dir,{mode:0o700});
      dirs.add(dir);
    }
    await writeFile(path,files[key],{flag:'wx',mode:0o600});
  }
  return root;
}
