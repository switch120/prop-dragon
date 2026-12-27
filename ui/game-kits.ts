import {scenarios,type Recipe,type Scenario} from './foundation';

function classic(title:string,mode:Recipe['mode'],theme:Recipe['theme'],fits:number){
  const recipe:Recipe={v:2,mode,theme,speed:5,count:5,seconds:45,seed:2,fits};
  return {title,recipe};
}
function mission(title:string,scenario:Scenario,theme:Recipe['theme'],seed:number,count:number,speed:number,seconds=45){
  const recipe:Recipe={v:2,mode:scenarios[scenario][0],theme,speed,count,seconds,seed,fits:0,scenario};
  return {title,recipe};
}

// One of each genre in each row. These never read the current member project.
export const gameKits=[
  classic('Lantern Trail','adventure','dusk',7),
  mission('Clockwork Canopy','clock','forest',51,7,6),
  mission('Midnight Strays','spirit','dusk',97,3,7),
  mission('Petal Patrol','swarm','forest',82,6,7,90),
  classic('Copper Outpost','sim','desert',6),
  mission('Cloudwake Run','airmail','snow',28,6,8),
  classic('Star Chase','platform','snow',1),
  mission('Maple Post','post','desert',38,5,7),
  mission('Reactor Rush','reactor','dusk',55,5,8,80),
  mission('Beacon Bay','harbor','snow',67,5,6)
];
