import {gunzipSync,unzipSync} from 'three/examples/jsm/libs/fflate.module.js';
import type {Recipe} from '../foundation';
import vault from './vault.gz';
import tide from './tide.gz';

export function depthArt(recipe:Recipe){
  return unzipSync(gunzipSync(recipe.scenario==='vault'?vault:tide));
}
