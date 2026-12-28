export const viewKeys=['left','right','up','down','zoomIn','zoomOut','reset','isolate','clip'] as const;
export const commands=['play','pause','step','advance','action',...viewKeys] as const;
export type Mode='scene'|'gameplay';
export type Action={name:string;ticks:number;via:'game'|'binding'|'model'|'manual'};
export type Proposal={
  packageHash?:string;suite?:string;gameplay?:string;optimize?:string;advice:string[];
  mode:Mode;location:string;scenario:boolean;actions:Action[];
  source:string;revision:string;engine:string;runnerHash:string;image:string;
};
export type Frame={
  seq:number;ack:number;running:boolean;visible:boolean;detail:string;clips:number;
  camera:boolean;isolated:boolean;image:string;audio?:string;rate?:number;
};
export type Progress={phase:string;frame?:Frame;failed?:string;warnings:number};
