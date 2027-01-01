import {GameIndex,gameSource,type GameLinks,type GameSource} from './game-links';
import {modelReview,soundShortlist,type ReviewHint} from './review-metadata';
import {waveFormat,type WaveFormat} from './wav';
import {actionEvidence,gameDetails,controls} from './game-details';
import {releaseFile,releaseFileLimit,releaseHint} from './release-targets';
import {meshFacts,runtimeMatches,type MeshFacts} from './discovery';
import { createHash } from 'node:crypto';
import { extractCredits, type Credit } from './credits';
import { constants, type Stats } from 'node:fs';
import { lstat, open, readdir, realpath, type FileHandle } from 'node:fs/promises';
import { basename, dirname, extname, join, normalize, resolve } from 'node:path';

export type Asset = {
  id: string;
  name: string;
  path: string;
  kind: 'model' | 'sound' | 'scene' | 'procedural';
  bytes: number;
  mtime: number;
  version?: string;
  credit?: Credit;
  facts?:MeshFacts;
  gameLinks?:GameLinks;
  scriptRefs?:string[];
  sceneUses?:import('./game-links').SceneUse[];
  cueKeys?:string[];
  runtime?:string[];
  runtimeWorld?:{nodes:number;script:string};
  review?:ReviewHint;
  wave?:WaveFormat;
  referenceVersions?:Record<string,string>;
  indirect?:string[];
  shaders?:string[];
  lodHints?:{path:string;bias:number;shared:boolean}[];
  uses: string[];
  aliases: string[];
};

const maxSource = 2 * 1024 * 1024;
export const maxMedia = 256 * 1024 * 1024;
export const skipFolder = /^(?:builds?|dist|out|exports?|node_modules|vendor|coverage|tests?|test-results|tools|docs|previews?|cache|history|catalog_swaps|backups?|artifacts|tmp|temp|__pycache__|.*\.app)$/i;
export const sensitive = /(?:^|[-_. ])(?:secrets?|credentials?|passwords?|api[-_]?keys?|tokens?|private[-_]?keys?)(?:[-_. ]|$)/i;
const sourceTypes = new Set(['.gd', '.tscn', '.tres']);
const soundTypes = new Set(['.wav', '.ogg', '.mp3']);
type Entry = { path: string; ext: string; stat: Stats };
type Analysis = {smallScene?:{nodes:number;script:string};buildsWorld?:boolean;bindings?:[string,number][]; gameSource:GameSource; help:boolean;raw:boolean; bias?:number;shared?:boolean;procedural: boolean; refs: string[]; hints:string[] };
type Cached = { stamp: string; hash?: string; wave?:WaveFormat; analysis?: Analysis; facts?:MeshFacts };
// Store digests and extracted references, never project source or binary contents.
const cache = new Map<string, Cached>();

function stamp(info: Stats) {
  return [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':');
}

export function assetVersion(info: Stats) {
  return createHash('sha256').update(stamp(info)).digest('hex').slice(0, 24);
}

export function assetId(path:string) {
  return createHash('sha256').update(path).digest('hex').slice(0, 24);
}

function transient(error: unknown) {
  // An editor may move files mid-scan. Permission failures, however, must
  // leave the last good catalog intact rather than hiding a subtree.
  return ['ENOENT', 'ELOOP', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');
}

async function inspect<T>(file: string, stat: Stats, read: (fd: FileHandle) => Promise<T>) {
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    // Validate the open descriptor as well as the path. The editor may replace
    // a file or move its parent during a scan of an indexed game.
    const actual = process.platform === 'linux' ? '/proc/self/fd/' + fd.fd : file;
    if (await realpath(actual) !== file || stamp(await fd.stat()) !== stamp(stat)) return;
    const result = await read(fd);
    if (stamp(await fd.stat()) === stamp(stat)) return result;
  } finally {
    await fd.close();
  }
}

async function knownFile(root: string, path: string, ext: string, limit: number) {
  const stat = await lstat(join(root, path));
  if (stat.isFile() && stat.size > 0 && stat.size <= limit) return { path, ext, stat };
}

// Preview only a catalogued source with its exact scanned identity. Do not
// add these formats to the generic media, download or thumbnail routes.
export async function readSceneSource(root:string, item:Asset){
  const ext=extname(item.path).toLowerCase(),file=join(root,item.path);
  if(!file.startsWith(root+'/')||item.path!==normalize(item.path)||
    !((item.kind==='scene'&&ext==='.tscn')||(item.kind==='procedural'&&ext==='.gd')))return;
  const entry=await knownFile(root,item.path,ext,maxSource);
  if(!entry||assetVersion(entry.stat)!==item.version||entry.stat.nlink!==1)return;
  return inspect(file,entry.stat,async fd=>{
    const data=Buffer.alloc(entry.stat.size);
    if((await fd.read(data,0,data.length,0)).bytesRead!==data.length||data.includes(0))return;
    return data.toString('utf8');
  });
}

// Limit concurrent open files and avoid loading binary models into memory.
async function each<T>(items: T[], run: (item: T) => Promise<void>) {
  let cursor = 0;
  let failure: unknown;
  await Promise.all(Array.from({ length: Math.min(items.length, 8) }, async () => {
    while (!failure && cursor < items.length) {
      const item = items[cursor++];
      try { await run(item); }
      catch (error) { if (!transient(error)) failure = error; }
    }
  }));
  // Let the other open descriptors drain before the queue starts a new job.
  if (failure) throw failure;
}

async function inventory(root: string, singleLink: boolean) {
  const files: Entry[] = [];
  const notes:string[]=[];
  let dirs = [''];
  while (dirs.length) {
    const next: string[] = [];
    const found: string[] = [];
    await each(dirs, async dir => {
      const folder = join(root, dir);
      if (await realpath(folder) !== folder) return;
      const entries = await readdir(folder, { withFileTypes: true });
      if (dir && entries.some(item => item.name === 'project.godot')) return;
      // A .gdignore can also mark a folder of source models or studies. Keep
      // those files eligible for exact duplicate detection outside the game.
      for (const e of entries) {
        if (e.name.startsWith('.') || sensitive.test(e.name) || /[\\\x00-\x1f]/.test(e.name)) continue;
        if(!dir&&e.isFile()&&releaseFile.test(e.name))notes.push(e.name);
        const path = join(dir, e.name);
        if (e.isDirectory() && !skipFolder.test(e.name)) next.push(path);
        if (e.isFile() && /\.(?:glb|wav|ogg|mp3|tscn|tres|gd|png|jpg|webp|svg|cs|gdshader)$/i.test(e.name)) found.push(path);
      }
    });
    await each(found, async path => {
      const ext = extname(path).toLowerCase();
      const entry = await knownFile(root, path, ext, sourceTypes.has(ext) ? maxSource : maxMedia);
      if (entry && (!singleLink || entry.stat.nlink===1)) files.push(entry);
    });
    dirs = next;
  }
  return {files:files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0),notes:notes.sort()};
}

function analyze(source: string, path: string): Analysis {
  const refs = new Set<string>(), hints=new Set<string>();
  // Literal references only. Do not run game scripts, evaluate expressions,
  // or treat comments and constructor names inside strings as executable code.
  const tokens = /\.gd$/i.test(path)
    ? /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g
    : /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[;#][^\n]*/g;
  const code = source.replace(tokens, (token: string, offset: number) => {
    if (token[0] === '#' || token[0] === ';') return '';
    const value = token.slice(1, -1);
    if(/^[a-zA-Z0-9_-]{4,90}$/.test(value)) hints.add(value);
    if (/\.(?:glb|wav|ogg|mp3|tscn|tres|gd|gdshader)$/i.test(value)) {
      if (value.startsWith('res://')) refs.add(normalize(value.slice(6)));
      else if (!value.includes(':') && !value.startsWith('/') &&
               /(?:\b(?:preload|load)\s*\(|\bpath\s*=)\s*$/.test(source.slice(Math.max(0, offset - 50), offset))) {
        refs.add(join(dirname(path), value));
      }
    }
    return ' ';
  });
  if(path.endsWith('.gd')){
    for(const match of code.matchAll(/\bstreams\s*\.\s*([a-zA-Z_]\w{1,89})\b/g))hints.add(match[1]);
  }
  const procedural = /\b(?:SurfaceTool|MeshDataTool|(?:Array|Immediate|Box|Cylinder|Sphere|Capsule|Prism|Plane|Quad|Torus|RibbonTrail|TubeTrail|Text)Mesh|CSG\w+3D)\s*\.\s*new\s*\(/.test(code)
    || /\.\s*(?:add_surface_from_arrays|surface_add_vertex|add_vertex)\s*\(/.test(code);
  const bias=Number(code.match(/\.lod_bias\s*=\s*(\d+(?:\.\d*)?)\s*$/m)?.[1]);
  const shared=/\.mesh\s*=\s*\w+\.mesh\b/.test(code);
  // A sparse entry scene alone is often just a menu. Require a 3D root,
  // its actual script binding and evidence of world construction in that file.
  let smallScene:Analysis['smallScene'];
  if(path.endsWith('.tscn')){
    const nodes=source.match(/^[ \t]*\[node\b[^\r\n]*/gm)??[];
    if(nodes.length&&nodes.length<=3&&/\btype="Node3D"/.test(nodes[0]!)&&!nodes.some(n=>/\btype="Marker3D"/.test(n))){
      const root=source.slice(source.indexOf(nodes[0]!)).split(/\n[ \t]*\[/,1)[0];
      const id=root.match(/^\s*script\s*=\s*ExtResource\("([^"]+)"\)/m)?.[1];
      if(id)for(const row of source.matchAll(/^[ \t]*\[ext_resource\s+[^\r\n]+/gm)){
        const ref=row[0].match(/\bpath="res:\/\/([^"]+\.gd)"/)?.[1];
        if(ref&&refs.has(ref)&&row[0].match(/\bid="([^"]+)"/)?.[1]===id)smallScene={nodes:nodes.length,script:ref};
      }
    }
  }
  const buildsWorld=path.endsWith('.gd')&&/\badd_child\s*\(/.test(code)&&
    /\.\s*(?:new|instantiate)\s*\(/.test(code)&&
    (/\b(?:World3D|GridMap|MultiMeshInstance3D)\s*\.\s*new\s*\(/.test(code)||
      /\b(?:build|generate|prepare|create|spawn)_(?:maps?|levels?|world|terrain|rooms?|chunks?)\s*\(/i.test(code));
  return {smallScene,buildsWorld, bindings:path.endsWith('.gd')?actionEvidence(source):undefined,gameSource:gameSource(path,source), ...controls(code),bias:bias>0&&bias<=128?bias:undefined,shared,procedural, refs: [...refs],hints:[...hints] };
}

async function detail(root: string, entry: Entry, hash:boolean) {
  const file = join(root, entry.path);
  const key = stamp(entry.stat);
  const cached = cache.get(file);
  if (cached?.stamp === key && (!hash||cached.hash)) return cached;
  const result: Cached | undefined = await inspect(file, entry.stat, async fd => {
    if (sourceTypes.has(entry.ext)) {
      return { stamp: key, analysis: analyze(await fd.readFile('utf8'), entry.path) };
    }
    if(entry.ext==='.wav'){
      const head=Buffer.alloc(Math.min(entry.stat.size,4096));
      const n=(await fd.read(head,0,head.length,0)).bytesRead;
      return {stamp:key,wave:waveFormat(head.subarray(0,n))};
    }
    const facts=await meshFacts(fd,entry.stat.size);
    if(!hash)return {stamp:key,facts};
    const digest = createHash('sha256');
    for await (const chunk of fd.createReadStream({ autoClose: false, end: entry.stat.size - 1 })) digest.update(chunk);
    return { stamp: key, facts, hash: digest.digest('hex') };
  });
  if (result) {
    if (cache.size >= 12000) cache.delete(cache.keys().next().value!);
    cache.set(file, result);
  }
  return result;
}

// A tool host may grant access to just one game. Exclude hard links in
// that mode, including optional manifests outside the ordinary inventory.
// Optional private inventory for Copper. Preserve the public catalog shape
// and revision, including for clients that do not request a source index.
export async function scan(root: string,creations=false,singleLink=false,
  onSource?:(entry:{path:string;version:string;bytes:number})=>void) {
  const scopedFile = async (...args:Parameters<typeof knownFile>)=>{
    const entry=await knownFile(...args);
    return singleLink && entry?.stat.nlink!==1 ? undefined : entry;
  };
  root = resolve(root);
  if (await realpath(root) !== root) throw new Error('Expected a project mount');
  const config = await scopedFile(root, 'project.godot', '.godot', maxSource);
  if (!config) throw new Error('Invalid project.godot');
  const source = await inspect(join(root, config.path), config.stat, fd => fd.readFile('utf8'));
  if (!source) throw new Error('Project changed during scan');
  const {files,notes} = await inventory(root,singleLink);
  const settings=gameDetails(source,basename(root));
  for(const name of notes){
    try{
      const entry=await scopedFile(root,name,extname(name),releaseFileLimit);
      if(!entry||entry.stat.nlink!==1)continue;
      const hint=await inspect(join(root,name),entry.stat,async fd=>{
        const buffer=Buffer.alloc(entry.stat.size);
        if((await fd.read(buffer,0,buffer.length,0)).bytesRead===buffer.length)
          return releaseHint(name,buffer.toString('utf8'));
      });
      if(hint)settings.releaseHints.push(...hint);
    }catch{/* Optional project notes must not make the game unavailable. */}
  }
  const credits = new Map<string,Credit>();
  const manifests = new Set<string>();
  for (const f of files) if (soundTypes.has(f.ext)) manifests.add(join(dirname(f.path),'manifest.json'));
  manifests.add('tools/sound_review/fit_manifest.json');
  manifests.add('tools/sound_review/freesound_fit.json');
  // Later, fitted manifests take priority over historical authoring records.
  for (const name of manifests) {
    try {
      const entry = await scopedFile(root,name,'.json',maxSource);
      if (!entry) continue;
      const content = await inspect(join(root,name),entry.stat,fd=>fd.readFile('utf8'));
      if (content) for (const [path, credit] of extractCredits(name,JSON.parse(content))) credits.set(path,credit);
    } catch (error) {
      if (!(error instanceof SyntaxError) && !transient(error)) throw error;
    }
  }
  // Optional review indexes are metadata only, never assets or paths to serve.
  const optional=async <T>(path:string,parse:(text:string)=>T)=>{
    try{
      const entry=await scopedFile(root,path,extname(path),maxSource);
      if(entry?.stat.nlink===1)return await inspect(join(root,path),entry.stat,async fd=>parse(await fd.readFile('utf8')));
    }catch(error){
      if(!(error instanceof SyntaxError)&&!transient(error))throw error;
    }
  };
  const labels=await optional('previews/model-review/catalog.csv',modelReview);
  const shortlist=await optional('tools/sound_review/freesound.json',soundShortlist);
  const versions=new Map(files.map(f=>[f.path,assetVersion(f.stat)]));
  const index=new GameIndex();
  const cueContext=new Map<string,string>();
  const bySize = new Map<number, number>();
  for (const f of files) {
    if (f.ext === '.glb') bySize.set(f.stat.size, (bySize.get(f.stat.size) ?? 0) + 1);
  }
  const details = new Map<string, Cached>();
  await each(files, async file => {
    if(file.ext==='.wav'||file.ext==='.glb'){
      const path=file.path+'.import';
      try{
        const entry=await scopedFile(root,path,'.import',maxSource);
        if(entry)versions.set(path,assetVersion(entry.stat));
      }catch(error){if(!transient(error))throw error;}
    }
    if (sourceTypes.has(file.ext) || file.ext === '.glb'||file.ext==='.wav') {
      const data = await detail(root,file,file.ext==='.glb'&&(creations||bySize.get(file.stat.size)!>1));
      if (data) details.set(file.path, data);
    }
  });

  const uses = new Map<string, Set<string>>();
  const record = (from: string, refs: string[]) => {
    for (const ref of refs) {
      if (ref === from) continue;
      if (!uses.has(ref)) uses.set(ref, new Set());
      uses.get(ref)!.add(from);
    }
  };
  record(config.path, analyze(source, config.path).refs);
  // Cue sheets can be the only literal path in a dynamically resolved sound bank.
  for(const folder of new Set(files.filter(f=>soundTypes.has(f.ext)).map(f=>dirname(f.path)))){
    for(const sheetName of ['cues.json','combat_cues.json']){
      const path=join(folder,sheetName);
      try{
        const entry=await scopedFile(root,path,'.json',maxSource);
        if(!entry)continue;
        const text=await inspect(join(root,path),entry.stat,fd=>fd.readFile('utf8'));
        const sheet=text&&JSON.parse(text);
        versions.set(path,assetVersion(entry.stat));
        if(Array.isArray(sheet?.cues))for(const row of sheet.cues){
          for(const name of [row?.file,...(Array.isArray(row?.files)?row.files:[])]){
            if(typeof name==='string' && /^[^/\\]+\.(wav|ogg|mp3)$/i.test(name)){
              const asset=join(folder,name);
              record(path,[asset]);
              index.cue(row.id,asset,path);
              if(typeof row.when==='string')cueContext.set(asset,row.when.slice(0,160));
            }
          }
        }
      }catch(error){if(!(error instanceof SyntaxError)&&!transient(error))throw error;}
    }
  }
  const hints=new Map<string,Set<string>>();
  // Parallel reads finish out of order. Keep runtime hints and the catalog
  // revision stable across fresh scans, including the ten-match cutoff.
  for(const {path} of files)for(const key of details.get(path)?.analysis?.hints??[]){
    if(!hints.has(key))hints.set(key,new Set());
    hints.get(key)!.add(path);
  }
  const groups = new Map<string, Entry[]>();
  for (const file of files) {
    const data = details.get(file.path);
    if (data?.analysis) {
      record(file.path,data.analysis.refs);
      index.sources.set(file.path,data.analysis.gameSource);
    }
    if (!sourceTypes.has(file.ext)&&!soundTypes.has(file.ext)&&file.ext!=='.glb') continue;
    if (file.ext === '.tres' || (file.ext === '.gd' && !data?.analysis?.procedural)) continue;
    // Only byte-identical GLBs collapse. A sound or scene can intentionally
    // have different import settings or behavior at each path.
    const key = !creations&&data?.hash ? 'glb:' + data.hash : file.path;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(file);
  }
  const assets: Asset[] = [];
  for (const members of groups.values()) {
    // Prefer a shipped assets/ path over authoring studies and keep tie breaks
    // stable. A replacement in place retains its ID even when its bytes change.
    const rank = (file: Entry) => /(^|\/)assets\//i.test(file.path) ? 0 : uses.has(file.path) ? 1 : 2;
    members.sort((a, b) => rank(a) - rank(b));
    const { path, ext, stat } = members[0];
    const name = basename(path, extname(path)).replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase());
    const kind = ext === '.glb' ? 'model' : ext === '.gd' ? 'procedural' : soundTypes.has(ext) ? 'sound' : 'scene';
    const runtime=runtimeMatches(path,hints);
    const direct=[...new Set(members.flatMap(item=>[...(uses.get(item.path)??[])]))].sort();
    const scripts=[...new Set([...direct,...runtime])].filter(p=>p.endsWith('.gd'));
    const indirect=kind==='model'? [...new Set(scripts.flatMap(p=>[...(uses.get(p)??[])]))]
      .filter(p=>p.endsWith('.gd')&&!scripts.includes(p)).sort().slice(0,16):[];
    const shaders=kind==='model'?[...new Set(scripts.flatMap(p=>details.get(p)?.analysis?.refs??[]))]
      .filter(p=>p.endsWith('.gdshader')&&versions.has(p)).sort().slice(0,16):[];
    const references=[...direct,...runtime,...indirect,...shaders,...members.map(m=>m.path+'.import')];
    const referenceVersions=Object.fromEntries(references.filter(p=>versions.has(p)).map(p=>[p,versions.get(p)!]));
    const review=kind==='model'?members.map(m=>labels?.get(m.path)).find(Boolean):kind==='sound'?{
      context:cueContext.get(path),
      reason:!credits.get(path)?.manifest.startsWith('tools/sound_review/')&&
        path.startsWith('public/audio/')&&shortlist?.has(basename(path,ext).replace(/^fit-/,''))?'Shortlist without a recorded fit':undefined
    }:undefined;
    const lodHints=kind==='model'?[...new Set([...runtime,...(uses.get(path)??[])])].flatMap(file=>{
      const a=details.get(file)?.analysis;
      return a?.bias?[{path:file,bias:a.bias,shared:!!a.shared}]:[];
    }):[];
    let creation;
    if(creations&&ext==='.glb'&&details.get(path)?.hash){
      const marker=join(dirname(path),'.'+details.get(path)!.hash+'.json');
      try{
        const info=await scopedFile(root,marker,'.json',24000);
        const json=info&&await inspect(join(root,marker),info.stat,fd=>fd.readFile('utf8'));
        if(json)creation=JSON.parse(json);
      }catch(e){if(!transient(e)&&!(e instanceof SyntaxError))throw e;}
    }
    const entryScene=kind==='scene'&&settings.main==='res://'+path?details.get(path)?.analysis?.smallScene:undefined;
    assets.push({
      ...(entryScene&&details.get(entryScene.script)?.analysis?.buildsWorld?{runtimeWorld:entryScene}:{}),
      ...(creation?{creation}:{}),
      ...(lodHints.length?{lodHints}:{}),
      id: assetId(path),
      version: assetVersion(stat),
      facts:details.get(path)?.facts, runtime,
      path, kind, name, bytes: stat.size, mtime: stat.mtimeMs,
      ...(credits.has(path) ? {credit:credits.get(path)} : {}),
      aliases: members.slice(1).map(item => item.path),
      uses:direct,
      ...(review&&(review.label||review.reason||review.context)?{review}:{}),
      ...(details.get(path)?.wave?{wave:details.get(path)!.wave}:{}),
      ...(indirect.length?{indirect}:{}),...(shaders.length?{shaders}:{}),
      ...(Object.keys(referenceVersions).length?{referenceVersions}:{}),
    });
  }
  const keys=index.soundKeys();
  for(const asset of assets)if(asset.kind==='sound'&&keys.has(asset.path))asset.cueKeys=keys.get(asset.path);
  index.connect(assets.filter(a=>a.kind==='model'),new Set(assets.filter(a=>a.kind==='sound').map(a=>a.path)));
  // Files may vanish during an ordinary save, but losing the mount itself
  // must never turn the last good inventory into a mass removal notice.
  const finalConfig = await scopedFile(root,config.path,config.ext,maxSource);
  if (!finalConfig || stamp(finalConfig.stat)!==stamp(config.stat) || await realpath(root)!==root)
    throw new Error('Project changed during scan');
  const scripts=files.filter(f=>f.ext==='.gd'&&details.get(f.path)?.analysis);
  const signals=new Map(settings.actions.map(name=>[name,0]));
  for(const item of scripts)for(const [key,mask] of details.get(item.path)?.analysis?.bindings??[]){
    if(signals.has(key))signals.set(key,signals.get(key)!|mask);
  }
  const game={...settings,scripts:scripts.length,bindings:Object.fromEntries(signals),
    inputHelp:scripts.some(f=>details.get(f.path)?.analysis?.help),
    rawKeys:scripts.filter(f=>details.get(f.path)?.analysis?.raw).slice(0,12).map(f=>f.path)};
  const catalog=files.map(f=>({id:assetId(f.path),
    name:basename(f.path),kind:f.ext.slice(1),version:assetVersion(f.stat),mtime:f.stat.mtimeMs}));
  if(onSource)for(const f of files)if(details.get(f.path)?.analysis)
    onSource({path:f.path,version:assetVersion(f.stat),bytes:f.stat.size});
  return {name:game.name,version:game.version,renderer:game.renderer,game,catalog,assets};
}
