import {atlas,catalog,illustrated,palettes,parseLocalEdit,turnBased,type Recipe,type Scenario,type Theme} from './foundation';

// Tie the question to a decision the player can judge in the opening scene.
// Keep names of replaceable pieces out of this table. They come from the active kit.
const questions:Record<Scenario,string>={
  vault:'Which look feels like your dungeon? Can you follow your hero when the imps close in?',
  tide:'Which look helps you see a red attack coming on the dock?',
  prism:'Which look makes it easier to trace the light from a mirror to the pink gem?',
  burrow:'Which look helps you see a clear path from an acorn to a pot?',
  batter:'Which look helps you spot the fastest threat to your cake?',
  corsair:'Which look makes the next connected island easiest to spot?',
  kindle:'Which look feels colder? Can you still find your way back to the fire?',
  cinder:'Which look helps you tell a fuel can from a barricade at speed?',
  trench:'Which look feels like the deep sea? Can you see a jellyfish near a pearl?',
  trail:'Which player stands out by lantern light at a cave entrance?',
  rally:'Which silhouette is easiest to follow around a canyon turn?',
  lotus:'Which character can you follow through a leap back to the lotus?',
  umbra:'Which target stands out against the station when you aim?',
  airmail:'Which goal shape helps you line up your next flight through the course?',
  harbor:'Which landmark would guide you back across the bay?',
  post:'Which landmark would you recognize on the way back for more letters?',
  spirit:'Which player can you tell apart from a stray in the dark?',
  swarm:'Which moving target is easier to track among the flowers?',
  reactor:'Which target catches your eye as you turn to aim?',
  clock:'Which platform makes your next landing easiest to judge as you bounce?',
  star:'Which collectible can you spot at the top of a jump?',
  outpost:'Which landmark makes a finished building site easier to recognize?'
};
const focusSlot:Partial<Record<Scenario,number>>={
  umbra:2,airmail:2,harbor:1,post:1,swarm:2,reactor:2,clock:1,star:2,outpost:1
};
const classic:Partial<Record<Recipe['mode'],string>>={
  adventure:'Which is easier to spot while you play?',platform:'Which is easier to follow in midair?',
  rpg:'Which stands out from the scenery when viewed from above?',
  shooter:'Which is easier to aim at from a distance?',sim:'Which makes a finished site easier to find?'
};
const contrast:Record<Theme,Theme>={dusk:'snow',snow:'dusk',desert:'forest',forest:'desert'};

export function objectiveLabel(r:Recipe){
  if(r.scenario==='trail')return 'Sites including three repairs';
  if(r.mode==='depth')return r.scenario==='vault'?'Spires':'Waves';
  const key=atlas(r);
  return key?{prism:'Mirrors',burrow:'Acorns',batter:'Waves',corsair:'Winning score',cinder:'Miles',kindle:'Log bundles',trench:'Pearls'}[key]:'Objectives';
}
function units(r:Recipe){
  if(r.scenario==='trail')return 'sites';
  if(r.scenario==='corsair')return 'points';
  return objectiveLabel(r).toLowerCase();
}

export function guidance(r:Recipe,privatePilot=false){
  const fixed=illustrated(r.mode);
  const slot=privatePilot?1:r.scenario?focusSlot[r.scenario]??0:r.mode==='shooter'?2:r.mode==='sim'?1:0;
  const base=catalog({...r,fits:0}),alternate=catalog({...r,fits:7});
  const other=(r.fits&(1<<slot)?base:alternate)[slot].model;
  const question=privatePilot?'Which landmark helps you find your way with your own character?':
    r.scenario?questions[r.scenario]:classic[r.mode]??'Which look do you prefer?';
  const pair=base[slot].model+' and '+alternate[slot].model;
  const palette=palettes[contrast[r.theme]][0];
  const options=['style','palette','shuffle'];
  if(!turnBased(r))options.push('speed');
  options.push('3–8 '+units(r));
  if(r.mode==='shooter'||r.scenario==='rally')options.push('15–120 seconds');
  return {
    question:fixed?question:'Try '+pair+'. '+question,
    extra:fixed?'Try '+palette+' for a different mood. What catches your eye first? Changing color restarts play.':
      slot===1?'Try '+palette+'. Does '+catalog(r)[1].model+' still stand out against the scenery?':
      'Compare '+base[1].model+' and '+alternate[1].model+'. Which helps you find your way without hiding the goal?',
    example:fixed?'Try '+(r.pixel?'Modern':'8-bit')+' style':'Use '+other,
    options:options.join(', '),other,slot
  };
}

export function localPreview(r:Recipe,request:string){
  const {next,requested,unavailable}=parseLocalEdit(r,request);
  const changed:string[]=[],same:string[]=[];
  function describe(key:keyof Recipe,label:string){
    if(key==='pixel'?!!r.pixel!==!!next.pixel:r[key]!==next[key])changed.push(label);
    else if(requested.has(key))same.push(label);
  }
  describe('pixel',next.pixel?'8-bit':'Modern');
  describe('theme',palettes[next.theme][0]);
  describe('speed',next.speed+' speed');
  describe('count',next.count+' '+units(r));
  describe('seconds',next.seconds+' seconds');
  describe('seed','layout '+next.seed);
  const before=catalog(r);
  catalog(next).forEach((item,i)=>{
    if(item.model!==before[i].model)changed.push(item.model);
    else if(requested.has(item.model))same.push(item.model);
  });
  const lines:string[]=[];
  if(changed.length){
    const styleOnly=changed.length===1&&!!r.pixel!==!!next.pixel;
    lines.push('Copper preview · '+changed.join(' · ')+'.',styleOnly?'Progress kept.':'Preview restarted.');
  }
  if(same.length)lines.push('Already selected · '+same.join(' · ')+'.');
  if(unavailable)lines.push(illustrated(r.mode)?'The artwork stays together here. You can change the style or palette.':
    'Choose a piece shown in this game. Try “use '+guidance(next).other+'”.');
  if(!lines.length)lines.push('Try '+guidance(r).options+'.');
  if(!changed.length)lines.unshift('No change.');
  return {next,text:lines.join(' '),changed:!!changed.length};
}
