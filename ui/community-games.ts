import type {Scenario} from './foundation';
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

// Each cover represents one starter. Its recipe drives play, parts and export.
import prism from './games/prism.webp';
import burrow from './games/burrow.webp';
import corsair from './games/corsair.webp';
import batter from './games/batter.webp';
import kindle from './games/kindle.webp';
import cinder from './games/cinder.webp';
import trench from './games/trench.webp';
import vault from './games/vault.webp';
import tide from './games/tide.webp';
const covers={vault,tide,trail,prism,burrow,corsair,batter,kindle,trench,cinder,rally,lotus,umbra,clock,harbor,airmail,post,spirit,swarm,reactor,star:chase,outpost};
export const genres={depth:'2.5D',adventure:'Adventure',platform:'Platformer',rpg:'RPG',shooter:'Shooter',sim:'Simulation',puzzle:'Puzzle',strategy:'Strategy',survival:'Survival'};
// Describe the first objective here. Input hints come from the recipe during play.
const goals:Record<Scenario,string>={
  vault:'Shatter the spires, recover their sun sigils and escape two monster-filled vaults.',
  tide:'Fight your way down the wharf. Dodge the sharks and send Admiral Ink packing.',
  prism:'Turn the mirrors to guide a beam of light into the pink gem.',
  corsair:'Claim floating islands before the pirates do. Compass islands score double.',
  kindle:'Haul firewood through the snow and warm up at camp between trips.',
  burrow:'Push each acorn into a flowerpot without trapping it against a wall.',
  batter:'Defend the cake castle with a jam cannon. Watch for fast-moving bats.',
  trench:'Dive for pearls and get back to the bell before your oxygen runs out.',
  cinder:'Dodge burning barricades and gather enough fuel to reach the refuge.',
  rally:'Chase scarabs through the canyon. Each one buys eight more seconds.',
  lotus:'Leap across the pond and bring each tadpole home to the lotus.',
  umbra:'Hunt sentries on the station deck. Every missed shot costs three seconds.',
  trail:'Explore two caverns by lantern light and repair the ferry to get home.',
  clock:'Steer a bouncing finch through the canopy and collect the brass gears.',
  spirit:'Call the lost kittens and lead them back to the shrine.',
  swarm:'Track the beetles among the flowers and shoot them before time runs out.',
  outpost:'Build a network of towers on the marked docks in Copper Canyon.',
  airmail:'Pilot a biplane through the glowing hoops in order.',
  star:'Jump between icy platforms and collect every star.',
  post:'Deliver the village mail, two letters at a time.',
  reactor:'Close in on the reactor cores and shoot them before the clock runs out.',
  harbor:'Sail from buoy to buoy and light a path through the ice.'
};
export const games=gameKits.map(({title,recipe})=>{
  if(!recipe.scenario)throw Error('Missing game scenario');
  const key=recipe.scenario;
  let binary='';
  for(const byte of covers[key])binary+=String.fromCharCode(byte);
  return {title,recipe,goal:goals[key],genre:key==='trail'?'Open world':genres[recipe.mode],cover:'data:image/webp;base64,'+btoa(binary)};
});
