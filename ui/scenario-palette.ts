import {originalThemes,type Recipe} from './foundation';

// Grade sRGB swatches before baking either the texture or the linear vertex
// colors. Keep the original illustrations intact when switching back.
const grades={
  forest:[[.72,8],[.96,13],[.81,6]],
  dusk:[[.86,19],[.61,6],[.95,28]],
  desert:[[.98,21],[.78,9],[.61,5]],
  snow:[[.74,50],[.78,54],[.85,60]]
};
export function grade(r:Recipe){
  if(!r.scenario||r.theme===originalThemes[r.scenario])return (rgb:number)=>rgb;
  const tables=grades[r.theme].map(([gain,lift])=>
    Uint8ClampedArray.from({length:256},(_,i)=>i*gain+lift));
  return (rgb:number)=>tables[0][rgb>>16]<<16|tables[1][rgb>>8&255]<<8|tables[2][rgb&255];
}
