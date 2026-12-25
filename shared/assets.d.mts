import type {StudioKind} from '../ui/studio-library';
export function assetFormats():{
  kind:(name:string)=>StudioKind|undefined;
  mime:(name:string)=>string|undefined;
  limit:(name:string)=>number;
  check:(name:string,part:Uint8Array,size:number)=>boolean;
  extensions:string[];
};
