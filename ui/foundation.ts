// Only data crosses the workspace boundary. Scene scripts and asset paths are
// produced from the local, versioned recipe, never from provider output.
export const classicModes={
  adventure:['Third-person adventure','Collect the crystals. Move with WASD, turn with ← → and jump with Space.'],
  rpg:['Top-down RPG','Walk with WASD. Press E beside a crystal to gather it.'],
  shooter:['Countdown shooter','Move with WASD. Turn with ← →. Line up the reticle and press Space to fire.'],
  platform:['2D platformer','Move with A and D. Jump with Space and collect every star.'],
  sim:['3D simulation','Move with WASD. Press E beside each pad to place a landmark.']
};
export const modes={
  ...classicModes,
  depth:['2.5D','Move across the floor with WASD or arrows. Space attacks and E uses your special.'],
  puzzle:['Puzzle','Solve the board one move at a time.'],
  strategy:['Strategy','Choose your next move.'],
  survival:['Survival','Watch your reserves and get back to safety.']
};
export const palettes={
  forest:['Pine valley','#8cc9cf','#479580','#155658','#ffc15e','#ff7154','#fff0cc'],
  dusk:['Violet dusk','#bba4e3','#635786','#343359','#6ff5d2','#eb799d','#ffe9cc'],
  desert:['Copper canyon','#78bbdd','#de985e','#924638','#70f4df','#264563','#fff1bd'],
  snow:['Frost peak','#91b4dd','#d0e6f1','#386790','#ffd250','#cb454c','#ffffff']
};
export type Mode=keyof typeof modes;
export type Theme=keyof typeof palettes;
export const roles=['pilot','landmark','objective'] as const;
export type Role=typeof roles[number];
// Each scenario keeps the base movement type but supplies its own kit and rules.
export const illustratedScenarios={
  prism:['puzzle','Sunspire','Mirror','Sunstone','Owl'],
  burrow:['puzzle','Badger','Flowerpot','Acorn','Toadstools'],
  batter:['strategy','Jam cannon','Cake castle','Cookie','Berry bat'],
  corsair:['strategy','Corsair','Skyport','Pirate','Compass'],
  kindle:['survival','Snowfox','Bonfire','Firewood','Evergreens'],
  cinder:['survival','Hauler','Floodlight','Fuel can','Barricade'],
  trench:['survival','Submarine','Diving bell','Pearl','Jellyfish'],
} as const;
export const scenarios={
  ...illustratedScenarios,
  vault:['depth','Sunwarden','Cinder imp','Ember spire'],
  tide:['depth','Captain Reef','Reef bruiser','Admiral Ink'],
  star:['platform','Runner','Stone','Star'],outpost:['sim','Scout','Pine','Pad'],
  trail:['adventure','Scout','Pine','Crystal'],
  rally:['adventure','Sunrunner','Temple','Scarab'],
  lotus:['rpg','Frog','Lotus','Tadpole'],
  umbra:['shooter','Prospector','Repeater','Sentry'],
  airmail:['adventure','Biplane','Windmill','Hoop'],
  harbor:['sim','Tugboat','Lighthouse','Buoy'],
  post:['rpg','Courier','Posthouse','Neighbor'],
  spirit:['rpg','Wisp','Shrine','Kitten'],
  swarm:['shooter','Ranger','Blossom','Beetle'],
  reactor:['shooter','Bot','Reactor','Core'],
  clock:['platform','Finch','Spring','Gear']
} as const;
export type Scenario=keyof typeof scenarios;
export const originalThemes:Record<Scenario,Theme>={
  vault:'dusk',tide:'desert',prism:'desert',burrow:'forest',batter:'dusk',corsair:'desert',kindle:'snow',cinder:'desert',trench:'dusk',
  star:'snow',outpost:'desert',trail:'dusk',rally:'desert',lotus:'dusk',umbra:'dusk',airmail:'snow',harbor:'snow',post:'desert',spirit:'dusk',swarm:'forest',reactor:'dusk',clock:'forest'
};
export type Recipe={swaps?:Partial<Record<Role,string>>;v:1|2|3;scenario?:Scenario;pixel?:boolean;mode:Mode;theme:Theme;speed:number;count:number;seconds:number;seed:number;fits:number};
export const initial:Recipe={v:2,mode:'adventure',theme:'forest',speed:5,count:5,seconds:45,seed:1,fits:0};
export const keys=<T extends object>(o:T)=>Object.keys(o) as (keyof T)[];
export const illustrated=(mode:Mode)=>mode==='depth'||mode==='puzzle'||mode==='strategy'||mode==='survival';
export function atlas(r:Recipe){
  return typeof r.scenario==='string'&&Object.hasOwn(illustratedScenarios,r.scenario)?r.scenario as keyof typeof illustratedScenarios:undefined;
}
export const valid=(r:Recipe)=>!!r&&(r.v===1||r.v===2||r.v===3)&&
  (r.v===3?r.scenario!==undefined:!['trail','star','outpost'].includes(r.scenario??''))&&Object.keys(r).length===8+Number(r.swaps!==undefined)+Number(r.pixel!==undefined)+Number(r.scenario!==undefined)&&
  (!illustrated(r.mode)||r.fits===0&&(r.mode==='depth'?r.v===3:!!atlas(r)))&&
  (r.swaps===undefined||!!r.swaps&&typeof r.swaps==='object'&&!Array.isArray(r.swaps)&&Object.keys(r.swaps).length>0&&
    Object.entries(r.swaps).every(([role,hash])=>['pilot','landmark','objective'].includes(role)&&!(role==='pilot'&&r.mode==='shooter')&&typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)))&&
  (r.pixel===undefined||typeof r.pixel==='boolean')&&
  (r.scenario===undefined||r.v!==1&&typeof r.scenario==='string'&&Object.hasOwn(scenarios,r.scenario)&&scenarios[r.scenario][0]===r.mode)&&typeof r.mode==='string'&&typeof r.theme==='string'&&Object.hasOwn(modes,r.mode)&&Object.hasOwn(palettes,r.theme)&&
  [[r.speed,3,9],[r.count,3,8],[r.seconds,15,120],[r.seed,1,99999],[r.fits,0,7]].every(([n,a,b])=>Number.isInteger(n)&&n>=a&&n<=b);
// Play the original opening with a v2 recipe. The second act is selected
// by the outer v3 recipe and never changes legacy art IDs or layout seeds.
export function opening(r:Recipe):Recipe{
  if(r.v!==3||r.scenario==='trail'||r.mode==='depth')return r;
  const {scenario,...rest}=r;
  return scenario==='star'||scenario==='outpost'?{...rest,v:2}:{...r,v:2};
}

export const extension={
  airmail:['Alpine windsock','Updraft rush','Release boost by a windsock for a shortcut.'],
  rally:['Canyon ramp','Suspension landing','Jump the ravine ramp for time or drive around.'],
  umbra:['Circuit breaker','Power hum','Shoot striped breakers to expose sentries.'],
  swarm:['Pollen pod','Wing buzz','Stop a diving beetle or arm a pollen pod.'],
  reactor:['Pressure vent','Pressure hiss','Find a vent to cool down or fire a purge shot.'],
  post:['Drawbridge','Bridge bell','Deliver letters on both banks of a lifting bridge.'],
  spirit:['Cat shelter','Purr','Calm a timid kitten at the shelter before returning.'],
  lotus:['Lily raft','River ripple','Press E on the bright ripple to board the lily raft.'],
  outpost:['Relay switch','Switch click','Use E to build and to reroute power at switches.'],
  harbor:['Supply ferry','Ferry horn','Choose ports with A/D, add with E, undo with S and depart with W.'],
  star:['Cracked shelf','Ice snap','Jump for one star in each pair. Spring from breaking ice to reach the high ones.'],
  clock:['Cam gate','Pawl click','Release Space to wind the cams. Hold it to bounce low under shutters.'],
  prism:['Twin prism','Refraction ping','Aim both rays through the splitter.'],
  burrow:['Leaf gate','Gate latch','Push a handled pot onto the leaf pads.'],
  corsair:['Sky dock','Sail flap','Catch the moving double-score dock.'],
  trench:['Bubble vent','Air refill','After banking two pearls, take a pearl through the vent for air.'],
  cinder:['Repair gantry','Pump clunk','Brake at cyan pumps in the dark scrap yard.']
} as const;
export type Expansion=keyof typeof extension;
export function expansion(r:Recipe){
  return r.v===3&&r.scenario&&Object.hasOwn(extension,r.scenario)?r.scenario as Expansion:undefined;
}

export function featured(r:Recipe){
  const s=r.scenario;
  return s==='lotus'||s==='umbra'||s==='rally'?s:undefined;
}
export function sceneryPart(recipe:Recipe){
  const game=atlas(recipe);
  if(game){
    const model=illustratedScenarios[game][4];
    return {id:'pd-v2-'+game+'-scenery',role:'scenery' as const,model,path:'assets/scenery.png',fit:'Illustrated sprite · centered',fitted:false,recipe};
  }
  const key=featured(recipe);
  if(!key)return;
  const model={rally:'Mesa',lotus:'Irises',umbra:'Satellite'}[key];
  return {id:'pd-v2-'+recipe.theme+'-'+model.toLowerCase(),role:'scenery' as const,model,path:'assets/scenery.glb',fit:'Landscape prop · separate model',fitted:false,recipe};
}
const detailNames={
  prism:'Radiant sunstone',burrow:'Ceramic pot cart',corsair:'Floating wharf',
  cinder:'Fuel dispenser',trench:'Tidal arch',batter:'Candy sights',kindle:'Thaw patch'
} as const;

export function kitAssets(recipe:Recipe){
  const extra=sceneryPart(recipe);
  const slots=[...catalog(recipe).map(slot=>({...slot,recipe})),...extra?[extra]:[]];
  if(recipe.v===3){
    const prop=(model:string,id:string,path:string,fit:string)=>slots.push({model,id,path,fit,recipe,fitted:false,role:'scenery'});
    if(recipe.mode==='depth'){
      const names=recipe.scenario==='vault'?{strike:'Sun bolt',attack:'Knife lunge',sigil:'Sun sigil'}:
        {strike:'Anchor punch',attack:'Shark punch',hook:'Hook sweep'};
      for(const [key,name] of Object.entries(names))
        prop(name,'pd-v3-'+recipe.scenario+'-'+key,'assets/'+key+'.png','Action sprite · feet centered');
      return slots;
    }
    if(recipe.scenario==='trail'){
      prop('Lantern relay','pd-v3-trail-relay','assets/relay.glb','3.5 m · ground pivot');
      prop('Ferry','pd-v3-trail-ferry','assets/ferry.glb','Waterline pivot');
    }else if(recipe.scenario==='batter')prop('Jam jar','pd-v3-batter-jam','assets/bonus.svg','256 × 256 · centered');
    else if(recipe.scenario==='kindle')prop('Lean-to','pd-v3-kindle-shelter','assets/bonus.svg','256 × 256 · centered');
    else{
      const key=expansion(recipe)!;
      const flat=!!atlas(recipe)||recipe.mode==='platform';
      prop(extension[key][0],'pd-v3-'+key+'-bonus',flat?'assets/bonus.svg':'assets/bonus.glb',
        flat?'256 × 256 · centered':'2 m · ground pivot');
    }
    const illustration=atlas(recipe);
    if(illustration)prop(detailNames[illustration],'pd-v3-'+illustration+'-detail','assets/detail.svg','256 × 256 · centered');
  }
  return slots;
}
export const fitted=(r:Recipe,i:number)=>!!(r.fits&(1<<i));
export function extent(r:Recipe){
  if(r.scenario==='trail')return {land:124,edge:52,width:1920,overhead:76,focusScale:1};
  return r.v!==1?
    {land:76,edge:26,width:1920,overhead:38,focusScale:2.25}:
    {land:38,edge:13,width:960,overhead:31,focusScale:1};
}
// Markers belong to the level. A downloaded Community prop stays clean.
// Face the first suggested stop. Use the same spawn and strict distance
// comparison as guidance so seeded forks and equidistant stops agree.
export function openingHeading(r:Recipe){
  const game=expansion(r);
  if(game!=='post'&&game!=='lotus'&&game!=='outpost')return;
  const z=game==='outpost'?0:6;
  let best=Infinity,angle=0;
  for(const [x,y] of layout(r).pads){
    const d=x*x+(y-z)**2;
    if(d<best){best=d;angle=Math.atan2(-x,z-y);}
  }
  return angle;
}
export function wayfinding(recipe:Recipe,customPilot=false){
  const r=opening(recipe),game=expansion(recipe);
  const over=r.mode==='sim'||r.mode==='rpg';
  const scale=over?extent(r).focusScale:1;
  const portrait=customPilot?1:game==='outpost'?1.24:game==='post'?1.13:1;
  return {pilot:scale*portrait,goal:featured(r)&&!over&&!fitted(r,2)?1:r.scenario&&r.mode==='shooter'?1.85:r.scenario==='airmail'&&!fitted(r,2)?9:over?extent(r).focusScale:r.v===2&&r.mode==='adventure'?1.38:1,
    marker:r.scenario!=='airmail'&&r.v===2&&r.mode!=='platform'&&r.mode!=='shooter',beacon:over?1.67:1.58};
}
// Estimate a route visiting every center in layout order with two seconds
// to aim/turn per goal. Players can still choose a tighter custom challenge.
export function suggestedSeconds(r:Recipe){
  if(r.v!==3||(r.mode!=='shooter'&&r.scenario!=='rally'))return 0;
  let x=0,z=0,distance=0;
  for(const [a,b] of layout(r).pads){
    distance+=Math.hypot(x-a,z-b);
    x=a;z=b;
  }
  const target=Math.min(120,Math.ceil(distance/r.speed+2*r.count));
  return target>r.seconds?target:0;
}

export function instructions(r:Recipe):string{
  const next=expansion(r);
  if(next){
    const suggested=suggestedSeconds(r);
    return instructions(opening(r))+' Win, then press E. '+extension[next][2]+
      (suggested?' The opening timer may be too short. Try '+suggested+' seconds.':'');
  }
  if(r.v===3){
    if(r.mode==='depth')return 'WASD or arrows to move. '+(r.scenario==='vault'?
      'Hold Space to fire at the nearest threat. E bursts nearby enemies. Dodge red circles. Break spires, collect sigils and reach the sun door in both chambers.':
      'Line up on the dock and hold Space for a three-hit combo. E leaps over red attacks and slams down. Follow the arrows right and beat Admiral Ink.');
    if(r.scenario==='trail')return 'Open world · Explore two caves by lantern light. WASD to move, ← → to turn, Space to jump, E to interact. Repair two sites and return to the dock. R resets this local run.';
    if(r.scenario==='batter')return 'Choose lanes with ↑ ↓. Space fires and E spends a volley. Win, then press E for the siege. U lays a jam trap.';
    if(r.scenario==='kindle')return 'Bring wood to the fire with WASD or arrows. Win, then press E for a night storm. E spends one log at a marked shelter site.';
  }
  switch(r.scenario){
    case 'prism':return 'Guide the light to the pink gem. Click a mirror or select with arrows and turn with Space. U to undo.';
    case 'burrow':return 'Push every acorn into a pot. Move with arrows or WASD. U to undo.';
    case 'batter':return 'Defend the cake. Choose a lane with ↑ ↓ and Space to fire. Bats move twice as fast. E fires a charged volley.';
    case 'corsair':return 'Race the pirates for points. Claim a connected island by click or arrows and Space. Compasses score double.';
    case 'kindle':return 'Bring firewood back to the fire. Use arrows or WASD to walk. Warm up at camp before heading back out.';
    case 'cinder':return 'Steer with A/D or ← →. Dodge barricades and collect blue fuel cans. Hold ↓ to brake at the cost of fuel.';
    case 'trench':return 'Dive for pearls and return to the bell. Swim with arrows or WASD. Refill oxygen at the bell and avoid jellyfish.';
    case 'airmail':return 'Fly the lit route. WASD to steer, ← → to turn, hold Space to boost.';
    case 'harbor':return 'Sail with WASD. Press E at the next lit buoy to build a beacon.';
    case 'post':return 'WASD to move. E to deliver. Return to the post office for more letters.';
    case 'rally':return 'W/S drive · A/D slide · ← → steer · Space hop · +8s per scarab';
    case 'lotus':return 'WASD to move. Tap Space while moving to leap. E by a tadpole, then walk back to the lotus.';
    case 'umbra':return 'WASD to close to 8 m. Aim with ← →. Space to fire. Misses cost 3s.';
    case 'spirit':return 'WASD to move. E to call a stray. Lead it home to the shrine.';
    case 'swarm':return 'Track moving targets with ← →. WASD to approach. Space fires within 14 m.';
    case 'reactor':return 'Close to 8 m with WASD. Turn with ← → and fire with Space.';
    case 'clock':return 'Auto-bounce across the gears. Steer with A and D. Space for a low jump.';
  }
  const original=modes[r.mode][1];
  if(r.v===1||!fitted(r,2))return original;
  return original.replace('crystal','relic').replace('star','gem').replace('pad','dock');
}
// The full recipe directions above also serve saved projects and exports.
// Live previews only describe the board and controls that are available now.
export type PlayPhase='opening'|'advance'|'second'|'replay'|'finished';
export function firstAction(r:Recipe){
  switch(r.scenario){
    case 'prism':return 'Click a mirror to turn it immediately.';
    case 'corsair':return 'Click a glowing port to play a turn immediately.';
    case 'batter':return 'Click a lane to fire. Each shot spends a turn.';
    default:return '';
  }
}

export function keyboardStart(r:Recipe){
  switch(r.scenario){
    case 'cinder':return 'Select Play preview, then steer with ← →.';
    case 'burrow':case 'kindle':case 'trench':return 'Select Play preview, then use arrows or WASD.';
    default:return '';
  }
}

export function playHelp(r:Recipe,phase:PlayPhase,touch=false){
  const g=r.scenario;
  if(phase==='advance')return touch?'Tap Next stage to continue.':'Press E to start the next stage.';
  if(phase==='replay')return touch?'Tap Replay to try this stage again.':'Press E to replay this stage.';
  if(phase==='finished')return touch?'Tap Reset to try again.':'Press R to play again.';
  if(phase==='second'){
    switch(g){
      case 'kindle':return touch?'Use Build at a marked site to spend one log on a shelter.':'Bring wood to the fire. Press E at a marked site to build a shelter with one log.';
      case 'batter':return touch?'A full jar powers Volley or Jam. Jam holds one lane for two turns.':'Aim with ↑ ↓ and fire with Space. With a full jar, E fires a volley or U jams a lane for two turns.';
      case 'prism':return 'Split the beam to light both sunstones. Square mirrors are fixed.';
      case 'burrow':return 'Push the handled pot onto each leaf pad. Cross the open gate to latch it, then plant the acorns.';
      case 'corsair':return 'Claim a glowing port to take a turn. The moving dock scores double. Follow its dashed arrow.';
      case 'cinder':return touch?'Brake at cyan pumps for fuel. Gold repairs your hull.':'Steer with ← →. Hold ↓ at cyan pumps for fuel. Gold repairs your hull.';
      case 'trench':return 'Return two pearls to the bell to wake the vent. Swim through it carrying a pearl for extra air.';
    }
    const key=expansion(r);
    if(key){
      if(touch&&key==='harbor')return 'Choose with ← →, add with Interact, undo with ↓ and depart with ↑.';
      if(touch&&key==='clock')return 'Release Low jump to wind the cams. Hold it to bounce under shutters.';
      return touch?extension[key][2].replace(/\bE\b/g,'Interact'):extension[key][2];
    }
  }
  switch(g){
    case 'prism':return (touch?'Tap a mirror to turn it.':'Click to turn, or use arrows and Space. U undoes a turn.')+' Gold marks your selection. One turn can route the beam through several mirrors.';
    case 'burrow':return touch?'Push each acorn into a pot. Undo reverses one move.':'Push each acorn into a pot with arrows or WASD. U undoes one move.';
    case 'corsair':return touch?'Tap a glowing port to claim it. Pirates move next.':'Click a glowing port to claim it, or choose with arrows and press Space. Pirates move next. Compasses score double.';
    case 'batter':return (touch?'Tap a lane to fire. Three hits charge Volley.':'Click a lane or aim with ↑ ↓ and fire with Space. Three hits charge a volley with E.')+' Two attackers make a wave. A volley can clear several waves.';
    case 'kindle':if(touch)return 'Walk over logs and return to the fire to warm up.';break;
    case 'trench':if(touch)return 'Carry pearls back to the bell to refill oxygen.';break;
    case 'cinder':if(touch)return 'Steer around fires. Collect blue fuel cans.';break;
  }
  return touch?'':instructions(opening(r));
}

export function layout(r:Recipe){
  r=opening(r);
  if(r.scenario==='trail')return {pads:trailSites(r).map(s=>[s.x,s.z]),decor:[[21,-43,1.5],[-42,-23,1.8]]};
  let n=r.seed;
  const rnd=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  if(r.v===2){
    const decor:number[][]=[];
    if(r.mode!=='platform'){
      // Vary height, spacing and depth in groves beyond the playable border.
      for(let i=0;i<28;i++){
        const a=(i+.7*rnd())*Math.PI/14;
        const x=Math.cos(a),z=Math.sin(a),radius=(29+5*rnd())/Math.max(Math.abs(x),Math.abs(z));
        // Sparse towers read as landmarks. Keep one template for sim builds.
        if(z<0&&Math.abs(x)<.25)continue;
        const sparse=(fitted(r,1)||r.scenario==='rally')&&i%5!==0;
        const scale=+(.8+rnd()*1.3).toFixed(2);
        if(!sparse)decor.push([Math.round(x*radius),Math.round(z*radius),scale]);
      }
      // Give the opening trail a single skyline landmark beside the first goal.
      if(r.mode==='adventure'&&(fitted(r,1)||r.scenario==='rally'))decor.push([-13,-30,2.65]);
    }
    const pads=Array.from({length:r.count},(_,i)=>{
      if(r.mode==='platform'){
        // Even the highest landing must be reachable from the continuous floor.
        return [148+Math.round(i*1536/(r.count-1)),398-39*Math.floor(rnd()*3)];
      }
      // Keep the first challenge on the centerline, including in the shooter.
      if(!i&&(r.scenario==='reactor'||r.scenario==='umbra'))return [0,-9];
      if(!i&&r.scenario==='swarm')return [0,-8];
      if(!i)return [0,-14-Math.floor(rnd()*5)];
      const a=(i+.35*(rnd()-.5))*2*Math.PI/r.count,d=12+10*rnd();
      return [Math.round(Math.sin(a)*d),-Math.round(Math.cos(a)*d)];
    });
    switch(r.scenario){
      case 'post':return {pads,decor:[[0,-2.5,1.55]]};
      case 'rally':return {pads,decor:decor.map(([x,z,s])=>[x,z,Math.min(1.29,s)])};
      case 'lotus':case 'spirit':{
        const offset=[[-16,-8],[16,-14],[14,13],[-18,10],[-2,-18],[22,1],[-4,17],[-21,0]];
        return {pads:offset.slice(0,r.count).map(([x,z])=>[x+Math.round(3*rnd()),z+Math.round(3*rnd())]),decor:[[0,-2.5,2]]};
      }
      case 'umbra':case 'reactor':return {pads,decor:[[0,14,1.5]]};
      case 'harbor':return {pads,decor:[[-27,-21,1.7]]};
      case 'airmail':return {pads,decor:[[-15,-26,2]]};
    }
    return {pads,decor};
  }
  const decor=Array.from({length:36},(_,i)=>{
    const a=i*Math.PI/18, d=16+rnd()*4;
    return [Math.round(Math.cos(a)*d),Math.round(Math.sin(a)*d),+(1+rnd()*1.8).toFixed(2)];
  });
  const pads=Array.from({length:r.count},(_,i)=>{
    if(r.mode==='platform')return [112+i*740/(r.count-1),405-Math.round(rnd()*2)*46];
    const a=i*2*Math.PI/r.count,d=7+rnd()*4;
    return [Math.round(Math.sin(a)*d),-Math.round(Math.cos(a)*d)];
  });
  return {pads,decor};
}
export function catalog(r:Recipe){
  const flat=r.mode==='platform';
  return roles.map((role,i)=>{
    if(r.mode==='depth'&&r.scenario)return {role,model:scenarios[r.scenario][i+1],id:'pd-v3-'+r.scenario+'-'+role,
      path:'assets/'+role+'.png',fitted:false,fit:'Illustrated sprite · feet centered'};
    const key=atlas(r);
    if(key)return {role,model:illustratedScenarios[key][i+1],id:'pd-v2-'+key+'-'+role,path:'assets/'+role+'.png',fitted:false,fit:'Illustrated sprite · centered'};
    const alt=fitted(r,i);
    const names=flat?[['Runner','Fox'],['Stone','Moss'],['Star','Gem']]:
      [['Scout','Rover'],['Pine','Tower'],r.mode==='sim'?['Pad','Dock']:r.mode==='shooter'?['Target','Drone']:['Crystal','Relic']];
    const model:string=r.scenario&&!alt?scenarios[r.scenario][i+1]:names[i][+alt];
    return {role,model,id:'pd-v'+(r.v===3?2:r.v)+'-'+r.theme+'-'+model.toLowerCase(),path:'assets/'+role+(flat?'.svg':'.glb'),
      fitted:alt,fit:featured(r)&&!alt?'Game scale · base pivot':flat?['36 × 44','108 × 20','32 × 32'][i]+' px · centered':
        ['1.8 m · base pivot','3 m · base pivot','1 m · base pivot'][i]};
  });
}
// Globally reproducible starter assets, independent of member projects.
export function starterAssets(theme:Theme,version:Recipe['v']=initial.v){
  const unique=new Map<string,ReturnType<typeof catalog>[number]&{recipe:Recipe}>();
  for(const mode of keys(classicModes))for(const fits of [0,7]){
    const recipe:Recipe={...initial,v:version===3?2:version,mode,theme,fits};
    for(const slot of catalog(recipe))unique.set(slot.id,{...slot,recipe});
  }
  return [...unique.values()];
}
export function localEdit(r:Recipe,words:string){
  const edit=parseLocalEdit(r,words);
  return edit.unsupported.length||edit.confirmSpeed?r:edit.next;
}

// Match whole instructions. A word like "slow" or "ice" inside an unknown
// request must never turn into an unrelated change to speed or palette.
export function parseLocalEdit(r:Recipe,words:string){
  const next={...r},requested=new Set<string>(),unsupported:string[]=[];
  const fixed=illustrated(r.mode);
  let confirmSpeed=false,heroDirection:number|undefined;
  // Only the current playable piece can own a speed request. Never alias
  // the rest of the cast, a piece from a different starter or an enemy.
  const player=catalog(r)[0].model.toLowerCase();
  const subjects=r.scenario==='cinder'?['road','hauler','truck','car']:
    ['hero','player',player,...(r.scenario==='kindle'?['fox','snow fox']:r.scenario==='trench'?['sub']:[])];
  const base=catalog({...r,fits:0}),other=catalog({...r,fits:7});
  const aliases=[['hero','player','character','pilot'],['landmark','scenery','platform'],['goal','target','objective']];
  const amounts=['zero','one','two','three','four','five','six','seven','eight'];
  const text=words.toLowerCase()
    .replace(/\b(?:do not|don['’]t|never|without|not|no)\b[^,;.!?]*?(?=\bbut\b|[,;.!?]|$)/g,' ')
    .replace(/\b(one|three|four|five|six|seven|eight)\b/g,word=>String(amounts.indexOf(word)));
  const goalNames:Partial<Record<Scenario,string>>={
    vault:'spires|sigils',tide:'waves',batter:'waves',corsair:'points',prism:'mirrors',
    burrow:'acorns',kindle:'log bundles|logs',trench:'pearls',cinder:'miles'
  };
  const nouns=fixed&&r.scenario?goalNames[r.scenario]:'sites|pads|docks|buoys|crystals|relics|drones|stars|gems|mirrors|acorns|spires|sigils|waves|miles|points|log bundles|logs|pearls|platforms|gears|hoops|tadpoles|neighbou?rs|kittens|beetles|cores|scarabs|sentries';
  const goals='(?:targets|objectives|goals|'+nouns+')';
  const lengthRequests:string[]=[];
  let countEdits=0,explicitCount=false;
  function set<K extends 'pixel'|'theme'|'speed'|'count'|'seconds'|'seed'>(key:K,value:Recipe[K]){
    if(key==='count')countEdits++;
    next[key]=value;requested.add(key);
  }
  function instruction(part:string){
    const asset=/^(?:(?:fit|use|restore|swap(?: to)?)|(?:replace|change|swap) (?:the |my )?(.+?) (?:with|to|for)) (?:a |an |the )?(.+)$/.exec(part);
    if(asset&&!fixed){
      const [,source,name]=asset;
      const i=base.findIndex((item,i)=>[item,other[i]].some(a=>a.model.toLowerCase()===name));
      if(i>=0&&(!source||[...aliases[i],base[i].model.toLowerCase(),other[i].model.toLowerCase()].includes(source))){
        const alt=other[i].model.toLowerCase()===name;
        if(next.swaps?.[roles[i]]){
          next.swaps={...next.swaps};delete next.swaps[roles[i]];
          if(!Object.keys(next.swaps).length)delete next.swaps;
        }
        if(alt)next.fits|=1<<i;
        else next.fits&=~(1<<i);
        requested.add((alt?other:base)[i].model);
        return;
      }
    }
    const arg=part.replace(/^(?:try|use|choose|set|switch|change|make|swap to|switch to|go with|give me|add)\s+/,'')
      .replace(/^(?:it |the |my |a )/,'').replace(/^(?:(?:style|palette|theme|colou?rs?) )?to /,'');
    if(/^(?:8[- ]?bit|pixel art)(?: style)?$/.test(arg))return set('pixel',true);
    if(/^(?:modern|high fidelity)(?: style)?$/.test(arg))return set('pixel',false);
    const color=arg.replace(/ (?:palette|theme|colou?rs?)$/,'');
    if(/^(?:desert|(?:copper )?canyon|sand|sandy)$/.test(color))return set('theme','desert');
    if(/^(?:dusk|violet(?: dusk)?|night|purple)$/.test(color))return set('theme','dusk');
    if(/^(?:snow|snowy|frost(?: peak)?|winter|ice)$/.test(color))return set('theme','snow');
    if(/^(?:forest|pine(?: valley)?|valley|green)$/.test(color))return set('theme','forest');
    if(!turnBased(r)){
      const directed=/^(slow|speed) (?:the |my )?(.+?)(?: down| up)? to (?:speed )?([3-9])$/.exec(arg.replace(/^slow down /,'slow ').replace(/^speed up /,'speed '));
      if(directed&&subjects.includes(directed[2])){
        const value=+directed[3],direction=directed[1]==='slow'?-1:1;
        if((value-r.speed)*direction<0||/^(slow .* up|speed .* down) to /.test(arg)){
          unsupported.push(part);return;
        }
        return set('speed',value);
      }
      const phrase=arg.replace(/^speed up (?:the |my )?(.+)$/,'$1 faster')
        .replace(/^slow down (?:the |my )?(.+)$/,'$1 slower')
        .replace(/(?:'s|’s) speed /,' speed ').replace(/ move (faster|slower|quicker)$/,' $1');
      const relative=/^(?:(.+?) )?(faster|quicker|slower|slow)(?: speed| movement)?$/.exec(phrase);
      const absolute=/^(?:(.+?) )?speed (?:to |at )?([3-9])$/.exec(phrase);
      const match=relative??absolute;
      if(match){
        const subject=(match[1]??'').replace(/ speed$/,'');
        const generic=['','game','movement'].includes(subject);
        if(generic||subjects.includes(subject)){
          const value=relative?Math.max(3,Math.min(9,r.speed+(match[2].startsWith('slow')?-1:1))):+match[2];
          // “Make my hero faster, speed 8” names the target once.
          const direction=Math.sign(value-r.speed);
          if(!generic)heroDirection=direction;
          if(generic&&r.mode==='depth'&&value!==r.speed&&heroDirection!==direction)confirmSpeed=true;
          return set('speed',value);
        }
      }
    }
    if(/^(?:make (?:it|the game|my game) )?(?:longer|shorter)$/.test(part)){
      lengthRequests.push(part);
      return;
    }
    if(r.scenario==='corsair'){
      const race=/^(?:a )?(longer|shorter) race to ([3-8])(?: points?)?$/.exec(arg);
      if(race&&(+race[2]-r.count)*(race[1]==='longer'?1:-1)>=0)return set('count',+race[2]);
      const score=/^(?:first (?:one )?to(?: reach)?|race to|winning score(?: to)?|play to) ([3-8])(?: points?)?(?: wins)?$/.exec(arg);
      if(score){explicitCount=true;return set('count',+score[1]);}
    }
    const count=new RegExp('^(?:(?:only|just) )?([3-8]) '+goals+'$').exec(arg)
      ??new RegExp('^(?:number of )?'+goals+' (?:to |at |= *)?([3-8])$').exec(arg)
      ??/^(?:goal|objective) count (?:to )?([3-8])$/.exec(arg);
    if(count){explicitCount=true;return set('count',+count[1]);}
    const delta=/^1 (more|fewer|less) (.+)$/.exec(arg);
    if(delta&&new RegExp('^'+goals+'$').test(delta[2]+'s'))return set('count',Math.max(3,Math.min(8,r.count+(delta[1]==='more'?1:-1))));
    const seconds=/^(?:timer (?:to )?)?(\d{2,3})\s*(?:s|seconds?)$/.exec(arg);
    if(seconds&&+seconds[1]>=15&&+seconds[1]<=120&&(r.mode==='shooter'||r.scenario==='rally'))return set('seconds',+seconds[1]);
    if(/^(remix|shuffle)( the)?( layout)?$/.test(arg))return set('seed',1+r.seed%99999);
    unsupported.push(part);
  }
  for(const clause of text.split(/[,;.!?\n&+]|\b(?:and|but|also|then|with(?= (?:(?:only|just) )?\d+ ))\b/)){
    const part=clause.trim().replace(/\s+/g,' ').replace(/^(?:please |can you |could you )| please$/g,'');
    if(part)instruction(part);
  }
  // Only a single explicit round target can resolve a length request.
  // Keep conflicting directions, unrelated clauses and ambiguous targets for review.
  if(lengthRequests.length){
    const matches=lengthRequests.length===1&&explicitCount&&countEdits===1&&
      ['batter','tide','cinder','corsair'].includes(r.scenario??'')&&
      (lengthRequests[0].endsWith('longer')?next.count>r.count:next.count<r.count);
    if(!matches)unsupported.push(...lengthRequests);
  }
  return {next,requested,unsupported,confirmSpeed};
}
export const turnBased=(r:Recipe)=>r.mode==='strategy'||r.mode==='puzzle';
export const brief=(r:Recipe)=>[...(r.pixel?['8-bit']:[]),palettes[r.theme][0],...(turnBased(r)?[]:[r.speed+' speed']),r.count+' objectives',...(r.mode==='shooter'||r.scenario==='rally'?[r.seconds+' seconds']:[]),'layout '+r.seed].join(' · ');

// World units are metres. First three are independent ferry repairs. Others
// are optional finds so changing count never locks anyone out of an ending.
export function trailSites(r:Recipe){
  const k=((r.seed-2)%7+7)%7-3;
  return [
    {name:'Ridge beacon',x:-38,z:-12+k},
    {name:'Marsh coupling',x:40,z:7+k},
    {name:'Mill crank',x:17+k,z:-42},
    {name:'Crystal grotto',x:1,z:6},
    {name:'Echo vault',x:-1,z:-8},
    {name:'Pine watch',x:-29+k,z:25},
    {name:'North cairn',x:-22,z:-39+k},
    {name:'Reed fen',x:42,z:-29+k}
  ].slice(0,r.count);
}
