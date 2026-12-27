import {type Recipe} from './foundation';
import trail from './games/lantern-trail.webp';
import chase from './games/star-chase.webp';
import outpost from './games/copper-outpost.webp';

// First-party Studio captures. The same recipe drives play, parts and export.
function game(title:string,genre:string,cover:Uint8Array,mode:Recipe['mode'],theme:Recipe['theme'],fits:number){
  const recipe:Recipe={v:2,mode,theme,speed:5,count:5,seconds:45,seed:2,fits};
  let binary='';
  for(const byte of cover)binary+=String.fromCharCode(byte);
  return {title,genre,cover:'data:image/webp;base64,'+btoa(binary),recipe};
}
export const games=[
  game('Lantern Trail','3D adventure',trail,'adventure','dusk',7),
  game('Star Chase','2D platformer',chase,'platform','snow',1),
  game('Copper Outpost','Building sim',outpost,'sim','desert',6)
];
