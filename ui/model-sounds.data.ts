import {studioLocation} from './asset-privacy';
import type {Cue,Sound} from './audio-tools';
import type {StudioInput,StudioItem} from './studio-library';

// A frame label is not a timestamp without the source timeline's rate.
export function frameSeconds(frame:number,fps:number){
  if(!Number.isSafeInteger(frame)||frame<0||!Number.isFinite(fps)||fps<=0)return NaN;
  return frame/fps;
}

export function projectTakes(items:StudioItem[]):Sound[] {
  return items.flatMap(item=>{
    if(item.kind!=='sound'||item.modelId||!item.blob)return [];
    const meta=item.meta??{};
    const tags=Array.isArray(meta['tags']) ? meta['tags'].filter((s):s is string=>typeof s==='string') : [];
    return [{
      key:'saved:'+item.id+':'+item.updated, savedId:item.id, storage:studioLocation(item),
      fromProject:!item.cloudAttachment&&item.id.startsWith('project-'), title:item.title, category:'Saved', tags,
      file:item.blob instanceof File ? item.blob : new File([item.blob],item.filename??item.title,{type:item.blob.type}),
      duration:typeof meta['duration']==='number'?meta['duration']:undefined,
      origin:typeof meta['source']==='string'?meta['source']:undefined,
      savedHash:typeof meta['sha256']==='string'?meta['sha256']:undefined,
      provenance:meta['provenance']&&typeof meta['provenance']==='object'?meta['provenance'] as Record<string,unknown>:undefined,
    }];
  });
}

export function linkRef(s:Sound){
  if(s.cue)return {cueId:s.cue.id,path:s.cue.path,version:s.cue.version??s.cue.mtime,credit:s.cue.credit};
  if(s.savedId)return {soundId:s.savedId};
  throw Error('Save this sound to the project first.');
}

export type LinkContext={action:string;joint:string};
export function linkContext(i:StudioInput):LinkContext{
  const c=i.meta?.['context'] as Partial<LinkContext>|undefined;
  return {action:typeof c?.action==='string'?c.action:'',joint:typeof c?.joint==='string'?c.joint:''};
}
export function linkExists(items:StudioItem[],modelId:string,s:Sound,notes:string,except?:string,context?:LinkContext) {
  return items.some(i=>i.kind==='sound'&&i.modelId===modelId&&i.id!==except&&
    !i.meta?.['point']&&linkContext(i).action===(context?.action??'')&&linkContext(i).joint===(context?.joint??'')&&
    i.notes.trim().toLowerCase()===notes.trim().toLowerCase()&&
    (s.cue ? i.meta?.['cueId']===s.cue.id : !!s.savedId&&i.meta?.['soundId']===s.savedId));
}

export function soundLink(modelId:string,s:Sound,notes:string,context?:LinkContext):StudioInput {
  if(!modelId)throw Error('Choose a model first.');
  return {kind:'sound',modelId,title:s.title,notes:notes.trim(),meta:{...linkRef(s),...(context?.action||context?.joint?{context}:{})}};
}

export function soundLinks(items:StudioItem[],modelId:string,sounds:Sound[]){
  const byCue=new Map(sounds.filter(s=>s.cue).map(s=>[s.cue!.id,s]));
  const byId=new Map(sounds.filter(s=>s.savedId).map(s=>[s.savedId!,s]));
  return items.filter(i=>i.kind==='sound'&&i.modelId===modelId).map(link=>{
    const cue=link.meta?.['cueId'],id=link.meta?.['soundId'];
    const sound=typeof cue==='string'?byCue.get(cue):typeof id==='string'?byId.get(id):undefined;
    const changed=!!sound?.cue && link.meta?.['version']!==(sound.cue.version??sound.cue.mtime);
    return {link,sound,changed};
  });
}

// A caller might reference many models and cues. Never infer an attachment from a shared path.
export function sharedReferences(model:Pick<Cue,'uses'>,sounds:Sound[],linked:StudioItem[]) {
  const paths=new Set(model.uses);
  const attached=new Set(linked.map(i=>i.meta?.['cueId']));
  return sounds.flatMap(sound=>{
    if(!sound.cue||attached.has(sound.cue.id))return [];
    const refs=sound.cue.uses.filter(path=>paths.has(path));
    return refs.length?[{sound,refs}]:[];
  });
}
