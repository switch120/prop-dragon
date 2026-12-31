// Build one reading plan per review from the existing in-memory index.
// Do not expose source text or accept paths to read from the caller.
import {dependencySites,Focus,structural} from './copper-flow';
import type {controllerIndex} from './copper-links';

type Lead={file:string;viaScene?:string;line:number;endLine?:number;name:string;weak?:boolean;
  events?:(string|{line:number;under?:number})[]};
type Evidence={
  path:string;selectedPath?:string;aliases?:string[];scripts?:string[];direct?:string[];
  controllers?:{file:string;binding?:{weak?:boolean;via?:string[]}}[];
  flow?:{methods:Lead[]};
};

// One small cross-asset summary. Do not duplicate scans for shared owners,
// or infer connections between scripts from matching member names alone.
export function dependencyChecks(files:Map<string,string>,trace:ReturnType<typeof controllerIndex>,
    items:Evidence[],task:string,budget:number,question?:string){
  if(budget<300)return;
  const roots=new Set<string>(),methods=new Map<string,Set<string>>();
  // A containing scene can itself be reused. Its other children are
  // siblings, not dependencies of the selected asset.
  const resources=new Set<string>(),owners=new Set<string>();
  const focus=new Focus(task,question),change=new Focus(task);
  const score=(s:string)=>change.matches(s)+focus.matches(s);
  const add=(file:string)=>{if(safePath(file)&&files.has(file))roots.add(file);};
  for(const item of items){
    const target=item.selectedPath??item.path;
    roots.add(target);
    resources.add(target);
    owners.add(target);
    for(const path of item.scripts??[]){
      add(path);
      if(roots.has(path))owners.add(path);
    }
    const weak=new Set(item.controllers?.filter(c=>c.binding?.weak).map(c=>c.file));
    if(!item.aliases?.length)for(const path of item.direct??[])if(!weak.has(path)){
      add(path);
      if(roots.has(path)&&path.endsWith('.tscn'))resources.add(path);
    }
    for(const controller of item.controllers??[]){
      if(!controller.binding||controller.binding.weak)continue;
      add(controller.file);
      for(const path of controller.binding.via??[])add(path);
    }
    for(const m of item.flow?.methods??[]){
      if(!safePath(m.file))continue;
      if(!m.weak&&!weak.has(m.file))add(m.file);
      const names=methods.get(m.file)??new Set<string>();
      names.add(m.name);
      methods.set(m.file,names);
    }
  }
  const rows:{rank:number;item:object}[]=[];
  // A controller may also own unrelated effects. A ranked method alone
  // does not establish that a deletion belongs to the requested change.
  const lifecycleQuestion=!!question&&/\b(?:clean(?:up)?|free|finish(?:ed)?|despawn|destroy|remov(?:al|e)|leak|loop(?:ing)?|reset|disappear|persist|timeout)\b/i.test(question);
  const sensitive=/token|password|secret|credential|api_?key/i;
  for(const entry of trace.shared(resources,owners)){
    if(entry.wraps&&sensitive.test(entry.wraps.asset))continue;
    if(sensitive.test(entry.resource)||entry.uses.some(u=>!safePath(u.file)||sensitive.test(u.file)))continue;
    rows.push({rank:6+score(entry.resource),item:{kind:'resource',...entry}});
  }
  const scripts=[...new Set([...methods.keys(),...roots])].filter(f=>f.endsWith('.gd'));
  let remaining=1024*1024;
  for(const file of scripts.slice(0,16)){
    const text=files.get(file);
    if(!text||text.length>remaining)continue;
    remaining-=text.length;
    const names=methods.get(file);
    const weak=!roots.has(file)||undefined;
    const {groups,lifecycle}=dependencySites(text,file);
    for(const group of groups){
      const selected=group.uses.some(u=>names?.has(u.method));
      if(weak&&!selected)continue;
      const rank=score([group.receiver,group.clip,...group.uses.map(u=>u.method)].join(' '));
      if(selected||rank)rows.push({rank:8+rank,item:{...group,weak}});
    }
    for(const site of lifecycle){
      const selected=names?.has(site.method);
      const rank=score([site.method,site.signal,site.callback,site.cleanup].join(' '));
      if(rank&&(selected||!weak)||selected&&!weak&&lifecycleQuestion)
        rows.push({rank:rank+(selected?2:0)+(site.signal?2:0),item:{kind:'lifecycle',...site,weak}});
    }
  }
  const result={items:[] as object[],partial:true,
    limits:'Static leads. Check other users before changing a shared file or timer. Confirm receiver identity and cleanup in source.'};
  let bytes=Buffer.byteLength(JSON.stringify(result));
  for(const {item} of rows.sort((a,b)=>b.rank-a.rank)){
    const size=Buffer.byteLength(JSON.stringify(item))+1;
    if(bytes+size>Math.min(budget,1400))continue;
    result.items.push(item);
    bytes+=size;
    if(result.items.length===6)break;
  }
  if(result.items.length)return result;
}
type Anchor={start:number;end:number;score:number;name:string};
type Window={offset:number;limit:number};
type RecordEntry={file:string;weak?:boolean;read:Window[];at:string[]};

function safePath(path:string){
  return path.length<=240&&/\.(?:gd|tscn|tres)$/.test(path)&&
    path.split('/').every(p=>/^[\p{L}\p{N}_@+ -][\p{L}\p{N}_.@+ -]*$/u.test(p));
}

// Keep nearby checks together, including a small amount of guard context.
// Widely separated regions stay distinct to avoid suggesting entire huge files.
function windows(anchors:Anchor[],length:number){
  if(length<=300)return [{offset:1,limit:length}];
  const parts=anchors.map(a=>({start:Math.max(1,a.start-4),end:Math.min(length,a.start+155,a.end+6),score:a.score}))
    .sort((a,b)=>a.start-b.start);
  const merged:typeof parts=[];
  for(const row of parts){
    const last=merged.at(-1);
    if(last&&row.start<=last.end+32&&Math.max(last.end,row.end)-last.start<240){
      last.end=Math.max(last.end,row.end);
      last.score+=row.score;
    }else if(last&&row.start<=last.end){
      // Never recommend the same line twice.
      if(row.end>last.end)merged.push({...row,start:last.end+1});
    }else merged.push(row);
  }
  return merged.sort((a,b)=>b.score-a.score).slice(0,2).sort((a,b)=>a.start-b.start)
    .map(w=>({offset:w.start,limit:w.end-w.start+1}));
}

export function verification(files:Map<string,string>,items:Evidence[],task?:string,budget=2000,question?:string){
  if(!task||!items.length||budget<400)return;
  const focus=new Focus(task,question);
  if(question&&!focus.terms.size)return;
  const related=new Set<string>(),seeds=new Map<string,Map<number,Anchor>>();
  const aliases=items.some(i=>i.aliases?.length);
  function seed(file:string,line:number,a:Anchor){
    let hits=seeds.get(file);
    if(!hits){hits=new Map();seeds.set(file,hits);}
    if(hits.size>=256||/token|password|secret|credential|api_?key/i.test(a.name))return;
    const prev=hits.get(line);
    if(!prev||prev.score<a.score)hits.set(line,a);
  }
  const targets=new Set<string>(),linked=new Set<string>();
  for(const item of items){
    if(item.path.endsWith('.tscn')){related.add(item.path);targets.add(item.path);}
    for(const script of item.scripts??[])related.add(script);
    const weak=new Set(item.controllers?.filter(c=>c.binding?.weak).map(c=>c.file));
    if(!item.aliases?.length)for(const path of item.direct??[])if(!weak.has(path))related.add(path);
    for(const c of item.controllers??[]){
      if(c.binding)linked.add(c.file);
      if(c.binding&&!c.binding.weak)related.add(c.file);
      if(c.binding&&!c.binding.weak)for(const path of c.binding.via??[])related.add(path);
    }
    for(const [rank,m] of (item.flow?.methods??[]).entries()){
      if(m.viaScene)linked.add(m.file);
      if(!m.weak&&!weak.has(m.file))related.add(m.file);
      const score=question?Math.max(6,24-rank*2):6+focus.matches(m.name)*3;
      seed(m.file,m.line,{start:m.line,end:m.endLine??m.line,score,name:m.name});
      // A long method's matching branch may lie outside the declaration
      // window. Keep its guard with the action where the size cap permits.
      if(question)for(const event of m.events??[]){
        const line=typeof event==='string'?Number(event.split(' ',1)[0]):event.line;
        if(!Number.isInteger(line)||line<=m.line+155)continue;
        const guard=typeof event==='string'?Number(event.match(/\bguard@(\d+)\b/)?.[1]):event.under;
        const start=guard&&guard>=m.line&&line-guard<148?guard:line;
        seed(m.file,line,{start,end:line+4,score,name:''});
      }
    }
  }
  // A supplemental match is a discovery lead only. Do not mix controllers
  // for identical GLBs which the game may treat differently by path.
  const scope=[...files.keys()].slice(0,384).filter(f=>safePath(f)&&(!aliases||related.has(f)||seeds.has(f)));
  const priority=(file:string)=>Number(seeds.has(file))*30+Number(related.has(file))*10+focus.matches(file);
  scope.sort((a,b)=>priority(b)-priority(a));
  const ranked:{score:number;entry:RecordEntry}[]=[];
  let remaining=2*1024*1024;
  const limit={truncated:false};
  for(const file of scope){
    const text=files.get(file)!;
    if(!text)continue;
    if(text.length>remaining){limit.truncated=true;continue;}
    remaining-=text.length;
    if(text.includes('\0'))continue;
    const script=file.endsWith('.gd');
    const lines=structural(text,limit).split(/\r?\n/,12001);
    if(lines.length>12000){lines.pop();limit.truncated=true;}
    const base=file.split('/').at(-1)!;
    const filename=focus.matches(base);
    const stem=base.slice(0,base.lastIndexOf('.')).toLowerCase().replace(/[_-]/g,' ');
    const request=(question??task).toLowerCase();
    const named=request.includes(base.toLowerCase())||(filename>=2&&request.includes(stem));
    const inFlow=seeds.has(file);
    for(const [i,line] of lines.entries()){
      if(!line||line.length>1024)continue;
      // Names of declarations, never comments, free-form strings or values.
      const name=(script?
        /^(?:(?:static|class_name)\s+)?(?:func|signal|const|var|enum)\s+([a-zA-Z_]\w{0,63})\b/.exec(line):
        /^([a-zA-Z_]\w{0,63})\s*=/.exec(line))?.[1];
      if(!name)continue;
      const hits=focus.matches(name);
      if(!hits)continue;
      seed(file,i+1,{start:i+1,end:i+(line.includes('func ')?28:4),score:(script?3:2)*hits,name});
    }
    const anchors=[...(seeds.get(file)?.values()??[])].sort((a,b)=>b.score-a.score||a.start-b.start);
    // A generic property name like "size" should not direct the user to
    // an unrelated scene. A named file can still be useful without methods.
    if(question&&!inFlow&&!named&&(!script||!related.has(file)||!anchors.length))continue;
    if(!inFlow&&!named&&!related.has(file)&&(!filename||!script))continue;
    if(!anchors.length&&!named&&!(filename&&related.has(file)))continue;
    if(!anchors.length)anchors.push({start:1,end:64,score:1,name:''});
    const read=windows(anchors.slice(0,12),lines.length);
    const at=anchors.filter(a=>a.name&&read.some(w=>a.start>=w.offset&&a.start<w.offset+w.limit))
      .slice(0,5).sort((a,b)=>a.start-b.start).map(a=>a.name+'@'+a.start);
    // Several small helpers in a single file must not displace the
    // highest-ranked gameplay method in another file.
    const score=question?anchors[0].score*4+(named?8:0)+(related.has(file)?2:0):
      anchors.slice(0,4).reduce((n,a)=>n+a.score,0)+Math.min(3,filename)*5+
      (related.has(file)?12:0)+(named?24:0)+(targets.has(file)?8:0)+(inFlow?8:0);
    ranked.push({score,entry:{file,weak:!related.has(file)||undefined,read,at}});
  }
  const plan={files:[] as RecordEntry[],partial:true,
    ...(question?{focus:'gameplay'}:{}),
    use:question?'Read the smallest needed range. Verify the guard, state change and failure path separately from playback. Weak links need confirmation. Offsets start at 1.':'Ranked leads, not a checklist. Reuse confirmed facts. Read only needed windows (1-based) before searching. Weak matches need a binding check.'};
  let bytes=Buffer.byteLength(JSON.stringify(plan));
  for(const {entry} of ranked.sort((a,b)=>b.score-a.score||a.entry.file.localeCompare(b.entry.file,'en'))){
    const size=Buffer.byteLength(JSON.stringify(entry))+1;
    if(bytes+size>Math.min(2000,budget))continue;
    plan.files.push(entry);bytes+=size;
    if(plan.files.length===(question?3:7))break;
  }
  // Preserve the shortlist and put a known owner before purely lexical
  // suggestions. A referenced scene stays weak until the host verifies it.
  if(question){
    const confidence=(e:RecordEntry)=>!e.weak?2:linked.has(e.file)?1:0;
    plan.files.sort((a,b)=>confidence(b)-confidence(a));
  }
  if(plan.files.length)return plan;
}
