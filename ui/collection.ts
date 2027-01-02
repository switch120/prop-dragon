import {keys,classicModes} from './foundation';
export const genres=keys(classicModes);
export const titles=[
 'Outback buggy','River canoe','Trail bike','Azure kingfisher','Canvas tent','Field binoculars','Summit backpack','Stone campfire','Storm lantern','Trail crossing','Brass compass','Footbridge',
 'Guild coffer','Sunward shield','Crown blade','Mana phial','Village well','Fruit stand','Moon gate','Aether crystal','Spellbook','Royal scroll','Laughing kookaburra','Marsh frog',
 'Rescue helicopter','Road barricade','Survey drone','Relay console','Supply crate','Field kit','Checkpoint gate','Receiver dish','Pressure tank','Portable generator','Shield wall','Training target',
 'Coil launcher','Cloud lift','Sun coin','Horseshoe magnet','Nova star','Gate key','Combination lock','Spike trap','Checkpoint pennant','Gem pouch','Extra heart','Time bonus',
 'Ranger truck','Silver gull','Rattle lure','Surface popper','Sinking jig','Fishing float','Black duck','White-faced heron','Ghost crab','Water skink','Flour mill','Glasshouse'
];
export const finishes=['Original','Sunset','Sea glass','Iris','Porcelain','Copper'];
export type Design={pack:number;finish:number;extra:number;offset:number};
export type Build=Design|{vertices:string};
export const design=(pack:number):Design=>({pack,finish:0,extra:0,offset:0});
export type Credit={id:string;title:string;byline:string;version:string};
export type Receipt=Credit&{terms:string;at:number;parent:string;credits:Credit[]};
// Keep the catalog preview and its exported credits in agreement.
export const gameUse='Use and adapt in games with credit.';
export const memberLimit='Do not redistribute standalone member files.';
export const source=(id:number)=>[0,1,2,3,22,23,24,48,49,50,51,52,53,54,55,56,57].includes(id)?'Gumleaf Grove':'Prop Dragon';
export const standalone='Standalone redistribution is not covered by these game-use terms.';
export type StarterCredit={title:string;byline:string;terms:string;design:Design};
export type ModelCopy={file:File;credit?:StarterCredit};
export function starterCredit(m:Build,receipt?:Receipt):StarterCredit|undefined{
  if(receipt||!('pack'in m))return;
  const ids=m.offset?[m.pack,m.extra]:[m.pack];
  return {title:titles[m.pack],byline:ids.map(id=>titles[id]+' by '+source(id)).join(' + '),
    terms:gameUse+' '+standalone,design:{...m}};
}
export const base64=(b:Uint8Array)=>{
 let v='';for(let n=0;n<b.length;n+=8192)v+=String.fromCharCode(...b.subarray(n,n+8192));
 return btoa(v);
};
export const from64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
