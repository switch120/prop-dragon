import {classicModes,keys} from './foundation';

// These open the same editable types as New project. Keep them separate
// from the named catalog so its game count and selection stay accurate.
const objectives={
  adventure:'Collect crystals',
  rpg:'Gather crystals',
  shooter:'Shoot targets against the clock',
  platform:'Jump and collect stars',
  sim:'Build landmarks'
};
export const gameTypes=keys(classicModes).map(mode=>({
  mode,goal:objectives[mode],type:classicModes[mode][0]
}));

export function matchesGame(query:string,title:string,genre:string,goal:string){
  const q=query.trim().toLowerCase();
  if(q.length<2)return !!q&&title.toLowerCase().includes(q);
  const text=(title+' '+genre+' '+goal).toLowerCase();
  return q.split(/\s+/).every(word=>text.includes(word)||
    word.length>4&&word.endsWith('ing')&&text.includes(word.slice(0,-3)));
}
