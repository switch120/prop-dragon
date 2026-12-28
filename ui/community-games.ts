import {gameKits} from './game-kits';
import rally from './games/sunspoke-rally.webp';
import lotus from './games/lilylight.webp';
import umbra from './games/umbra-station.webp';
import trail from './games/lantern-trail.webp';
import chase from './games/star-chase.webp';
import outpost from './games/copper-outpost.webp';
import clock from './games/clockwork-canopy.webp';
import harbor from './games/beacon-bay.webp';
import airmail from './games/cloudwake-run.webp';
import post from './games/maple-post.webp';
import spirit from './games/midnight-strays.webp';
import swarm from './games/petal-patrol.webp';
import reactor from './games/reactor-rush.webp';

// These are actual opening frames. The same recipe drives play, parts and export.
import prism from './games/prism.webp';
import burrow from './games/burrow.webp';
import corsair from './games/corsair.webp';
import batter from './games/batter.webp';
import kindle from './games/kindle.webp';
import cinder from './games/cinder.webp';
import trench from './games/trench.webp';
const covers={trail,prism,burrow,corsair,batter,kindle,trench,cinder,rally,lotus,umbra,clock,harbor,airmail,post,spirit,swarm,reactor,adventure:trail,platform:chase,sim:outpost};
export const genres={adventure:'Adventure',platform:'Platformer',rpg:'RPG',shooter:'Shooter',sim:'Simulation',puzzle:'Puzzle',strategy:'Strategy',survival:'Survival'};
export const games=gameKits.map(({title,recipe})=>{
  const key=recipe.scenario==='star'?'platform':recipe.scenario==='outpost'?'sim':recipe.scenario??recipe.mode;
  if(key==='shooter'||key==='rpg'||key==='puzzle'||key==='strategy'||key==='survival')throw Error('Missing game cover');
  let binary='';
  for(const byte of covers[key])binary+=String.fromCharCode(byte);
  return {title,recipe,genre:key==='trail'?'Open world':genres[recipe.mode],cover:'data:image/webp;base64,'+btoa(binary)};
});
