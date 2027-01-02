import {clipEvents} from '../api/clip-events';
import type {MotionEvent} from '../api/motion-data';
import type {VoiceRoute,EventTrace,VoiceGroup} from '../api/hybrid-review';
import type {Asset} from './findings';
import type {Sound} from './audio-tools';
import type {StudioItem} from './studio-library';
import {soundLinks} from './model-sounds.data';

export function modelSummary(release:string,evidence:(string|undefined)[],project:string){
  return [release,...evidence,project].filter(Boolean).join(' ').slice(0,950);
}
// A matched candidate has a local Blob URL and no server-side task identity.
export function projectTaskTargets(library:Asset[],selection:string){
  const models=library.filter(model=>!model.id.startsWith('trial:'));
  return {models,last:models.find(model=>model.id===selection)};
}
export function composerFor(portable:boolean,candidate:boolean,project:boolean){
  return portable||candidate&&!project?'browser':project?'thread':'guide';
}

export type CuePoint={frame?:number;fps?:number;joint?:number;jointName?:string;index:number;clip:string;time:number;name:string;version:string};
export type Scheduled=MotionEvent & {sound?:Sound;local?:StudioItem;ambiguous?:boolean;observations?:number;voiceGroup?:VoiceGroup;layers?:{sound:Sound;rate:number;offset?:number}[]};
export const sourceVersion=(a:Asset)=>String(a.version??(a.bytes+'-'+a.mtime));
export function pointOf(item:StudioItem):CuePoint|undefined{
  const p=item.meta?.['point'] as CuePoint|undefined;
  if(p&&typeof p.clip==='string'&&typeof p.name==='string'&&p.name.length>0&&p.name.length<=160&&
     typeof p.version==='string'&&Number.isInteger(p.index)&&p.index>=0&&Number.isFinite(p.time)&&p.time>=0)return p;
  return;
}
export function matchesPoint(p:CuePoint,a:Asset,clips:string[],durations:number[]){
  return p.version===sourceVersion(a)&&p.clip===clips[p.index]&&p.time<=durations[p.index];
}
export function cueBank(asset:Asset,sounds:Sound[]){
  const groups=new Map<string,Map<string,Sound>>();
  const byPath=new Map<string,Sound>();
  function add(name:string,s:Sound){
    const set=groups.get(name)??new Map<string,Sound>();
    set.set(s.key,s);groups.set(name,set);
  }
  for(const s of sounds)if(s.cue){
    byPath.set(s.cue.path,s);
    for(const key of s.cue.cueKeys??[])add(key,s);
  }
  for(const row of asset.gameLinks?.sounds??[]){
    const s=byPath.get(row.path);
    if(row.cue&&s)add(row.cue,s);
  }
  return (name:string)=>{
    const group=groups.get(name);
    return {sound:group?.size===1?group.values().next().value:undefined,ambiguous:(group?.size??0)>1};
  };
}
// A trace describes one occurrence, including simultaneous layers. Never
// substitute a similarly named recording or play only part of a traced mix.
export function tracedEvent(e:MotionEvent,clip:number,traces:EventTrace[]|undefined,sounds:Sound[]):Scheduled|undefined{
  if(!traces||e.stop||!e.cue)return;
  const hits=traces.filter(t=>t.clip===clip&&t.cue===e.cue&&Math.abs(t.time-e.time)<.000011);
  if(!hits.length)return;
  if(hits.length>1)return {...e,ambiguous:true};
  const {observations,voices,stop,voiceGroup}=hits[0];
  if(stop)return {...e,observations,voiceGroup,stop:true};
  const layers=[];
  for(const voice of voices){
    const matches=sounds.filter(s=>s.cue?.path===voice.path);
    if(matches.length!==1)return {...e,observations,ambiguous:matches.length>1};
    layers.push({sound:matches[0],rate:voice.rate,offset:voice.offset});
  }
  return {...e,observations,voiceGroup,...layers[0],layers:layers.slice(1)};
}
export function schedule(asset:Asset,sounds:Sound[],items:StudioItem[],clips:string[],durations:number[],events:MotionEvent[][],routes?:VoiceRoute[],traces?:EventTrace[]){
  const bank=cueBank(asset,sounds);
  const byCue=new Map(routes?.map(r=>[r.cue,r]));
  const rows:Scheduled[][]=clips.map((_,i)=>(events[i]??[]).map(e=>{
    if(!e.cue||e.stop)return {...e};
    const trace=tracedEvent(e,i,traces,sounds);
    if(trace)return trace;
    const r=byCue.get(e.cue);
    // A report with an explicit routing table can also contain silent gameplay
    // events. Never resolve them from an unrelated cue with the same name.
    if(routes&&!r)return {...e};
    return r?{...e,sound:sounds.find(s=>s.cue?.path===r.path),rate:r.rate,offset:r.offset??e.offset}:{...e,...bank(e.cue)};
  }));
  const issues:StudioItem[]=[];
  for(const {link,sound,changed} of soundLinks(items,asset.id,sounds)){
    const p=pointOf(link);
    if(!p)continue;
    if(!sound||changed||!matchesPoint(p,asset,clips,durations)){issues.push(link);continue;}
    const list=rows[p.index];
    const old=list.find(e=>!e.stop&&e.name===p.name&&Math.abs(e.time-p.time)<1e-6);
    // Never choose a recording arbitrarily when an imported mapping conflicts.
    if(old?.local){old.sound=undefined;old.ambiguous=true;issues.push(link);continue;}
    if(old)Object.assign(old,{sound,ambiguous:false,local:link,layers:undefined,observations:undefined,offset:undefined,rate:undefined});
    else list.push({time:p.time,name:p.name,cue:p.name,sound,local:link});
  }
  for(const list of rows)list.sort((a,b)=>a.time-b.time);
  return {rows,issues};
}
export function atCrossing<T extends {time:number}>(events:T[],previous:number,next:number){
  return previous>next?[...events.filter(e=>e.time>previous),...events.filter(e=>e.time<=next)]:
    events.filter(e=>e.time>previous&&e.time<=next);
}

// Add timing markers to a new GLB. Original events, unknown extras and binary data survive.
export function writeMarkers(doc:{animations?:{extras?:Record<string,unknown>}[]},tracks:Scheduled[][],durations:number[]=[]){
  if(!Array.isArray(doc.animations)||doc.animations.length!==tracks.length)throw Error('Clip layout changed. Reopen the model.');
  let added=0;
  tracks.forEach((list,i)=>{
    const pending=list.filter(e=>e.local&&e.sound);
    if(!pending.length)return;
    const clip=doc.animations![i];
    if(clip.extras!==undefined&&(!clip.extras||typeof clip.extras!=='object'||Array.isArray(clip.extras)))throw Error('This clip uses a different metadata format.');
    const extras=clip.extras??={};
    const events=extras['events']??=[];
    if(!Array.isArray(events))throw Error('Existing markers need manual review.');
    const playable=clipEvents(extras,durations[i]??Number.MAX_SAFE_INTEGER).filter(p=>!p.stop);
    for(const e of pending){
      if(playable.some(p=>p.name===e.name&&Math.abs(p.time-e.time)<1e-6))continue;
      const marker={name:e.name,time:e.time,cue:e.cue};
      events.push(marker);
      playable.push(marker);
      added++;
    }
    if(events.length>1024)throw Error('Too many events on this clip.');
  });
  return added;
}
