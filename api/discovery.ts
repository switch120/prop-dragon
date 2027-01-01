import type {FileHandle} from 'node:fs/promises';
import type {Asset} from './scan';

export type MeshFacts={triangles:number;bones:number;clips:string[];textures:number;instances:number};
type Doc={
  nodes:{mesh?:number;name?:string}[];meshes:{name?:string;primitives:{mode?:number;indices?:number;attributes:{POSITION:number}}[]}[];
  accessors:{count:number}[];skins?:{joints:number[]}[];animations?:{name?:string}[];images?:unknown[]
};
// Read the GLB JSON chunk once per file stamp. Do not open external references.
export async function meshDocument(fd:FileHandle,size:number):Promise<unknown>{
  const head=Buffer.alloc(20);
  if((await fd.read(head,0,20,0)).bytesRead!==20 || head.readUInt32LE()!==0x46546c67 ||
    head.readUInt32LE(4)!==2 || head.readUInt32LE(8)!==size || head.readUInt32LE(16)!==0x4e4f534a)return;
  const n=head.readUInt32LE(12);
  if(n>Math.min(size-20,8*1024*1024))return;
  const json=Buffer.alloc(n);
  if((await fd.read(json,0,n,20)).bytesRead!==n)return;
  try{return JSON.parse(json.toString());}catch{return;}
}
function meshCounts(d:Doc){
  return d.meshes.map(mesh=>mesh.primitives.reduce((total,p)=>{
    const k=d.accessors[p.indices??p.attributes.POSITION].count;
    if(!Number.isSafeInteger(k)||k<0)throw Error();
    return total+((p.mode??4)===4?Math.floor(k/3):[5,6].includes(p.mode!)?Math.max(k-2,0):0);
  },0));
}

export function meshBreakdown(doc:unknown){
  const d=doc as Doc,counts=meshCounts(d);
  const parts=d.nodes.flatMap((node,i)=>{
    if(node.mesh===undefined||!counts[node.mesh])return [];
    const label=node.name||d.meshes[node.mesh].name;
    const name=typeof label==='string'?label.slice(0,100):'Part '+(i+1);
    return [{name,triangles:counts[node.mesh]}];
  }).sort((a,b)=>b.triangles-a.triangles).slice(0,6);
  return {parts,stored:counts.reduce((n,k)=>n+k,0)};
}

export async function meshFacts(fd:FileHandle,size:number):Promise<MeshFacts|undefined>{
  try{
    const d=await meshDocument(fd,size) as Doc;
    const counts=meshCounts(d);
    const placed=d.nodes.filter(node=>node.mesh!==undefined);
    const triangles=placed.reduce((sum,p)=>sum+counts[p.mesh!],0);
    if(!Number.isSafeInteger(triangles)||!placed.length)return;
    return {triangles,instances:placed.length,textures:d.images?.length??0,
      bones:new Set(d.skins?.flatMap(s=>s.joints)).size,
      clips:(d.animations??[]).slice(0,300).map((a,i)=>a.name?.slice(0,80)||'Clip '+(i+1))};
  }catch{return;}
}

export function localTags(a:Asset){
  const words=a.path.toLowerCase().split(/[^a-z0-9]+/);
  const tags:string[]=[];
  if(a.kind==='model' && words.some(w=>/^(maps?|terrain|worlds?|levels?|arenas?|landscape)$/.test(w)))tags.push('Map');
  if(a.facts)tags.push(a.facts.bones?'Rigged':a.gameLinks?.rig.length?'Game rig':'No rig',a.facts.clips.length?'Animated':a.gameLinks?.animation.length?'Game motion':'Static',
    a.facts.textures?'Textured':'No textures');
  if(a.kind==='procedural')tags.push('Generated geometry');
  if(a.kind==='scene')tags.push('Godot scene');
  if(a.kind==='sound')tags.push(words.includes('music')?'Music':'Audio',words.at(-1)!.toUpperCase());
  if(a.aliases.length)tags.push('Duplicates');
  if(words.includes('studies'))tags.push('Study');
  tags.push(a.uses.length?'Linked':a.runtime?.length?'Runtime match':'Unlinked');
  return tags;
}
export function runtimeMatches(path:string,hints:Map<string,Set<string>>){
  const base=path.split('/').pop()!.replace(/\.[^.]+$/,'');
  // Script reads finish concurrently. Keep exact matches first, but make
  // their order and the ten selected paths stable across identical scans.
  const ordered=(key:string)=>[...(hints.get(key)??[])].sort();
  const exact=ordered(base);
  if(!base.startsWith('fit-'))return exact.slice(0,10);
  return [...new Set([...exact,...ordered(base.slice(4))])].slice(0,10);
}
