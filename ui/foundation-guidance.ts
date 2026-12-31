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
  if(!turnBased(r))options.push(speedLabel(r).toLowerCase()+' (3–9)');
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

const goals:Partial<Record<Scenario,[string,string]>>={
  vault:['Break every spire across two rooms.','Do the rooms give you enough time to dodge the imps?'],
  tide:['Clear the last wave to free the harbor.','How much of a fight do you want before Admiral Ink?'],
  prism:['Each mirror can redirect the beam. Move count depends on the layout.','Which mirrors can you leave untouched on the way to the gem?'],
  burrow:['Each acorn needs a pot.','Can you leave a clear lane for the last push?'],
  batter:['Two attackers arrive per wave.','Do you get enough time to charge the jar between threats?'],
  corsair:['The first captain to reach the score wins.','Does this give you time to take a detour for a bonus island?'],
  kindle:['Bring the bundles back to the fire.','Which logs would you bring home first to stay warm?'],
  cinder:['Each mile has three crossings.','How far can you drive before you need the next can?'],
  trench:['Deliver the pearls to the diving bell.','How many trips feel right with this much oxygen?']
};
export function speedLabel(r:Recipe){
  if(r.scenario==='cinder')return 'Road speed';
  if(r.mode==='depth')return 'Hero speed';
  if(r.scenario==='kindle')return 'Fox speed';
  if(r.scenario==='trench')return 'Submarine speed';
  return 'Movement speed';
}
function paceEffect(r:Recipe){
  if(r.scenario==='cinder')return 'Road and fuel use change pace together.';
  if(r.mode==='depth')return 'Enemy speed stays the same.';
  return '';
}
function changes(r:Recipe,next:Recipe,requested=new Set<string>()){
  const changed:string[]=[],same:string[]=[],effects:string[]=[];
  function describe(key:string,old:string,value:string,label='',effect=''){
    if(old!==value){
      changed.push(label+(key==='count'?String(r.count):old)+' → '+value);
      if(effect)effects.push(effect);
    }else if(requested.has(key))same.push(label+value);
  }
  describe('pixel',r.pixel?'8-bit':'Modern',next.pixel?'8-bit':'Modern');
  describe('theme',palettes[r.theme][0],palettes[next.theme][0]);
  describe('speed',String(r.speed),String(next.speed),speedLabel(r)+' ',paceEffect(r));
  const countUnit=' '+units(r);
  describe('count',r.count+countUnit,next.count+countUnit,r.scenario==='corsair'?'Winning score ':'',r.scenario?goals[r.scenario]?.[0]:'');
  describe('seconds',r.seconds+' seconds',next.seconds+' seconds');
  describe('seed',String(r.seed),String(next.seed),'Layout ');
  const before=catalog(r);
  catalog(next).forEach((item,i)=>{
    const previous=r.swaps?.[item.role],active=next.swaps?.[item.role];
    describe(item.model,previous?'Library piece':before[i].model,active?'Library piece':item.model);
  });
  const styleOnly=changed.length===1&&!!r.pixel!==!!next.pixel;
  return {summary:changed.join(' · '),same:same.join(' · '),effects:effects.join(' '),styleOnly};
}

// Only rendered inside the optional tips. No guesses about difficulty or intent.
export function choiceTip(before:Recipe,r:Recipe){
  if(before.mode!==r.mode||before.scenario!==r.scenario)return '';
  const {summary}=changes(before,r);
  if(!summary)return '';
  const goal=r.scenario&&goals[r.scenario];
  let question=guidance(r).question;
  if(before.count!==r.count&&r.scenario==='corsair'&&r.count>before.count)
    question='Did the longer race give you time to catch the pirates, or did you prefer the shorter race?';
  else if(before.count!==r.count&&goal)question=goal[1];
  else if(before.speed!==r.speed)question=r.scenario==='cinder'?'Can you spot fuel in time to change lanes?':
    r.mode==='depth'?'Can you dodge an attack and still line up your next hit?':'Can you follow your movement at this pace?';
  else if(before.seconds!==r.seconds)question='How much time is left after your last target?';
  else if(before.seed!==r.seed)question='Which route would you try first in this layout?';
  else if(r.scenario==='batter')question='Which look makes the countdown easiest to read?';
  return summary+'. '+question;
}

// A fallback is only a draft, but it should still respect the player's
// direction and number. Don't invent another value for a conflict or limit.
function retryValue(words:string,current:number,limit:number){
  const down=/\b(slow|slower|lower|decrease|less|fewer|shorter|down)\b/.test(words);
  const up=/\b(fast|faster|quicker|higher|increase|more|longer|up)\b/.test(words);
  const numbers=words.match(/\d+(?:\.\d+)?/g)??[];
  if(numbers.length>1||down&&up)return;
  const value=numbers.length?Number(numbers[0]):current+(down?-1:up?1:0);
  if(!Number.isInteger(value)||value<3||value>limit||value===current)return;
  if(down&&value>current||up&&value<current)return;
  return value;
}

export function localPreview(r:Recipe,request:string){
  const {next,requested,unsupported,confirmSpeed}=parseLocalEdit(r,request);
  const {summary,same,effects,styleOnly}=changes(r,next,requested);
  const kept=same?'Already selected · '+same+'.':'';
  const result=['Copper preview · '+summary+'.',effects,styleOnly?'Progress kept.':'Preview restarted. Undo restores the design only.',kept].filter(Boolean).join(' ');
  if(!unsupported.length&&!confirmSpeed&&summary)return {next,text:result,changed:true};
  const lines=['No change.'];
  if(unsupported.length){
    const rest=unsupported.join(', ');
    lines.push('I can’t apply “'+rest+'” here.');
    if(/\b(enem(?:y|ies)|imps?|monsters?|foes?|raiders?|opponents?)\b/.test(rest)&&r.mode==='depth')
      lines.push(next.speed===r.speed?'Enemy speed is fixed. Hero speed stays at '+r.speed+'.':'Speed controls your hero only.');
    else if(/\b(hero|character|swap|replace|fit|artwork)\b/.test(rest)&&illustrated(r.mode))
      lines.push('Choose Swap artwork to use a picture from your library.');
    else if(turnBased(r)&&/speed|slow|fast/.test(rest))lines.push('This game is turn-based.');
  }
  if(kept)lines.push(kept);
  if(summary){
    if(confirmSpeed)lines.push('Did you mean your hero? Enemy speed is fixed.');
    lines.push((unsupported.length?'Apply only ':'Apply ')+summary+'?',confirmSpeed?effects.replace('Enemy speed stays the same.','').trim():effects,styleOnly?'Progress will be kept.':'Play will restart. Undo restores the design only.');
    return {next:r,text:lines.filter(Boolean).join(' '),changed:false,proposal:{next,text:result,confirmSpeed}};
  }
  if(!same)lines.push('Try '+guidance(r).options+'.');
  // Offer a draft the player can inspect first. Never submit a retry for them.
  let example='';
  if(unsupported.length){
    const rest=unsupported.join(' ');
    example=guidance(r).example;
    if(r.scenario==='corsair'&&/\b(score|points?|win|first|race)\b/.test(rest)){
      const score=retryValue(rest,r.count,8);
      if(score)example='First to '+score+' points';
    }else if(!turnBased(r)&&/\b(speed|faster|slower|slow|quick|quicker|fast)\b/.test(rest)){
      const speed=retryValue(rest,r.speed,9);
      if(speed)example=speedLabel(r)+' '+speed;
    }
  }
  return {next:r,text:lines.join(' '),changed:false,example};
}
