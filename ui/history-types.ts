export type HistoryScope='off'|'selected'|'models'|'all';
export type HistoryRequest={project:string;asset?:string}&(
  {action:'status'|'clear'}|
  {action:'scope';scope:HistoryScope}|
  {action:'track'|'pause';enabled:boolean}|
  {action:'limit';gib:number}|
  {action:'label';revision:string;label:string}|
  {action:'pin';revision:string;enabled:boolean}|
  {action:'save'|'restore'|'preview';revision:string}
);
export type HistoryRevision={
  id:string;label?:string;time:number;bytes:number;pin:boolean;restored?:boolean;
  facts?:{triangles:number;textures:number;bones:number;clips:string[];instances:number};
};
export type HistoryItem={
  id:string;path:string;kind:'model'|'sound';bytes:number;enabled:boolean;
  state:'protected'|'pending'|'missing'|'off'|'skipped';reason?:string;count:number;
};
export type HistoryState={
  project:string;scope:HistoryScope;paused:boolean;limit:number;free:number;reserve:number;
  used:number;pinned:number;needed:number;issue?:string;
  items:HistoryItem[];revisions:HistoryRevision[];
  preview?:Uint8Array;notice?:string;
};
