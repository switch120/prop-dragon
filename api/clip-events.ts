import type {MotionEvent} from './motion-data';

// Animation extras are untrusted metadata. A marker can name a cue, never a URL to load.
const text=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=160&&!/[\x00-\x1f]/.test(v);
export function clipEvents(extras:unknown,duration:number):MotionEvent[]{
  if(!extras||typeof extras!=='object'||!Number.isFinite(duration)||duration<0)return [];
  const {events,fps}=extras as {events?:unknown;fps?:number};
  if(!Array.isArray(events)||events.length>1024)return [];
  const out:MotionEvent[]=[];
  for(const row of events){
    if(!row||typeof row!=='object'||!text(row.name))continue;
    const time=row.time===undefined&&Number.isSafeInteger(row.frame)&&typeof fps==='number'&&fps>0&&fps<=1000?
      row.frame/fps:row.time;
    if(!Number.isFinite(time)||time<0||time>duration+1e-5)continue;
    if(row.cue!==undefined&&!text(row.cue)||row.stop!==undefined&&typeof row.stop!=='boolean')continue;
    const event:MotionEvent={name:row.name,time:Math.min(duration,time)};
    if(row.stop)event.stop=true;
    else event.cue=row.cue??row.name;
    if(text(row.label))event.label=row.label;
    if(Number.isFinite(row.rate)&&row.rate>=.1&&row.rate<=4)event.rate=row.rate;
    if(Number.isFinite(row.offset)&&row.offset>=0&&row.offset<=3600)event.offset=row.offset;
    out.push(event);
  }
  return out.sort((a,b)=>a.time-b.time);
}
