import type * as T from 'three';
import type {Recipe} from './foundation';

export type StageContext={
  recipe:Recipe;
  scene:T.Scene;
  camera:T.PerspectiveCamera|T.OrthographicCamera;
  pilot:T.Group;
  goals:T.Group[];
  buildings:T.Group[];
  pads:number[][];
  prop:T.Group;
  sound:(cue:'jump'|'pickup'|'pulse'|'bonus')=>void;
  reduced:boolean;
};
export type Stage={
  canReplay?:()=>boolean;
  step:(dt:number,keys:ReadonlySet<string>,pressed:ReadonlySet<string>)=>string;
  dispose:()=>void;
};
