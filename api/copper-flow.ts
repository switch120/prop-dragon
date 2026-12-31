// Compact action evidence for an already-scoped set of controller candidates.
// Never evaluate expressions, walk the filesystem or return arbitrary source.
type Event={
  line:number;kind:'guard'|'write'|'return'|'timer'|'playback'|'emit'|'connect'|'input'|'cleanup'|'spawn'|'call'|'await';
  name?:string;op?:string;value?:number|boolean;label?:string;under?:number;
  targetLine?:number;seconds?:number;constantLine?:number;awaited?:boolean
};
type Method={file:string;viaScene?:string;name:string;line:number;events:Event[];endLine?:number;weak?:boolean};
type Limit={truncated:boolean};
const safePath=(s:string)=>s.length<=240&&s.endsWith('.gd')&&!/[\x00-\x1f\x7f\\:]/.test(s)&&s.split('/').every(k=>k&&!k.startsWith('.'));
const numeric=(v:string)=>/^-?(?:\d{1,8}(?:\.\d{0,8})?|\.\d{1,8})$/.test(v)?Number(v):undefined;
const scalar=(v:string)=>v==='false'?false:v==='true'?true:numeric(v);
const weight={guard:1,write:2,return:1,timer:5,playback:6,emit:6,connect:4,input:4,cleanup:4,spawn:4,call:3,await:3};

// Retain only single resource labels at known call sites. The structural
// parser sees empty strings everywhere else, including examples inside logs.
export function structural(raw:string,limit:Limit){
  return raw.replace(/"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*(?:"|(?=\n|$))|'(?:\\.|[^'\\\n])*(?:'|(?=\n|$))|#[^\n]*/g,(s:string,start:number)=>{
    if(s.startsWith('#'))return '';
    if(s.startsWith('"""')||s.startsWith("'''")){
      if(s.length<6||!s.endsWith(s.slice(0,3)))limit.truncated=true;
      return '""'+s.replace(/[^\n]/g,'');
    }
    if(s.length<2||s.at(-1)!==s[0]){limit.truncated=true;return '""';}
    const label=s.slice(1,-1);
    if(/^[A-Za-z_][\w./-]{0,47}$/.test(label)&&
       /\b(?:play|play_backwards|travel|emit_signal|is_action_(?:just_)?(?:pressed|released))\s*\(\s*&?$/.test(raw.slice(Math.max(0,start-64),start)))
      return '"'+label+'"';
    return '""';
  });
}

// Terms are used only to rank identifiers and structural events. Never
// interpolate task text into a pattern or include it in the response.
const common=new Set(('the and for with how from when where who what which that this will would can have has does into after before without then are was about their these they trace check compare actual game scene script file model animation player project change should review exact explain also use using test through each only against show new name names').split(' '));
function words(s:string){
  // Keep short verbs intact and normalize common plural / gerund forms.
  return new Set((s.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().match(/[a-z][a-z0-9]{2,}/g)??[])
    .filter(k=>k.length<=40&&!common.has(k)).map(k=>k.length<5?k:
      k.replace(/ies$/,'y').replace(/(sh|ch|ss|x)es$/,'$1').replace(/([^s])s$/,'$1').replace(/([a-z])\1ing$/,'$1').replace(/ing$/,'')));
}
export class Focus {
  terms:Set<string>;
  scores=new Map<Method,number>();
  relevance=new Map<Event,number>();
  // A specific question narrows the action trace without changing the
  // asset query or the inventory selected by the broader task.
  constructor(task:string,readonly question?:string){
    const terms=words(question?.slice(0,240)??'');
    this.terms=question?terms:words(task.slice(0,1200));
    // Related engine terms are ranking hints only. A match cannot by
    // itself establish that a particular scene or branch runs.
    if(question)for(const group of [
      ['fire','firing','shoot','shot'],['projectile','bullet','missile'],
      ['hit','impact','collision'],['cleanup','free','destroy','remove'],
      ['timeout','expire','timer'],['damage','hurt'],['guard','gate']
    ]){
      const normalized=words(group.join(' '));
      if([...normalized].some(t=>terms.has(t)))for(const term of normalized)terms.add(term);
    }
  }
  matches(text:string){
    let count=0;
    for(const term of words(text))if(this.terms.has(term))count++;
    return count;
  }
}

function scriptMethods(file:string,source:string,limit:Limit,focus?:Focus){
  // Record the receiver as well as the signal. Two separate timers may
  // use the same signal name. Never resolve a target across scripts.
  const connections=new Map<string,number>();
  const callbacks=new Map<Event,string>();
  const lines=structural(source,limit).split(/\r?\n/);
  const declarations=new Map<string,number>(),constants=new Map<string,{line:number;value:number}>();
  const methods:Method[]=[];
  if(lines.length>12000)limit.truncated=true;
  for(let i=0;i<Math.min(lines.length,12000);i++){
    const row=lines[i];
    if(row.length>1536){limit.truncated=true;continue;}
    const name=row.match(/^(?:static\s+)?func\s+([A-Za-z_]\w{0,63})\s*\(/)?.[1];
    if(name){
      if(methods.length>=128){limit.truncated=true;break;}
      declarations.set(name,declarations.has(name)?0:i+1);
      methods.push({file,name,line:i+1,events:[]});
    }
    const c=row.match(/^const\s+(\w{1,64})\s*(?::\s*(?:int|float)?\s*)?=\s*([-\d.]+)\s*$/);
    if(c&&numeric(c[2])!==undefined)constants.set(c[1],{line:i+1,value:+c[2]});
  }
  for(const method of methods){
    const guards:{indent:number;line:number}[]=[];
    const add=(line:number,event:Omit<Event,'line'|'under'>,signal?:string)=>{
      const item={line,under:guards.at(-1)?.line,...event};
      if(method.events.length>=(focus?128:48)){limit.truncated=true;return;}
      method.events.push(item);
      if(focus){
        focus.relevance.set(item,focus.matches(lines[line-1]));
        if(signal)callbacks.set(item,signal);
      }
    };
    const inputs=(s:string,line:number)=>{
      const input=s.match(/\b(is_action_(?:just_)?(?:pressed|released))\s*\(\s*&?"([\w./-]+)"\s*[,)]/);
      if(input)add(line,{kind:'input',name:input[1],label:input[2]});
    };
    // Only direct local calls with a unique target. A same-named method
    // on another instance is not an edge in this script.
    const localCalls=(s:string,line:number)=>{
      for(const call of s.matchAll(/(?<![\w.])(?:self\.)?([A-Za-z_]\w{0,63})\s*\(/g)){
        const targetLine=declarations.get(call[1]);
        if(targetLine&&targetLine!==method.line)add(line,{kind:'call',name:call[1],targetLine});
      }
    };
    for(let i=method.line;i<Math.min(lines.length,12000);i++){
      const raw=lines[i];
      if(!raw.trim())continue;
      if(!/^\s/.test(raw))break;
      if(raw.length>1536){limit.truncated=true;continue;}
      const indent=raw.length-raw.trimStart().length,line=i+1;
      while(guards.length&&guards.at(-1)!.indent>=indent)guards.pop();
      if(focus)method.endLine=i+1;
      let s=raw.trim();
      const branch=s.match(/^(if|elif|else|while)\b([^:]*):(.*)$/);
      if(branch){
        // Condition calls happen in the enclosing scope. Only the body is
        // guarded by this test, including a statement after the colon.
        inputs(branch[2],line);
        localCalls(branch[2],line);
        const match=branch[2].trim().match(/^(?:(not\s+|!)\s*)?([A-Za-z_][\w.]{0,63})(?:\(\))?(?:\s*(==|!=|<=|>=|<|>)\s*([\w.-]+))?$/);
        // One operator cannot faithfully encode a negated comparison.
        const check=match?.[1]&&match[3]?undefined:match;
        add(line,{kind:'guard',name:check?.[2],op:check?.[1]?'not':check?.[3]??branch[1],
          value:check?.[3]?scalar(check[4]):undefined});
        guards.push({indent,line});
        s=branch[3].trim();
      }
      inputs(s,line);
      const assignment=s.match(/^([A-Za-z_][\w.]{0,63})\s*(\+=|-=|\*=|\/=|=(?!=))\s*(.*)$/);
      if(assignment)add(line,{kind:'write',name:assignment[1],op:assignment[2],value:scalar(assignment[3])});
      const ret=s.match(/^return\b(.*)$/);
      if(ret)add(line,{kind:'return',value:scalar(ret[1].trim())});

      const timer=s.match(/(?<![\w.])(?:self\.)?(create_timer|\w{0,50}timer\.start)\s*\(([^,)]*)[,)]/i) ??
        s.match(/\b(create_timer)\s*\(([^,)]*)[,)]/);
      if(timer){
        const arg=timer[2].trim(),c=constants.get(arg);
        add(line,{kind:'timer',name:timer[1],seconds:c?.value??numeric(arg),constantLine:c?.line,awaited:/\bawait\b/.test(s)||undefined},timer[1].replace(/\.start$/,'.timeout'));
      }else if(/^await\s/.test(s))add(line,{kind:'await',name:s.match(/^await\s+([\w.]{1,64})$/)?.[1]});
      const play=s.match(/\b([A-Za-z_]\w{0,47})\.(play|play_backwards|travel|stop|seek)\s*\(\s*(?:&?"([\w./-]+)"\s*[,)])?/);
      if(play)add(line,{kind:play[2]==='stop'&&/timer$/i.test(play[1])?'timer':'playback',name:play[1],op:play[2],label:play[3]});
      const signal=s.match(/(?<![\w.])(?:self\.)?([A-Za-z_]\w{0,47}(?:\.\w{1,48})?)\.emit\s*\(|(?<![\w.])(?:self\.)?emit_signal\s*\(\s*&?"(\w+)"\s*[,)]/);
      if(signal)add(line,{kind:'emit',name:signal[1]??signal[2]},signal[1]??signal[2]);
      const connection=s.match(/(?<![\w.])(?:self\.)?([A-Za-z_]\w{0,47}(?:\.\w{1,48})?)\.connect\s*\(\s*(?:self\.)?(\w{1,64})\s*[,)]/);
      if(connection){
        const [,key,callback]=connection;
        const target=declarations.get(callback)||0;
        add(line,{kind:'connect',name:key.split('.').at(-1),targetLine:target||undefined});
        connections.set(key,connections.has(key)&&connections.get(key)!==target?0:target);
      }
      if(focus){
        // A direct call on a different object is a lead, never a local edge.
        const effect=s.match(/(?<![\w.])([A-Za-z_]\w{0,47})\.([A-Za-z_]\w{0,47})\s*\(/);
        if(effect&&!play&&!signal&&!connection&&!timer&&effect[1]!=='self'&&
            !/^(?:get|is|has|can)(?:_|$)/.test(effect[2])&&focus.matches(effect[0]))
          add(line,{kind:'call',name:effect[1]+'.'+effect[2]});
      }
      const life=s.match(/\b(queue_free|free|remove_child|instantiate|add_child)\s*\(/)?.[1];
      if(life)add(line,{kind:life==='instantiate'||life==='add_child'?'spawn':'cleanup',name:life});
      localCalls(s,line);
    }
    if(focus&&method.endLine){
      const body=lines.slice(method.line,method.endLine).filter(l=>l.length<=1536).join(' ');
      const name=focus.matches(method.name);
      const terms=focus.matches(body);
      focus.scores.set(method,Math.min(3,name)*6+Math.min(8,terms)*3);

    }
  }
  for(const [event,key] of callbacks){
    const target=connections.get(key);
    if(target)event.targetLine=target;
  }
  return methods.filter(m=>declarations.get(m.name)===m.line&&m.events.some(e=>!!focus||weight[e.kind]>=2));
}

function typeScore(m:Method){
  return [...new Set(m.events.map(e=>e.kind))].reduce((n,k)=>n+weight[k],0);
}

// Focused reviews compete for one budget across the index. A weak method
// matches the task but has no verified asset binding. A direct caller or
// callback may be useful even when its name shares no words with the task.
function focusedFlow(methods:Method[],focus:Focus,limit:Limit,bound:Set<string>){
  // Early returns, timers and state transitions often decide whether a
  // visual change also changes gameplay. Preserve their enclosing guards.
  const outcome=(e:Event)=>focus.question&&(
    e.kind==='return'&&e.under!==undefined||e.kind==='cleanup'||e.kind==='timer'||
    e.kind==='emit'||e.kind==='spawn'||e.kind==='write'&&e.under!==undefined
  )?5:0;
  const candidates=methods.map((m,order)=>{
    const terms=focus.scores.get(m)??0;
    // Preserve the controller search order when only adding a warning.
    // An assigned child scene can be the actual owner of the game action.
    const affinity=focus.question
      ? bound.has(m.file)?5:m.viaScene?12:0
      : m.weak?0:2;
    return {m,terms,order,rank:0,score:terms+typeScore(m)/8+affinity+focus.matches(m.file)+
      (focus.question&&m.events.some(outcome)?4:0)};
  });
  const selected:Method[]=[];
  const result={methods:selected,truncated:false,
    limits:'Static leads. Weak methods match the task only. Verify branches, signals and playback in source.'};
  let budget=4096-Buffer.byteLength(JSON.stringify(result))-1;
  const links=new Map<string,Set<number>>();
  const filesUsed=new Map<string,number>();
  let ranked=false;
  while(candidates.length&&selected.length<8&&budget>70){
    // Rejected items do not change any score. Rank at most once per
    // selected slot and pop in the original source order for ties.
    if(!ranked){
      for(const candidate of candidates){
        const {m,terms,score}=candidate;
        const calls=links.get(m.file)?.has(m.line);
        candidate.rank=terms||calls?score+(calls?10:0)-Math.min(3,filesUsed.get(m.file)??0):0;
      }
      candidates.sort((a,b)=>a.rank-b.rank||b.order-a.order);
      // Keep one directly bound action in a question review even when
      // many children have equally named callbacks. Never force a method
      // with no lexical match. Retain the best direct candidate on ties.
      if(focus.question&&selected.length===0){
        const best=candidates.at(-1)!;
        if(best.m.weak){
          let direct=candidates.length-1;
          while(direct>=0&&(candidates[direct].m.weak||candidates[direct].terms<best.terms))direct--;
          if(direct>=0)candidates.push(...candidates.splice(direct,1));
        }
      }
      ranked=true;
    }
    if(candidates.at(-1)!.rank<=0)break;
    const {m}=candidates.pop()!;
    // Prefer the relevant action and its guard to the first nine writes
    // in a long method. Keep output in declaration order.
    const priority=(e:Event)=>(focus.relevance.get(e)??0)*5+weight[e.kind]+outcome(e)+(e.targetLine?4:0);
    const ordered=m.events.slice().sort((a,b)=>priority(b)-priority(a));
    const kept=new Set<Event>();
    const item={...m,events:[] as Event[]};
    let size=1+Buffer.byteLength(JSON.stringify(item));
    const share=Math.min(budget,Math.max(600,Math.floor(budget/Math.max(1,Math.min(8-selected.length,candidates.length+1)))));
    for(const event of ordered){
      if(kept.has(event))continue;
      const guard=event.under?m.events.find(e=>e.kind==='guard'&&e.line===event.under):undefined;
      const pair=guard&&!kept.has(guard)?[guard,event]:[event];
      const cost=pair.reduce((n,e)=>n+1+Buffer.byteLength(JSON.stringify(e)),0);
      if(size+cost>share||kept.size+pair.length>9)continue;
      size+=cost;
      for(const e of pair)kept.add(e);
    }
    if(kept.size<m.events.length)limit.truncated=true;
    if(!kept.size)continue;
    ranked=false;
    item.events=m.events.filter(e=>kept.has(e));
    selected.push(item);
    budget-=size;
    const targets=links.get(m.file)??new Set<number>();
    // A setup method can register many unrelated signal handlers.
    // Follow only matching registrations or an actual static action.
    for(const e of item.events){
      if(e.targetLine&&(e.kind!=='connect'||focus.relevance.get(e)))targets.add(e.targetLine);
    }
    links.set(m.file,targets);
    filesUsed.set(m.file,(filesUsed.get(m.file)??0)+1);
  }
  result.truncated=limit.truncated||candidates.length>0;
  if(selected.length)return result;
}

type Origins={downstream?:Map<string,string>;weak?:Set<string>};
export function integrationFlow(files:Map<string,string>,paths:string[],task?:string,question?:string,origins:Origins={}){
  const {downstream,weak}=origins;
  const request=task&&new Focus(task,question);
  if(question&&(!request||!request.terms.size))return;
  const focus=request&&request.terms.size?request:undefined;
  const limit={truncated:paths.length>12};
  let chars=1024*1024;
  const pool:Method[][]=[];
  const bound=new Set(paths.slice(0,12));
  const order=[...bound];
  if(focus){
    const available:string[]=[];
    let count=0;
    for(const f of files.keys()){
      if(++count>384)break;
      if(!bound.has(f)&&safePath(f))available.push(f);
    }
    const extra=available.map(file=>({file,n:focus.matches(file)+(downstream?.has(file)?30:0)})).sort((a,b)=>b.n-a.n);
    order.push(...extra.map(x=>x.file));
    if(files.size>384)limit.truncated=true;
  }
  const focused:Method[]=[];
  for(const file of order){
    const source=files.get(file);
    if(!safePath(file)||!source||source.includes('\0'))continue;
    if(source.length>chars){limit.truncated=true;continue;}
    chars-=source.length;
    const methods=scriptMethods(file,source,limit,focus);
    if(focus){
      focused.push(...methods);
      if(!bound.has(file)||weak?.has(file)){
        for(const m of methods){
          m.weak=true;
          const via=downstream?.get(file);
          if(via)m.viaScene=via;
        }
        continue;
      }
    }
    // Prefer methods combining signals, guards, timing and visible effects
    // over long routines with many repeated writes.
    const ranked=methods.map(m=>({m,n:typeScore(m)})).sort((a,b)=>b.n-a.n).map(x=>x.m);
    if(ranked.length)pool.push(ranked);
  }
  if(focus){
    const result=focusedFlow(focused,focus,limit,bound);
    if(result)return result;
    // Do not fill a focused review with unrelated methods on a miss.
    if(question)return;
  }
  if(!pool.length)return;
  const result={methods:[] as Method[],truncated:false,
    limits:'Static candidates in source order per method. Check branches, signal receivers, overrides and actual playback in context.'};
  let budget=4096-Buffer.byteLength(JSON.stringify(result))-1;
  // Offer one method per controller before walking more methods. Promote
  // local helper and callback declarations reached from selected methods.
  for(let n=0;n<8&&result.methods.length<8;n++){
    for(const group of pool){
      if(!group.length||result.methods.length>=8)continue;
      const method=group.shift()!;
      const item={...method,events:[] as Event[]};
      let bytes=1+Buffer.byteLength(JSON.stringify(item));
      for(const e of method.events){
        const cost=1+Buffer.byteLength(JSON.stringify(e));
        if(bytes+cost>budget||item.events.length>=9){limit.truncated=true;break;}
        item.events.push(e);
        bytes+=cost;
      }
      if(!item.events.length)continue;
      result.methods.push(item);
      budget-=bytes;
      const linked=new Set(item.events.map(e=>e.targetLine));
      if(linked.size)group.sort((a,b)=>Number(linked.has(b.line))-Number(linked.has(a.line)));
    }
  }
  result.truncated=limit.truncated||pool.some(m=>m.length>0);
  return result;
}

// Secondary users can be absent from the action trace precisely because
// their method names differ from the proposed change. Keep matching local
// to one script, preserving the entire receiver and literal clip. This
// finds potential shared configuration, never proves instance identity.
type Use={method:string;line:number};
type ActionGroup={kind:'timer'|'clip';file:string;receiver:string;clip?:string;uses:Use[]};
type Lifecycle={file:string;line:number;method:string;signal?:string;callback?:string;cleanup?:string};
const privateName=/token|password|secret|credential|api_?key/i;
export function dependencySites(source:string,file:string){
  const groups=new Map<string,ActionGroup>(),lifecycle:Lifecycle[]=[];
  if(!safePath(file)||source.length>512*1024||source.includes('\0')||privateName.test(file))
    return {groups:[],lifecycle};
  const lines=structural(source,{truncated:false}).split(/\r?\n/,12000);
  const declarations=new Set<string>(),duplicate=new Set<string>();
  const signature=/^(?:static\s+)?func\s+([A-Za-z_]\w{0,63})\s*\(([^)]*)\)/;
  for(const raw of lines){
    const method=raw.length<=1536&&raw.match(signature)?.[1];
    if(method){
      if(declarations.has(method))duplicate.add(method);
      declarations.add(method);
    }
  }
  let method='';
  const local=new Set<string>();
  for(const [i,raw] of lines.entries()){
    if(!raw.trim())continue;
    if(!/^\s/.test(raw)){
      local.clear();
      const def=raw.length<=1536?raw.match(signature):null;
      method=def&&!duplicate.has(def[1])&&!privateName.test(def[1])?def[1]:'';
      if(def)for(const parameter of def[2].split(',')){
        const key=parameter.trim().match(/^\w+/)?.[0];
        if(key)local.add(key);
      }
      continue;
    }
    if(!method||raw.length>1536)continue;
    const line=i+1,s=raw.trim();
    const declared=s.match(/^(?:var|const|for)\s+(\w+)/)?.[1];
    if(declared)local.add(declared);
    // Dynamic clip names and partial receiver paths are not stable keys.
    const use=s.match(/(?<![\w.$%/])((?:self\.)?[$%]?[A-Za-z_]\w{0,47}(?:\.\w{1,48}){0,2})\.(?:(start)\s*\(|(?:play|play_backwards|travel)\s*\(\s*&?"([\w./-]{1,48})"\s*[,)])/);
    if(use){
      const receiver=use[1].replace(/^self\./,''),clip=use[3];
      const timer=use[2]==='start'&&/timer$/i.test(receiver);
      const scoped=use[1].startsWith('self.')||!local.has(receiver.split('.')[0]);
      if(scoped&&(timer||clip)&&!privateName.test(receiver+(clip??''))){
        const key=JSON.stringify([receiver,clip]);
        let group=groups.get(key);
        if(!group&&groups.size<128){
          group={kind:timer?'timer':'clip',file,receiver,clip,uses:[]};
          groups.set(key,group);
        }
        if(group&&group.uses.length<4&&!group.uses.some(u=>u.method===method))group.uses.push({method,line});
      }
    }
    if(lifecycle.length>=64)continue;
    const signal=s.match(/(?<![\w.$%/])((?:[a-zA-Z_]\w{0,47}\.){0,2}(?:finished|animation_finished|frame_changed|timeout|body_entered|area_entered))\.connect\s*\(\s*((?:\w{1,48}\.)?\w{1,64})\s*[,)]/) ??
      s.match(/\bawait\s+((?:[a-zA-Z_]\w{0,47}\.){0,2}(?:finished|animation_finished|frame_changed|timeout))\s*$/);
    if(signal&&!privateName.test(signal[1]+(signal[2]??'')))
      lifecycle.push({file,method,line,signal:signal[1],callback:signal[2]});
    const cleanup=s.match(/(?<![\w.$%/])((?:get_tree\(\)\.root\.|(?:[a-zA-Z_]\w{0,47}\.){0,2})(?:remove_child|queue_free|free))\s*\(/);
    if(cleanup&&!privateName.test(cleanup[1]))lifecycle.push({file,method,line,cleanup:cleanup[1]});
  }
  return {groups:[...groups.values()].filter(g=>g.uses.length>=2),lifecycle};
}
