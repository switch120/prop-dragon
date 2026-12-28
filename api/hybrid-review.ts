// Data-only interchange. Labs owns the recommendation, the editor verifies scope and identity.
// No report-provided prose, paths or executable data are accepted as Copper instructions.
export type RecordedVoice={path:string;rate:number;offset?:number};
export type VoiceRoute=RecordedVoice & {cue:string};
// Ordinary markers can be interrupted together. Independent effects may outlive the action.
export type VoiceGroup='marker'|'effect';
export type EventTrace={clip:number;time:number;cue:string;observations:number;voices:RecordedVoice[];stop?:boolean;voiceGroup?:VoiceGroup};
export type ModelPair={source:string;candidate:string;clips:number;routes?:VoiceRoute[];events?:EventTrace[]};
function validVoice(x:RecordedVoice){
  return !!x&&typeof x.path==='string'&&x.path.length<512&&!/[\\:\x00-\x1f]/.test(x.path)&&
    !x.path.split('/').some(s=>!s||s==='.'||s==='..')&&/\.(wav|mp3|ogg)$/i.test(x.path)&&
    Number.isFinite(x.rate)&&x.rate>=.1&&x.rate<=4&&
    (x.offset===undefined||Number.isFinite(x.offset)&&x.offset>=0&&x.offset<=3600);
}
const cueName=(s:string)=>typeof s==='string'&&s.length>0&&s.length<=160&&!/[\x00-\x1f]/.test(s);
type Timing={median:number;p95:number;overBudget:number};
export type LibraryReport={
  format:'copper-hybrid-1';revision:string;scope:'roster';samples:number;budget:number;
  models:ModelPair[];
  current:Timing;demand:Timing;preload:Timing;setupMS:number;extraMiB:number;
  decision:'review-preload'|'retain'|'review-demand';contactsMM:number;reachMM:number;reviewReach:boolean;
};
export function readReport(data:unknown):LibraryReport{
  const d=data as LibraryReport;
  const hash=(s:string)=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
  const count=(n:number)=>Number.isSafeInteger(n)&&n>0&&n<=1e8;
  const metric=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1e8;
  const seen=new Set<string>();
  if(d?.format!=='copper-hybrid-1'||d.scope!=='roster'||typeof d.revision!=='string'||
     !/^[0-9a-f]{7,64}$/.test(d.revision)||!count(d.samples)||!metric(d.budget)||d.budget===0||
     !Array.isArray(d.models)||!d.models.length||d.models.length>1024||
     !d.models.every(r=>{
       if(!r||!hash(r.source)||!hash(r.candidate)||r.source===r.candidate||!count(r.clips)||seen.has(r.source)||seen.has(r.candidate))return false;
       if(r.routes!==undefined&&(!Array.isArray(r.routes)||r.routes.length>256||
          new Set(r.routes.map(x=>x?.cue)).size!==r.routes.length||
          !r.routes.every(x=>validVoice(x)&&cueName(x.cue))))return false;
       if(r.events!==undefined&&(!Array.isArray(r.events)||r.events.length>1024||
          !r.events.every(e=>e&&Number.isInteger(e.clip)&&e.clip>=0&&e.clip<r.clips&&metric(e.time)&&
            cueName(e.cue)&&count(e.observations)&&Array.isArray(e.voices)&&e.voices.length<=8&&
            (e.voiceGroup===undefined||e.voiceGroup==='marker'||e.voiceGroup==='effect')&&
            e.voices.every(validVoice)&&(e.stop===true?e.voices.length===0:e.stop===undefined&&e.voices.length>0))||
          new Set(r.events.map(e=>JSON.stringify([e.clip,e.cue,e.time]))).size!==r.events.length))return false;
       seen.add(r.source);seen.add(r.candidate);return true;
     })||![d.setupMS,d.extraMiB,d.contactsMM,d.reachMM].every(metric)||typeof d.reviewReach!=='boolean'||
     !['review-preload','review-demand','retain'].includes(d.decision)||
     ![d.current,d.demand,d.preload].every(t=>t&&metric(t.median)&&t.median>0&&metric(t.p95)&&t.p95>=t.median&&
       Number.isInteger(t.overBudget)&&t.overBudget>=0&&t.overBudget<=d.samples))
    throw Error('Choose a valid Copper hybrid report.');
  return d;
}
export function reportSummary(d:LibraryReport){
  const choice=d.decision==='retain'?'Keep current playback':d.decision==='review-demand'?'Review on-demand playback':'Review preloading';
  const row=(t:Timing)=>t.median.toFixed(2)+' / '+t.p95.toFixed(2);
  return choice+'. Roster test across '+d.models.length+(d.models.length===1?' model and ':' models and ')+d.samples+' changes. Median / p95 switch frames in ms. Current '+row(d.current)+', on demand '+row(d.demand)+', preloaded '+row(d.preload)+'. Setup '+d.setupMS.toFixed(1)+' ms, added '+d.extraMiB.toFixed(1)+' MiB. '+(d.reviewReach?'Review live reach. ':'')+'Verify the game revision and device before adoption.';
}
