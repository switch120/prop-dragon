// Format only the scanner's structured output. Task and script text never go
// into the briefing. Unabridged evidence remains available on the same tool.
import type {integrationFlow} from './copper-flow';
import type {sceneAnimationEvidence} from './copper-animation';

type Flow=NonNullable<ReturnType<typeof integrationFlow>>;
type Event=Flow['methods'][number]['events'][number];

function eventText(e:Event){
  const parts=[e.line,e.kind,e.name,e.op,e.label,e.value,
    e.seconds!==undefined?e.seconds+'s':undefined,e.awaited?'awaited':undefined,
    e.constantLine?'constant@'+e.constantLine:undefined,e.under?'guard@'+e.under:undefined,
    e.targetLine?'target@'+e.targetLine:undefined];
  return parts.filter(v=>v!==undefined).join(' ');
}

export function briefFlow(flow:Flow|undefined){
  if(!flow)return;
  return {
    methods:flow.methods.map(({events,...where})=>({...where,events:events.map(eventText)})),
    truncated:flow.truncated
  };
}

export function briefBindings(info:ReturnType<typeof sceneAnimationEvidence>){
  if(!info)return;
  const files=new Map<string,string[]>();
  for(const b of info.items){
    const rows=files.get(b.file)??[];
    rows.push([b.line,b.kind,b.name,b.raw].filter(v=>v!==undefined).join(' '));
    files.set(b.file,rows);
  }
  return {scenes:Array.from(files,([file,entries])=>({file,entries})),truncated:info.truncated};
}

export function briefModel(model:Record<string,unknown>,task:string){
  // Trim only optional detail. Retain counts, clip evidence, consumers,
  // conflicting settings, actual attachments and the exact selected path.
  const brief={...model},omitted:string[]=[];
  function omit(...keys:string[]){
    for(const k of keys){
      const value=brief[k];
      if(value!=null&&(!Array.isArray(value)||value.length))omitted.push(k);
      delete brief[k];
    }
  }
  if(!/\b(?:rig\w*|skeleton\w*|bone\w*|joint\w*|socket\w*|attach\w*|retarget\w*|weight\w*)/i.test(task)
      || /\b(?:counts?|how many)\b/i.test(task)&&!/\b(?:names?|which joints?|hierarchy|parent\w*|ordered|list|retarget\w*)\b/i.test(task)){
    omit('joints');
    delete brief.jointsTruncated;
  }
  if(!/\b(?:geometr\w*|size|siz(ing|ed)|cent\w*|bounds?|shape|extent\w*|scale|offset\w*|landmark\w*|effect\w*|placement\w*|position\w*)/i.test(task))
    omit('geometry','placements');
  if(!/\b(?:material\w*|texture\w*|albedo|color\w*|colour\w*|surface\w*|mesh\w*|skin\w*)/i.test(task))
    omit('materials','textures');
  if(!/\b(?:sound\w*|audio|music|cue\w*|sfx|sample\w*)/i.test(task))omit('sounds');
  // These are unranked catalog hints. The task view uses line-linked evidence.
  omit('guidance','nameHints','motion','rig');
  return {...brief,omitted:omitted.length?omitted:undefined};
}

export const briefLimits='Static leads only. Weak methods may be unrelated. Verify overrides, signal receivers, state changes and failure paths in source. Event numbers are lines, targets are local. Raw clips can change on import. Omitted or truncated data cannot prove absence. Use full detail for inventories.';
