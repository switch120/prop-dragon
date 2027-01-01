// Static GLB hierarchy and Godot playback evidence. No expressions are evaluated.
type Node = {name?:string;children?:number[];mesh?:number;skin?:number};
const clean=(s:string)=>s.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,100);

export function hierarchy(nodes:Node[],joints:number[],skinCount:number){
  const parents=new Map<number,number>(),jointSet=new Set(joints);
  const named=(i:number)=>clean(nodes[i]?.name??'');
  for(const [parent,n] of nodes.entries())for(const child of n.children??[]){
    if(child>=nodes.length||child===parent||parents.has(child))throw Error('Invalid node hierarchy');
    parents.set(child,parent);
  }
  const complete=new Set<number>();
  for(const start of parents.keys()){
    if(complete.has(start))continue;
    const seen=new Set<number>();
    for(let id:number|undefined=start;id!==undefined&&!complete.has(id);id=parents.get(id)){
      if(seen.has(id))throw Error('Cyclic node hierarchy');
      seen.add(id);
    }
    for(const id of seen)complete.add(id);
  }
  // Only rigid meshes parented under a skin joint. Never assume a joint used
  // for skinning, or an empty name search, is evidence of an attached object.
  const attached=[];
  let count=0,depthLimited=false;
  if(joints.length)for(const [index,n] of nodes.entries()){
    if(n.mesh===undefined||n.skin!==undefined)continue;
    let id=parents.get(index);
    for(let depth=0;id!==undefined&&depth<32;depth++){
      if(jointSet.has(id)){
        count++;
        if(attached.length<12)attached.push({index,node:named(index),mesh:n.mesh,
          parent:named(parents.get(index)!),joint:named(id),jointIndex:id,depth:depth+1});
        id=undefined;
        break;
      }
      id=parents.get(id);
    }
    if(id!==undefined)depthLimited=true;
  }
  return {nodeCount:nodes.length,meshNodeCount:nodes.filter(n=>n.mesh!==undefined).length,skinCount,
    nodeNames:nodes.length<=16?nodes.map((_,i)=>named(i)):undefined,
    rigidAttachments:{items:attached,totalFound:count,truncated:count>attached.length,depthLimited}};
}

export function importHints(lines:string[]){
  function flag(key:string){
    const s=lines.find(line=>line.trim().split('=')[0]?.trim()===key)?.split('=')[1]?.trim();
    return s==='true'?true:s==='false'?false:undefined;
  }
  const fps=Number(lines.find(line=>/^\s*animation\/fps\s*=/.test(line))?.split('=')[1]);
  return {generateLODs:flag('meshes/generate_lods'),useNameSuffixes:flag('nodes/use_name_suffixes'),animationImport:flag('animation/import'),
    animationFps:fps>0&&fps<=1000?fps:undefined};
}

// Match only quoted names and small constant lists used by animation code.
// Report a suffix candidate separately even if an exact key also exists.
export function playbackHints(lines:string[],rawNames:string[]){
  const requests=new Set<string>(),groups:{state:string;orderedNames:string[];line:number}[]=[];
  const playerPaths=new Set<string>(),surfaces=new Set<number>();
  const names=new Set(rawNames);
  let checksAvailable:number|undefined,playerMissing:number|undefined,materialMesh:string|undefined;
  const add=(name:string)=>{if(requests.size<64)requests.add(name);};
  const literal=/^&?["']([\w .:/|-]{1,96})["']$/;
  const lists=new Map<string,string[]>();
  // A quoted example of a call is data. Keep only simple name literals.
  const code=lines.map(line=>line.length>2048?'':line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,
    s=>literal.test(s)?s:'""'));
  const lookedUp=new Set<string>();
  for(const [i,line] of code.entries()){
    const key=line.match(/\b([A-Za-z_]\w{0,63})\s*\[\s*\w+\s*\]/)?.[1];
    if(key&&/anim|clip|motion/i.test(key)&&code.slice(i,i+10).some(l=>l.includes('.has_animation(')))lookedUp.add(key);
  }
  let inAnimationMap=false;
  for(const [i,line] of code.entries()){
    if(!line)continue;
    const dictionary=line.match(/^\s*const\s+(\w{1,64})\s*(?::\s*Dictionary)?\s*:?=\s*\{\s*$/);
    if(dictionary)inAnimationMap=lookedUp.has(dictionary[1]);
    if(/^\s*\}/.test(line))inAnimationMap=false;
    const path=line.match(/\$([\w/]{0,100}AnimationPlayer)\b/);
    if(path&&playerPaths.size<4)playerPaths.add(path[1]);
    if(/\.has_animation\s*\(/.test(line))checksAvailable??=i+1;
    if(/\bif\s+\w*(?:player|anim)\s*==\s*null\b/i.test(line))playerMissing??=i+1;
    const mesh=line.match(/\bfind_child\(["']([\w .-]{1,80})["']/);
    if(mesh&&code.slice(i,i+18).some(l=>l.includes('surface_get_material(')))materialMesh=mesh[1];
    for(const m of line.matchAll(/\bset_surface_override_material\(\s*(\d{1,3})\s*,/g))if(surfaces.size<12)surfaces.add(+m[1]);
    const ordered=inAnimationMap&&line.match(/^\s*&?["']([\w .-]{1,48})["']\s*:\s*\[([^\]]{1,768})\]/);
    const constant=line.match(/^\s*const (\w{1,64})\s*:?=\s*\[([^\]]{1,768})\]/);
    if(ordered||constant){
      const entries=(ordered||constant)![2].split(',').map(s=>s.trim().match(literal)?.[1]);
      if(entries.length<=12&&entries.every((s):s is string=>!!s)){
        if(constant&&lists.size<48)lists.set(constant[1],entries);
        if(ordered&&groups.length<10&&entries.some(s=>names.has(s)))groups.push({state:ordered[1],orderedNames:entries,line:i+1});
      }
    }
    for(const m of line.matchAll(/\b(\w{1,80})\.(play|get_animation|has_animation)\(\s*&?["']([\w .:/|-]{1,96})["']/g)){
      if(m[2]!=='play'||/anim|player/i.test(m[1])||names.has(m[3]))add(m[3]);
    }
    const loop=line.match(/^\s*for (\w+) in (\w+):/);
    if(loop&&code.slice(i+1,i+5).some(l=>l.includes('.get_animation('+loop[1]+')')))
      lists.get(loop[2])?.forEach(add);
    const assignment=line.match(/^\s*(\w+)\s*=\s*&?["']([\w .:/|-]{1,96})["']\s*$/);
    if(assignment){
      for(const next of code.slice(i+1,i+22)){
        if(/^func /.test(next))break;
        const call=next.match(/\b(\w+)\.play\(\s*(\w+)\s*[,)]/);
        if(call&&/anim|player/i.test(call[1])&&call[2]===assignment[1]){add(assignment[2]);break;}
      }
    }
  }
  const suffixes=new Map<string,string[]>();
  for(const raw of rawNames){
    const base=raw.replace(/[-_$](?:loop|cycle|loop_mode)$/i,'');
    if(raw!==base&&requests.has(base))suffixes.set(base,[...(suffixes.get(base)??[]),raw].slice(0,4));
  }
  const requested=[...requests].map(key=>({key,exactRaw:names.has(key),possibleSuffixMatches:suffixes.get(key)}));
  if(!(requested.length||groups.length||playerPaths.size||surfaces.size))return;
  return {playerPaths:[...playerPaths],requested,orderedCandidateLists:groups,checksAvailable,playerMissing,
    surfaceOverrides:surfaces.size?{meshNameHint:materialMesh,indices:[...surfaces]}:undefined};
}
