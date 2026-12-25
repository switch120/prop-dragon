export {namedModels as mentions} from './intent';

const installMessage={pending:'Game installation awaiting approval',approved:'Installing in Godot…',installed:'Installed · Restart the game',
  failed:'Installation needs attention',declined:'Installation declined',reverted:'Previous game files restored'};
type Turn={
  installation?:{status:keyof typeof installMessage;digest:string;plan:{evidence:string}};
  type?:'discuss'|'thread'|'labels'|'feedback';phase:string;topic?:string;target?:string;version?:string;
  assetName:string;question?:string;prompt?:string;step?:string;fromThread?:boolean;data?:{reply:string;links?:string[];run?:string;provider?:string};
  attempts?:{accepted:boolean;safe?:boolean;review?:{decision:string};decision?:string}[];lod?:{at:string;status:string;message?:string;recommendation?:string;analysis?:string;provider?:string};
};
export type Entry={id:string;asset:string;project:string;created:Date;job:Turn};
export function threadTurn({id,created,job,asset}:Entry){
  const review=job.fromThread===true;
  const lod=job.lod;
  const i=job.installation;
  const phase=i?.status==='approved'?'working':lod?.status==='running'?'working':job.phase;
  const result=job.phase!=='done'?undefined:lod?.status==='running'?'The three drafts passed review. I’m benchmarking them in Godot and preparing a recommendation.':
    lod?.status==='failed'?lod.message:lod?.status==='done'?[lod.recommendation,lod.analysis,lod.message].filter(Boolean).join('\n\n'):undefined;
  return {id,at:created.toISOString(),phase,review,provider:lod?.provider??job.data?.provider,run:job.data?.run,links:job.data?.links, target:review?asset:job.target,
    question:review?job.prompt:job.question,
    reply:review?(i?[installMessage[i.status],i.plan.evidence,result].filter(Boolean).join('\n\n'):result||job.step):job.phase==='failed'?'Copper could not answer. Check the provider and allowance.':job.data?.reply};
}
export function notice({id,project,job,asset,created}:Entry){
  if(job.type==='labels'||job.type==='feedback')return null;
  const review=!job.type,thread=job.type==='thread';
  const pending=job.phase!=='done'?0:job.attempts?.filter(a=>a.accepted&&a.safe&&a.review?.decision==='ready'&&!a.decision).length??0;
  const lod=job.lod;
  const i=job.installation;
  const working=i?.status==='approved'||job.phase==='working'||lod?.status==='running';
  const failed=job.phase==='failed'||lod?.status==='failed';
  const message=i?installMessage[i.status]:working?(lod?'Benchmark running':review?'Review in progress':'Thinking…'):
    failed?'Needs attention':job.phase==='cancelled'?'Cancelled':
    review?[lod?'Benchmark ready':'',pending?pending+' awaiting approval':job.step].filter(Boolean).join(' · '):'Reply ready';
  return {id,project,asset,at:lod?.at??created.toISOString(),name:thread?'Project conversation':job.assetName,
    key:[id,job.phase,lod?.at,lod?.status,pending,i?.digest,i?.status].join('/'),message,working,review,thread,
    version:job.version,topic:job.topic,approval:!working&&review&&job.phase==='done'&&(i?i.status==='pending':pending>0)};
}
