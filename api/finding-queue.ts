import {optimizationSignals} from './asset-checks';

// Studio and the assistant must agree on ordering, stamps and acknowledgement.
type Item={
  kind:string;id:string;name:string;bytes:number;version?:string;mtime:number;
  uses:string[];aliases:string[];runtime?:string[];runtimeWorld?:{nodes:number;script:string};
  facts?:{instances:number;triangles:number};geometryPending?:boolean;
};
export const priorities=['Critical','High','Medium','Low'] as const;
export type Priority=typeof priorities[number];
export const dispositions={
  reviewed:'Reviewed',accepted:'Accepted as-is',rejected:'Optimization rejected',
  measure:'Deferred pending measurement',engineering:'Engineering required',resolved:'Resolved',reopen:'Reopened'
} as const;
export type Disposition=keyof typeof dispositions;
export type Decision={at:number;stamp:string;disposition:Disposition;reason?:string;candidate?:string;source?:string};
export type Choice={priority?:Priority;ack?:string;history?:Decision[]};
export function closed(d:Disposition){
  return d!=='measure'&&d!=='engineering'&&d!=='reopen';
}
export function decisionStatus(choice:Choice|undefined,stamp:string){
  const last=choice?.history?.at(-1);
  if(last)return last.stamp===stamp&&(!closed(last.disposition)||choice?.ack===stamp)?dispositions[last.disposition]:'Reopened';
  return choice?.ack===stamp?'Reviewed':'Open';
}
export type Rule='empty'|'link'|'copies'|'size'|'unknown'|'dense'|'nodes'|'paths'|'world';
export type Finding<A extends Item=Item>={a:A;key:string;rule:Rule;reference:boolean;title:string;evidence:string;tip:string;automatic:Priority;priority:Priority;hits:number;ack:boolean;stamp:string};
// Preserve the existing priority order, preferring the model under review.
export function nextOpenCheck<A extends Item>(current:Finding<A>,items:Finding<A>[]){
  if(!current.ack)return;
  const open=items.filter(f=>!f.ack&&f.key!==current.key);
  return open.find(f=>f.a.id===current.a.id)??open[0];
}
export function urgentCount(items:Finding[]){
  return items.reduce((n,f)=>n+Number(!f.ack&&(f.priority==='Critical'||f.priority==='High')),0);
}
export function findings<A extends Item>(assets:A[],choices:Record<string,Choice>,demo=false,checkLinks=true){
  const list:Finding<A>[]=[];
  if(demo)return list;
  // The badge is live even when the checks page is closed. Index scripts by
  // caller once instead of comparing every model with every script.
  const generators=new Map<string,A[]>();
  for(const script of assets)if(script.kind==='procedural')for(const ref of script.uses){
    const group=generators.get(ref);
    if(group)group.push(script);else generators.set(ref,[script]);
  }
  for(const a of assets){
    const add=(id:Rule,title:string,evidence:string,tip:string,automatic:Priority,hits=1)=>{
      const key=a.id+'-'+id,c=choices[key],stamp=JSON.stringify([a.version??a.mtime,evidence,hits]);
      const priority=c?.priority&&priorities.includes(c.priority)?c.priority:automatic;
      list.push({a,key,rule:id,reference:id==='link',title,evidence,tip,automatic,priority,hits,ack:c?.ack===stamp,stamp});
    };
    if(a.bytes===0&&a.kind!=='procedural'){
      add('empty','Empty file','The file contains zero bytes.','Check the source export or restore a complete copy.','Critical');
      continue;
    }
    if(a.runtimeWorld){
      const w=a.runtimeWorld;
      add('world','Review runtime world placement',w.nodes+' saved '+(w.nodes===1?'node':'nodes')+' in the 3D entry scene. '+w.script+' adds children and appears to build a world at runtime.',
        'If placing props is difficult, try a named Marker3D or a saved scene for one fixed area. Preserve scripted behavior. Measure startup and map switching before baking more.','Low');
    }
    if(checkLinks&&!a.uses.length&&!a.runtimeWorld){
      const possible=a.runtime?.length;
      add('link',possible?'Check runtime link':'No direct link',possible?'Name matches '+a.runtime!.join(', '):'No literal reference or cue sheet entry.',
        'Play the scene and check dynamic loads, UIDs and cue banks. Keep the original until you confirm it is unused.',possible?'Low':'Medium',possible||1);
    }
    if(a.aliases.length)add('copies','Identical files',a.aliases.length+(a.aliases.length===1?' extra copy · ':' extra copies · ')+(a.aliases.length*a.bytes/1048576).toFixed(1)+' MiB',
      'Compare import settings and redirect callers before consolidating.',a.bytes*a.aliases.length>32*1048576?'High':'Medium',a.aliases.length);
    for(const row of optimizationSignals(a))add(row.rule,row.title,row.evidence,row.tip,row.priority,row.hits);
    if(a.kind!=='model')continue;
    if(!a.facts&&!a.geometryPending)add('unknown','Geometry unavailable','Could not read GLB mesh metadata.','Check the export and embedded resources.','Medium');
    const tokens=a.name.toLowerCase().split(/\W+/).filter(w=>w.length>=4&&!['model','mesh','main','base','test','scene'].includes(w));
    if(!tokens.length||!generators.size||!a.uses.length)continue;
    const candidates=new Set(a.uses.flatMap(ref=>generators.get(ref)??[]));
    const related=[...candidates].filter(g=>tokens.some(word=>g.name.toLowerCase().split(/\W+/).includes(word)));
    if(related.length)add('paths','Possible parallel geometry',related.map(g=>g.name).join(', ')+' shares a caller and name.',
      'Compare procedural and authored versions. Check whether both actually run. Consider baking static geometry.','Medium',related.length);
  }
  // A possible reference is weaker evidence than a measured issue at the
  // same priority. Never let a large cue library displace an urgent override.
  return list.sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||
    Number(a.reference)-Number(b.reference)||b.hits-a.hits||b.a.bytes-a.a.bytes||a.key.localeCompare(b.key));
}
