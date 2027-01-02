import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {gameDetails} from './game-details';
import {assetFile} from './media';
import {ReviewError,sha} from './sandbox-stage';
import type {Asset} from './scan';
import type {Action,Mode,Proposal} from './sandbox-data';

// Private, opt-in local preview. Only the tested artifact can supply a driver.
// No executable from a game, client request or imported report runs on the host.
export const image='sha256:cf29b8d65a600530cc465e3c4d69d2552cd9c6d67a872609f3af593f855795dc';
export const suiteDigest='697e8b8a5600e21eebfebba081309fac1725d8935eb26033e1e9c6fca9dc74a5';
type Profile={source:string;slot:number;actions:{name:string;ticks:number}[]};
type Package={
  schema:1;suite:string;
  gameplay:{version:string;model:{weights:Record<string,number>;bias:number};
    profile:{omit:string[];models:Record<string,Profile>;scene:string;proof:Record<string,string>;driver:string}};
  optimize:{version:string;rules:{signal:string;minimum:number;exercise:string}[]};
};
export function openSuite(bytes:Buffer):Package|undefined{
  if(createHash('sha256').update(bytes).digest('hex')!==suiteDigest)return;
  const data=JSON.parse(bytes.toString());
  if(data.schema===1)return data;
}
async function installed(){
  try{return openSuite(await readFile(join(homedir(),'Library/Application Support/Copper Labs/suites',suiteDigest+'.json')));}
  catch{return undefined;}
}
export function suggest(name:string,model?:Package['gameplay']['model'],binding?:number):Action{
  if(binding===1||binding===2)return {name,ticks:binding===1?1:12,via:'binding'};
  const tokens=new Set(name.toLowerCase().match(/[a-z]+/g)??[]);
  if(name.includes('_'))tokens.add('compound');
  const known=model&&Array.from(tokens).some(k=>k!=='compound'&&Object.hasOwn(model.weights,k));
  if(!model||!known)return {name,ticks:1,via:'manual'};
  let score=model.bias;
  for(const token of tokens)if(Object.hasOwn(model.weights,token))score+=model.weights[token];
  return {name,ticks:score>0?12:1,via:'model'};
}
export async function matches(root:string,proof:Record<string,string>){
  for(const [file,hash] of Object.entries(proof)){
    try{if(await sha(join(root,file))!==hash)return false;}catch{return false;}
  }
  return true;
}
export async function propose(root:string,asset:Asset,mode:Mode,index:number,revision:string,bindings?:Record<string,number>){
  const placed=asset.sceneUses?.[index];
  if(!placed&&index!==0)throw new ReviewError('Choose a current placement.');
  const {fd}=await assetFile(root,asset.path);
  let source:string;
  try{
    const digest=createHash('sha256');
    for await(const part of fd.createReadStream({autoClose:false}))digest.update(part);
    source=digest.digest('hex');
  }finally{await fd.close();}
  const game=gameDetails(await readFile(join(root,'project.godot'),'utf8'),'');
  const suite=await installed();
  const play=suite?.gameplay;
  const profile=play?.profile;
  const selected=profile?.models[asset.path];
  const scenario=mode==='gameplay'&&selected?.source===source&&!!profile&&await matches(root,profile.proof);
  const main=/^(?:res:\/\/[^:\\]+\.tscn|uid:\/\/[a-z0-9]+)$/.test(game.main)&&!game.main.split('/').includes('..')?game.main:'';
  const scene=scenario?'res://'+profile!.scene:placed?'res://'+placed.scene:mode==='gameplay'&&main?main:'res://'+asset.path;
  const node=scenario?undefined:placed?.node??(scene==='res://'+asset.path?'.':undefined);
  const advice=priorities(asset,suite);
  const actions:Action[]=mode==='scene'?[]:scenario?selected!.actions.map(a=>({...a,via:'game'})):
    Array.from(new Set(game.actions)).map(a=>suggest(a,play?.model,bindings?.[a]));
  const location=scenario?'Practice · game camera':placed?placed.scene+' · '+placed.node:
    node?'Standalone Godot stage · no placed scene found':'Game entry · target may need to spawn';
  const runnerHash=await sha(join(process.cwd(),'tools/model-sandbox/inspect.gd')).catch(()=>{
    throw new ReviewError('The Desktop preview runner is unavailable. Check the Desktop installation. You can still inspect linked files under Used in.');
  });
  const proposal:Proposal={mode,source,revision,image,runnerHash,packageHash:suite?suiteDigest:undefined,suite:suite?.suite,gameplay:play?.version,optimize:suite?.optimize.version,
    actions,scenario,location,advice,engine:'Godot 4.7.2 · offline Docker'};
  const driver=scenario?profile!.driver:undefined;
  const plan={mode,source,model:'res://'+asset.path,scene,node,adapter:scenario?selected!.slot:undefined,actions};
  return {proposal,plan,driver,omit:scenario?profile!.omit:[],proof:scenario?profile!.proof:undefined};
}

function priorities(asset:Asset,suite?:Package){
  const counts:Record<string,number>={triangles:asset.facts?.triangles??0,placements:asset.sceneUses?.length??0,
    motion:(asset.gameLinks?.animation.length??0)+(asset.facts?.clips.length??0),voices:asset.gameLinks?.sounds.length??0};
  return suite?.optimize.rules.filter(r=>counts[r.signal]>=r.minimum).slice(0,2).map(r=>r.exercise)??[];
}
export async function specialistNotes(asset:Asset){
  const suite=await installed();
  if(!suite)return;
  return {suite:suite.suite,optimizationChecks:priorities(asset,suite),
    availableModes:['Model','Scene','Gameplay'],placedInstances:asset.sceneUses?.length??0};
}
