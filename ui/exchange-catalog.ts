import {genres} from './collection';
import {games} from './community-games';
import {illustrated,initial,kitAssets,type Mode,type Recipe} from './foundation';

export const packMode=(pack:number)=>genres[Math.floor(pack/12)];

// Illustrated modes need a specific scenario. Only offer them with the
// existing project recipe, never as a mode applied to a generic starter.
export function modelFoundation(pack:number,project?:Recipe,choice?:Mode){
  const options:Recipe[]=genres.map(mode=>project?.mode===mode?project:{...initial,mode});
  if(project&&illustrated(project.mode))options.push(project);
  const selected=options.find(r=>r.mode===choice)??project??options.find(r=>r.mode===packMode(pack))!;
  return {options,selected};
}

const gameAssets=games.flatMap(game=>kitAssets(game.recipe).map(part=>{
  const format=part.path.slice(-3).toUpperCase();
  const search=[part.model,part.role,format,game.title,game.genre].join(' ').toLowerCase();
  return {game,part,format,search};
}));

export function matchingGameAssets(query:string,filter:Mode|''){
  const term=query.trim().toLowerCase();
  return term||filter==='depth'?gameAssets.filter(({game,search})=>(!filter||filter===game.recipe.mode)&&search.includes(term)):[];
}
