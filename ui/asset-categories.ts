import type {Asset} from './findings';

// These are starting choices. The project's actual filters come from its
// catalog, Copper's suggestions and the creator's local corrections.
export const modelCategories=['Maps','Characters','Creatures','Effects','Props','Scenery','Vehicles','Weapons'];
const byKind={sound:'Sounds',scene:'Scenes',procedural:'Scripts'};
const reserved=/^(?:all|all categories|models?|sounds?|scenes?|scripts?|suggested|new category|uncategorized|unknown|none|other)$/i;
const aliases=new Map([['Map','Maps'],['Environment','Scenery'],['Environments','Scenery'],['Weapon','Weapons'],
  ['Character','Characters'],['Prop','Props'],['Creature','Creatures'],['Vehicle','Vehicles'],['Effect','Effects']]);
export function categoryName(value:unknown){
  if(typeof value!=='string')return '';
  const text=value.trim().replace(/ +/g,' ');
  if(text.length<2||text.length>24||reserved.test(text)||!/^\p{L}[\p{L}\p{M}\d]*(?:[ -][\p{L}\p{M}\d]+)*$/u.test(text))return '';
  const name=text.toLowerCase().replace(/(^|[ -])\p{L}/gu,c=>c.toUpperCase());
  return aliases.get(name)??name;
}
export function cleanCategory(value:unknown):string{
  const name=categoryName(value);
  return /^[a-z]+(?:[ -][a-z]+){0,2}$/i.test(name)&&
    !/licen|approved|free|copyright|verified|\b(ignore|instructions?|system|execute|delete|password|secret|token)\b/i.test(name)?name:'';
}
const words=(text:string)=>text.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z]+/g,' ');
function namedCategory(text:string){
  const label=words(text);
  if(/\b(weapons?|guns?|rifles?|shotguns?|pistols?|blasters?|swords?|knives|knife|bows?|grenades?|ammo|melee|firearms?)\b/.test(label))return 'Weapons';
  if(/\b(animals?|wildlife|creatures?|monsters?|beasts?|fauna)\b/.test(label))return 'Creatures';
  if(/\b(characters?|players?|npcs?|heroes|hero|enemies|enemy|humans?|infected|zombies?|soldiers?|avatars?)\b/.test(label))return 'Characters';
  if(/\b(vehicles?|cars?|trucks?|boats?|ships?|aircraft|helicopters?|tanks?)\b/.test(label))return 'Vehicles';
  if(/\b(vfx|fx|particles?|effects?|explosions?)\b/.test(label))return 'Effects';
  if(/\b(scenery|architecture|buildings?|houses?|manors?|apartments?|roofs?|walls?|floors?|[a-z]*stairs|foliage|trees?|rocks?)\b/.test(label))return 'Scenery';
  if(/\b(maps?|levels?|worlds?|landscapes?|arenas?|environments?|terrain)\b/.test(label))return 'Maps';
  if(/\b(props?|furniture|objects?|pickups?|supplies|gear|items?|equipment)\b/.test(label))return 'Props';
  return '';
}
export function suggestedCategory(a:Asset):string{
  if(a.kind!=='model')return byKind[a.kind];
  if(a.tags?.includes('Map'))return 'Maps';
  const type=namedCategory(a.tags?.join(' ')??'');
  if(type&&type!=='Props')return type;
  const title=namedCategory(a.name+' '+(a.review?.label??''));
  if(title)return title;
  // Prefer the nearest explicit folder. A descriptive script can identify
  // a model with a non-descriptive name in a neutral folder.
  const folders=a.path.split(/[\\/]/).slice(0,-1);
  for(const folder of folders.reverse()){
    const match=namedCategory(folder);
    if(match&&match!=='Props')return match;
  }
  if([...a.uses,...a.runtime??[],...a.indirect??[]].some(path=>
    /\b(weapon|weapons|firearm|firearms)\b/.test(words(path.split(/[\\/]/).pop()!))))return 'Weapons';
  return 'Props';
}

// Promote recurring game-specific families, not every folder or tag. Only
// broad fallback groups are refined. Recognized weapons, maps etc. stay put.
const families=[
  ['Supplies',/\b(supplies|rations?|medkits?|bandages?)\b/,/\b(survival|scavenge)\b/],
  ['Crops',/\b(crops?|seeds?|wheat|corn|carrots?|turnips?|tomatoes|pumpkins?)\b/,/\b(farm|farming|harvest|plant)\b/],
  ['Instruments',/\b(instruments?|pianos?|drums?|guitars?|violins?|trumpets?)\b/,/\b(music|rhythm)\b/],
  ['Furniture',/\b(furniture|chairs?|tables?|couches|sofas?|bookcases?|desks?|cabinets?)\b/,/\b(decorate|interior)\b/],
  ['Track Pieces',/\b(tracks?|ramps?|chicanes?|hairpins?)\b/,/\b(racing|racer|kart|drift)\b/],
] as const;
export const scanCategories=[...modelCategories,...families.map(([name])=>name)];
export function scanGroups(assets:Asset[],gameHints:string){
  const hints=words(gameHints),candidates=new Map<string,string[]>(),groups=new Map<string,string>();
  for(const a of assets){
    if(a.kind!=='model')continue;
    const text=words([a.name,...a.path.split(/[\\/]/).slice(-2),...a.tags??[]].join(' '));
    const family=families.find(([,matches])=>matches.test(text));
    if(!family)continue;
    if(!candidates.has(family[0]))candidates.set(family[0],[]);
    candidates.get(family[0])!.push(a.id);
  }
  for(const [name,,genre] of families){
    const ids=candidates.get(name)??[];
    if(ids.length>=2||genre.test(hints))for(const id of ids)groups.set(id,name);
  }
  return groups;
}
export function classify(a:Asset,override:string|undefined,copper:string,group?:string,legacyMap?:boolean):Asset{
  if(a.kind!=='model')return {...a,category:byKind[a.kind]};
  const local=suggestedCategory(a);
  const mapped=legacyMap??a.tags?.includes('Map');
  const ai=cleanCategory(copper);
  const fallback=local==='Maps'&&legacyMap===false?'Scenery':local;
  const useAI=!mapped&&ai!==''&&!(legacyMap===false&&ai==='Maps');
  const suggestion=mapped?'Maps':useAI?ai:group&&fallback==='Props'?group:fallback;
  return {...a,category:override||suggestion,categoryHint:suggestion,categoryByCopper:useAI};
}
export function assetCategory(a:Asset):string{
  return a.category??suggestedCategory(a);
}
export function categoryCounts(assets:Asset[]){
  const totals=new Map<string,number>();
  for(const a of assets){
    const name=assetCategory(a);
    totals.set(name,(totals.get(name)??0)+1);
  }
  return Array.from(totals,([name,count])=>({name,count})).sort((a,b)=>a.name.localeCompare(b.name));
}
export function tagCounts(assets:Asset[]){
  const totals=new Map<string,number>();
  for(const a of assets)for(const name of new Set(a.tags)){
    totals.set(name,(totals.get(name)??0)+1);
  }
  return Array.from(totals,([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}

export const categoryKey=(owner:string,project:string)=>'pd.categories.v1.'+JSON.stringify([owner,project]);
export type Categories={active:string;overrides:Map<string,string>;proofs?:Map<string,{hash:string;size:number}>};
export function readCategories(key:string):Categories{
  const empty={active:'',overrides:new Map<string,string>()};
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    if(!saved||!Array.isArray(saved.overrides))return empty;
    const overrides=new Map<string,string>();
    for(const row of saved.overrides){
      if(!Array.isArray(row)||typeof row[0]!=='string')continue;
      const name=categoryName(row[1]);
      if(name&&(saved.custom===true||modelCategories.includes(name)))overrides.set(row[0],name);
    }
    const active=Object.values(byKind).includes(saved.active)?saved.active:categoryName(saved.active);
    const proofs=new Map<string,{hash:string;size:number}>();
    for(const pair of Array.isArray(saved.proofs)?saved.proofs:[]){
      if(Array.isArray(pair)&&overrides.has(pair[0])&&typeof pair[1]?.hash==='string'&&Number.isSafeInteger(pair[1].size))proofs.set(pair[0],pair[1]);
    }
    return {...(proofs.size?{proofs}:{}),active:saved.custom===true||modelCategories.includes(active)||Object.values(byKind).includes(active)?active:'',overrides};
  }catch{return empty;}
}
export function saveCategories(key:string,state:ReturnType<typeof readCategories>){
  try{
    if(!state.active&&!state.overrides.size)localStorage.removeItem(key);
    else localStorage.setItem(key,JSON.stringify({custom:true,active:state.active,overrides:[...state.overrides],proofs:state.proofs&&[...state.proofs]}));
    return true;
  }catch{return false;}
}
