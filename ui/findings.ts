export interface Asset {
  starterCredit?:import('./collection').StarterCredit;
  runtimeWorld?:{nodes:number;script:string};
  fileHash?:string;
  creation?:import('./revisions').CreationRef;
  id:string;name:string;path:string;kind:'model'|'sound'|'scene'|'procedural';
  bytes:number;mtime:number;version?:string;uses:string[];aliases:string[];runtime?:string[];
  review?:import('../api/review-metadata').ReviewHint;
  referenceVersions?:Record<string,string>;
  wave?:import('../api/wav').WaveFormat;
  indirect?:string[];shaders?:string[];
  cueKeys?:string[];
  gameLinks?:import('../api/game-links').GameLinks;
  scriptRefs?:string[];
  sceneUses?:import('../api/game-links').SceneUse[];
  facts?:{triangles:number;instances:number;textures:number;clips:string[];bones:number};
  geometryPending?:boolean;
  tags?:string[];
  category?:string;
  categoryHint?:string;
  categoryByCopper?:boolean;
}
export {priorities,findings,nextOpenCheck,urgentCount,type Choice,type Priority,type Rule} from '../api/finding-queue';
export type Finding=import('../api/finding-queue').Finding<Asset>;
