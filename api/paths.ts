import {join, isAbsolute} from 'node:path';
import {readFileSync} from 'node:fs';

export const desktop = process.env.PD_NATIVE_HOME;
export const jobs = desktop ? join(desktop,'jobs') : '/jobs';
export const samples = desktop ? join(process.cwd(),'samples') : '/samples';
const roots = new Map<string,string>();
if(desktop){
  const saved=JSON.parse(readFileSync(join(desktop,'projects.json'),'utf8'));
  for(const [id,dir] of Object.entries(saved)){
    if(!/^[a-f0-9]{16}$/.test(id)||typeof dir!=='string'||!isAbsolute(dir)||dir==='/')
      throw Error('Invalid project registry');
    roots.set(id,dir);
  }
}
export const nativeProjects=()=>Array.from(roots.keys());
export function gameRoot(id:string){
  if(!desktop)return '/games/'+id;
  const dir=roots.get(id);
  if(!dir)throw Error('Unknown native project');
  return dir;
}
