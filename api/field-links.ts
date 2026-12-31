import type {GameLinks,GameSource} from './game-links';

// Broadcast Zed builds its first-person models by slot. Read the tables from
// the selected project, including the alternate path for the blaster.
export type FieldPreview={
  sourcePath:string;slot:number;length:number;center:number[];points:{name:string;position:number[]}[];
  kick:number;fire:number;reload:number;beats:number[];
};
type Tables={
  models?:string[];fits?:number[][];palms?:number[][];mechanisms?:Map<number,string>;
  gear?:{kick:number;load:number}[];shots?:string[];shells?:number[];
  infected?:string[];hound?:number;knife?:boolean;dry?:boolean;
  durations?:number[];times?:(number[]|string)[];beats?:number[];lift?:number;
};
const numbers=(s:string)=>s.replace(/Vector3\.ZERO/g,'0,0,0').replace(/Vector3/g,'').match(/-?(?:\d+\.?\d*|\.\d+)/g)?.map(Number)??[];
const words=(s:string)=>Array.from(s.matchAll(/["']([\w-]{1,80})["']/g),m=>m[1]);
export function fieldSource(path:string,code:string):Tables|undefined{
  if(!/^game\/\w+\.gd$/.test(path))return;
  const block=(key:string)=>code.match(new RegExp('^const '+key+'\\s*:?=\\s*\\[([\\s\\S]*?)\\n\\]','m'))?.[1]??'';
  switch(path){
    case 'game/infected.gd':
      return {infected:Array.from(block('MODELS').matchAll(/preload\("res:\/\/([^"]+\.glb)"\)/g),m=>m[1])};
    case 'game/infected_audio.gd':
      return {hound:Number(code.match(/^const HOUND\s*:?=\s*(\d+)/m)?.[1])};
    case 'game/match.gd':return {dry:/emit\("empty"/.test(code)};
    case 'game/view_item.gd':{
      const pattern=code.match(/"res:\/\/([^"]*%s\.glb)"\s*%\s*SLUGS\[id\]/)?.[1];
      if(!pattern)return;
      const models=words(code.match(/^const SLUGS\s*:?=\s*\[([^\]]+)\]/m)?.[1]??'').map(s=>pattern.replace('%s',s));
      const alt=code.match(/if id\s*!=\s*(\d+) else "res:\/\/([^"]+\.glb)"/);
      if(alt&&+alt[1]<models.length)models[+alt[1]]=alt[2];
      const fits=Array.from(block('FIT').matchAll(/\[([^\]]+)\]/g),m=>numbers(m[1]));
      const palms=Array.from(block('TRIGGER_PALM').matchAll(/Vector3\(([^)]+)\)/g),m=>numbers(m[1]));
      const mechanisms=new Map<number,string>();
      for(const m of code.matchAll(/if id\s*==\s*(\d+):\s*mechanism\s*=\s*preload\("res:\/\/([^"]+\.gd)"\)/g))mechanisms.set(+m[1],m[2]);
      return {models,fits,palms,mechanisms};
    }
    case 'game/rules.gd':{
      const gear=Array.from(block('GEAR').matchAll(/\{([^}]+)\}/g),m=>({
        kick:Number(m[1].match(/"kick"\s*:\s*([\d.]+)/)?.[1]),
        load:Number(m[1].match(/"load"\s*:\s*([\d.]+)/)?.[1])
      }));
      return {gear};
    }
    case 'game/audio.gd':
      return {shots:words(block('SHOTS')),knife:code.includes('"knife_swipe","knife_hit"'),shells:numbers(code.match(/^const SHELL_LOADERS\s*:?=\s*\[([^\]]+)\]/m)?.[1]??'')};
    case 'game/view_motion.gd':{
      const times=Array.from(block('REFILL_TIMES').matchAll(/Vector3\(([^)]+)\)|preload\("res:\/\/([^"]+)"\)\.BEATS/g),
        m=>m[2]||numbers(m[1]));
      return {times,durations:numbers(code.match(/_duration\s*=\s*\[([^\]]+)\]/)?.[1]??''),
        lift:Number(code.match(/^const REFILL_LIFT\s*:?=\s*([\d.]+)/m)?.[1])};
    }
    default:if(path.endsWith('_reload.gd'))return {beats:numbers(code.match(/^const BEATS\s*:?=\s*Vector3\(([^)]+)\)/m)?.[1]??'')};
  }
}

export function linkFieldItems<T>(sources:Map<string,GameSource>,bank:Map<string,{path:string;source:string}[]>,
    paths:Map<string,T>,sounds:Set<string>,links:(model:T)=>GameLinks){
  const item='game/view_item.gd',motion='game/view_motion.gd',audio='game/audio.gd';
  const view=sources.get(item)?.field,clock=sources.get(motion)?.field,mixer=sources.get(audio)?.field;
  const gear=sources.get('game/rules.gd')?.field?.gear;
  const addCue=(model:T,id:string,name:string)=>{
    for(const file of bank.get(id)??[])if(sounds.has(file.path)&&/^public\/audio\/(?:combat_)?cues\.json$/.test(file.source))
      links(model).sounds.push({...file,cue:id,name});
  };
  const hound=sources.get('game/infected_audio.gd')?.field?.hound;
  if(Number.isInteger(hound))sources.get('game/infected.gd')?.field?.infected?.forEach((path,i)=>{
    const model=paths.get(path);
    if(!model)return;
    const voice=i===hound?'hound':'hostile';
    addCue(model,voice+'_breath','Breathing');
    addCue(model,voice+'_attack','Attack');
    addCue(model,'hostile_fall','Fall');
    if(sources.has('game/infected_clips.gd'))links(model).animation.push({name:'Gait and contact timing',source:'game/infected_clips.gd'});
    if(sources.has('game/board_grip.gd'))links(model).rig.push({name:'Barricade grip',source:'game/board_grip.gd'});
  });
  const knife=paths.get('assets/reviewed/relay_knife.glb');
  if(knife&&mixer?.knife&&sources.has('game/knife_view.gd')){
    for(const cue of ['knife_swipe','knife_hit']){
      const path='public/audio/mix-'+cue+'.wav';
      if(sounds.has(path))links(knife).sounds.push({name:cue==='knife_hit'?'Impact':'Swipe',path,cue,source:audio});
    }
  }
  // The pose profiles below describe this ten-slot layout. Refuse a changed
  // layout instead of guessing which weapon owns a grip or sound.
  if(view?.models?.length!==10||gear?.length!==view.models.length||!sources.has('game/view.gd'))return;
  view.models.forEach((path,i)=>{
    const model=paths.get(path);
    if(!model)return;
    const data=links(model),fit=view.fits?.[i],right=view.palms?.[i];
    const time=clock?.times?.[i],beats=typeof time==='string'?sources.get(time)?.field?.beats:time;
    const mechanism=view.mechanisms?.get(i);
    const rig=(name:string,source:string)=>{if(sources.has(source))data.rig.push({name,source});};
    rig('First-person mount','game/view.gd');
    rig('Hand placement','game/weapon_grip.gd');
    rig('Arms','game/gloved_arms.gd');
    if(mechanism)rig('Moving parts',mechanism);
    if(i===7)rig('Slide','game/pistol_slide.gd');
    if([1,2,3,4,5,9].includes(i))rig('Moving hardware','game/weapon_hardware.gd');
    if(clock){
      data.animation.push({name:'Fire · recoil',source:motion},{name:'Aim · draw · holster',source:motion});
      const source=typeof time==='string'?time:i===6?'game/view.gd':'game/field_motion.gd';
      if(sources.has(source))data.animation.push({name:i===9?'Reload · shell insert':'Reload',source});
      if(mechanism&&mechanism!==source&&sources.has(mechanism))data.animation.push({name:'Mechanism',source:mechanism});
      if([3,4,5,9].includes(i)&&sources.has('game/field_motion.gd'))data.animation.push({name:'Cycle',source:'game/field_motion.gd'});
    }
    const fire=clock?.durations?.[i],{kick,load}=gear[i];
    if(fit?.length===11&&fit[0]>.01&&fit[0]<10&&right?.length===3&&[...fit,...right].every(n=>Math.abs(n)<10)){
      const points=[{name:'Trigger palm',position:right},{name:'Interaction socket',position:fit.slice(6,9)},
        {name:'Muzzle',position:[0,fit[10],fit[2]-fit[0]/2]}];
      if(fit.slice(3,6).some(Boolean))points.push({name:'Support palm',position:fit.slice(3,6)});
      for(const point of points)rig(point.name,item);
      if(fire&&fire>0&&fire<10&&load>0&&load<60&&kick>0&&kick<1&&beats?.length===3&&
        beats.every((b,j)=>b>0&&b<=1&&(!j||b>beats[j-1])))
        data.field={sourcePath:path,slot:i,length:fit[0],center:[0,fit[1],fit[2]],points,kick,fire,reload:load,beats};
    }
    if(!mixer?.shots||mixer.shots.length!==view.models!.length)return;
    const cue=(id:string,name:string)=>addCue(model,id,name);
    cue(mixer.shots[i],'Fire');
    if(sources.get('game/match.gd')?.field?.dry)cue('empty','Empty');
    if(!clock)return;
    const insert=mixer.shells?.includes(i)?'shell_seat':'mag_seat';
    const events=i===6?['cell_release','cell_charge','cell_lock']:['cloth_away',insert,i===4?'bolt_longwave':'action_lock'];
    events.forEach((id,j)=>{
      const phase=j===2&&i===4?clock.lift:beats?.[j];
      const seconds=phase&&Number.isFinite(phase*load)?' · '+(phase*load).toFixed(2)+' s':'';
      cue(id,['Release','Insert','Lock'][j]+seconds);
    });
    cue('cloth_in',i===6?'Draw':'Draw · aim');
    cue('cloth_away','Holster');
    if(i===6)cue('focus_servo','Aim');
    if(i===5){cue('explosive_travel','Flight');cue('undertow_blast','Impact');}
  });
}
