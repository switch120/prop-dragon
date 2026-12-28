import {originalThemes,scenarios,type Recipe,type Scenario} from './foundation';

function mission(title:string,scenario:Scenario,seed:number,count:number,speed:number,seconds=45){
  const recipe:Recipe={v:3,mode:scenarios[scenario][0],theme:originalThemes[scenario],speed,count,seconds,seed,fits:scenario==='trail'?7:scenario==='outpost'?6:scenario==='star'?1:0,scenario};
  return {title,recipe};
}

// Featured games first. These never read the current member project.
export const gameKits=[
  mission('Embervault','vault',47,5,6),
  mission('Tidebreak','tide',63,3,6),
  mission('Prismwake','prism',17,6,5),
  mission('Cloud Corsairs','corsair',24,6,5),
  mission('Kindlefall','kindle',81,4,6),
  mission('Bramble Burrow','burrow',29,4,5),
  mission('Batter Brigade','batter',16,5,5),
  mission('Midnight Trench','trench',11,5,6),
  mission('Cinder Mile','cinder',73,6,6),
  mission('Sunspoke Rally','rally',2,5,5),
  mission('Lilylight','lotus',97,3,7),
  mission('Umbra Station','umbra',55,5,8,80),
  mission('Lantern Trail','trail',2,5,5),
  mission('Clockwork Canopy','clock',51,7,6),
  mission('Midnight Strays','spirit',97,3,7),
  mission('Petal Patrol','swarm',82,6,7,90),
  mission('Copper Outpost','outpost',2,5,5),
  mission('Cloudwake Run','airmail',28,6,8),
  mission('Star Chase','star',2,5,5),
  mission('Maple Post','post',38,5,7),
  mission('Reactor Rush','reactor',55,5,8,80),
  mission('Beacon Bay','harbor',67,5,6)
];
