// Reverse references within the caller's version-checked snapshot. No file
// lookups, script evaluation or arbitrary script text in the returned graph.
import {codeLines} from './copper-evidence';

type Kind='script'|'ancestor'|'resource'|'connection'|'nodePath'|'uniqueName'|'load'|'literal'|'classCall'|'autoloadCall';
type Link={file:string;kind:Kind;at:string;line:number;weak?:boolean};
type Candidate=Link & {via:string[]};
type Node={name:string;path:string;script?:Link;unique?:boolean;instance?:string;refs:Map<string,number>};
type Scene={file:string;nodes:Map<string,Node>;relations:{from:string;to:string;kind:'connection'|'nodePath';line:number}[]};
type Caller={file:string;line:number;symbol:string;member:string};
type Script={name?:string;members:Set<string>;unique:Set<string>;paths:Map<string,number>};
type Edge={file:string;node?:Node;line:number;literal?:boolean};

const safe=(path:string)=>path.length<=240 && !/[\x00-\x1f\x7f\\:]/.test(path)
  && path.split('/').every(s=>s && !s.startsWith('.'));
const fold=(s:string)=>s.toLowerCase().replaceAll('_','');
function relative(parent:string,value:string){
  if(value.startsWith('/')||value.includes('\\'))return;
  const parts=parent.split('/').slice(0,-1);
  for(const piece of value.split('/')){
    if(piece==='..'){if(!parts.length)return;parts.pop();}
    else if(piece!=='.')parts.push(piece);
  }
  return parts.join('/');
}

// The ext_resource table only declares possible dependencies. Walk actual
// assignments per node, keeping the script attachment separate from metadata.
function scene(file:string,text:string){
  const parsed:Scene={file,nodes:new Map(),relations:[]};
  const ext=new Map<string,string>(),ambiguous=new Set<string>();
  let current:Node|undefined;
  const attr=(s:string,k:string)=>s.match(new RegExp('\\s'+k+'="([^"]{1,240})"'))?.[1];
  const lines=text.split(/\r?\n/,20000);
  for(let i=0;i<lines.length;i++){
    const s=lines[i].trim(),line=i+1;
    if(s.startsWith('['))current=undefined;
    if(!s||s.length>4096||s.startsWith(';')||s.startsWith('#'))continue;
    if(s.startsWith('[ext_resource ')){
      // Legacy text resources use unquoted positive decimal IDs. Match
      // whole tokens only so e.g. 1a or 1.5 can never resolve as 1.
      const numericId=()=>s.replace(/"(?:\\.|[^"\\])*"|[;#].*/g,'').match(/\sid=([1-9]\d{0,8})(?=\s|\])/)?.[1];
      const id=attr(s,'id')??numericId(),v=attr(s,'path');
      if(!id||!v)continue;
      const path=v.startsWith('res://')?v.slice(6):relative(file,v);
      if(ext.has(id))ambiguous.add(id);
      if(path && safe(path))ext.set(id,path);
      continue;
    }
    if(s.startsWith('[connection ')){
      const from=attr(s,'from'),to=attr(s,'to');
      if(from&&to&&parsed.relations.length<256)
        parsed.relations.push({from:from==='.'?'':from,to:to==='.'?'':to,kind:'connection',line});
      continue;
    }
    if(s.startsWith('[node ')||s==='[resource]'){
      if(parsed.nodes.size>=1024)break;
      const name=attr(s,'name')??'',parent=attr(s,'parent');
      if((parent&&!name)||name.includes('/')||parent?.includes('..'))continue;
      const path=!parent?'':parent==='.'?name:parent+'/'+name;
      if(parsed.nodes.has(path))continue;
      current={name,path,refs:new Map()};
      parsed.nodes.set(path,current);
    }
    if(!current)continue;
    if(s==='unique_name_in_owner = true')current.unique=true;
    const pointer=s.match(/^\w+\s*=\s*NodePath\("([^"]{1,240})"\)/);
    if(pointer&&parsed.relations.length<256){
      const to=relative(current.path?current.path+'/_':'_',pointer[1]);
      if(to!==undefined)parsed.relations.push({from:current.path,to,kind:'nodePath',line});
    }
    const script=s.match(/^script\s*=\s*ExtResource\(\s*(?:"([^"]{1,100})"|([1-9]\d{0,8}))\s*\)\s*(?:;.*)?$/);
    if(script){
      const id=script[1]??script[2],path=ext.get(id);
      if(path?.endsWith('.gd')&&!ambiguous.has(id))
        current.script={kind:file.endsWith('.tres')?'resource':'script',file:path,at:file,line};
      continue;
    }
    // Ignore incidental mentions inside quoted examples and comments.
    if(!s.startsWith('[node ')&&!/^[\w/:.]+\s*=/.test(s))continue;
    for(const m of s.matchAll(/\bExtResource\(\s*(?:"([^"]{1,100})"|([1-9]\d{0,8}))\s*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[;#].*/g)){
      const id=m[1]??m[2];
      if(!id||ambiguous.has(id))continue;
      const path=ext.get(id);
      if(path&&/\.(glb|tres|tscn)$/.test(path)&&current.refs.size<128&&!current.refs.has(path)){
        current.refs.set(path,line);
        if(s.startsWith('[node ')&&/\sinstance\s*=\s*$/.test(s.slice(0,m.index)))current.instance=path;
      }
    }
  }
  return parsed;
}

function script(file:string,text:string,refer:(key:string,edge:Edge)=>void,calls:Caller[]){
  const parsed:Script={members:new Set(),unique:new Set(),paths:new Map()};
  const lines=codeLines(text);
  // Bind only a complete file-scope string constant. Require every other
  // occurrence to be a bare load/preload argument. A shadowing parameter,
  // a second declaration or any unsupported usage keeps the path weak.
  const constants=new Map<string,{path:string;line:number;loads:number[]}>();
  if(lines.length<=20000&&lines.every(s=>s.length<=4096)){
    for(const [i,s] of lines.entries()){
      const m=s.match(/^const\s+([A-Za-z_]\w{0,63})\s*(?::\s*(?:String\s*)?)?=\s*(["'])res:\/\/([^"'\\]{1,240})\2\s*;?\s*$/);
      if(m&&/\.(glb|tscn|tres)$/.test(m[3])&&safe(m[3]))constants.set(m[1],{path:m[3],line:i+1,loads:[]});
      if(constants.size>=128)break;
    }
  }
  for(let i=0;i<Math.min(lines.length,20000);i++){
    const s=lines[i],line=i+1;
    if(!s||s.length>4096)continue;
    const code=s.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,(token:string,start:number)=>{
      const value=token.slice(1,-1);
      if(value.length<=246&&/\.(?:gd|glb|tscn|tres)$/.test(value)){
        const before=s.slice(Math.max(0,start-64),start);
        const load=/\b(?:preload|load)\s*\(\s*$/.test(before);
        // A bare log message or example is not a data binding. Retain
        // assignments and dictionary values as weaker path references.
        if(!load&&!/(?:[:=,\[]|\breturn)\s*$/.test(before))return '""';
        const path=value.startsWith('res://')?value.slice(6):load&&relative(file,value);
        if(path&&safe(path))refer(path,{file,line,literal:!load});
      }
      return '""';
    });
    // Unmatched strings or a user-defined loader make resolution unsafe.
    if(constants.size&&(/["']/.test(code.replace(/""/g,''))||
       /\b(?:func|var|const|for)\s+(?:preload|load)\b|\bfunc\b[^(]*\([^)]*\b(?:preload|load)\b/.test(code)))
      constants.clear();
    if(constants.size){
      for(const token of code.matchAll(/\b[A-Za-z_]\w*\b/g)){
        const key=token[0],binding=constants.get(key);
        if(!binding||binding.line===line)continue;
        const start=token.index,before=code.slice(Math.max(0,start-64),start);
        if(/(?:^|[=(:,]\s*|\breturn\s+)(?:preload|load)\s*\(\s*$/.test(before.trimStart())&&
           /^\s*\)/.test(code.slice(start+key.length))){
          if(binding.loads.length<16)binding.loads.push(line);
        }else constants.delete(key);
      }
    }
    const name=code.match(/^class_name\s+(\w{1,80})\b/);
    if(name)parsed.name=name[1];
    const member=code.match(/^(?:static\s+)?func\s+(\w{1,80})\s*\(/);
    if(member&&parsed.members.size<512)parsed.members.add(member[1]);
    for(const m of code.matchAll(/%([A-Za-z_]\w{0,79})/g))if(parsed.unique.size<32)parsed.unique.add(m[1]);
    for(const m of code.matchAll(/\$([A-Za-z_]\w*(?:\/[A-Za-z_]\w*)*)/g)){
      if(parsed.paths.size>=64||m[1].length>240)continue;
      if(!parsed.paths.has(m[1]))parsed.paths.set(m[1],line);
    }
    for(const m of code.matchAll(/(?<![\w.])([A-Z]\w{0,79})\.(\w{1,80})\s*\(/g)){
      if(calls.length>=8192)break;
      calls.push({file,line,symbol:m[1],member:m[2]});
    }
  }
  for(const {path,loads} of constants.values())for(const line of loads)refer(path,{file,line});
  return parsed;
}

export function controllerIndex(files:Map<string,string>){
  const scenes=new Map<string,Scene>(),scripts=new Map<string,Script>();
  const reverse=new Map<string,Edge[]>(),calls:Caller[]=[];
  const classes=new Map<string,string>(),autoloads=new Map<string,string>();
  function register(table:Map<string,string>,key:string,path:string){
    table.set(key,table.has(key)?'':path); // Duplicate names are ambiguous.
  }
  let remaining=8*1024*1024,edges=0;
  // Forward references are candidates for gameplay questions only. Do not
  // change which controllers own an asset when tracing references backward.
  const forward=new Map<string,Set<string>>();
  function remember(from:string,to:string){
    if(!to.endsWith('.tscn')||!safe(to)||!files.has(to))return;
    const targets=forward.get(from)??new Set<string>();
    if(targets.size<24)targets.add(to);
    forward.set(from,targets);
  }
  function refer(key:string,edge:Edge){
    if(edges>=16384)return;
    const list=reverse.get(key)??[];
    if(list.length>=256)return;
    list.push(edge);reverse.set(key,list);edges++;
    remember(edge.file,key);
  }
  for(const [path,text] of files){
    if(!safe(path)||!text||text.length>2*1024*1024||text.includes('\0'))continue;
    if(scenes.size+scripts.size>=1024||remaining<text.length)break;
    remaining-=text.length;
    if(path.endsWith('.gd')){
      const info=script(path,text,refer,calls);
      scripts.set(path,info);
      if(info.name)register(classes,info.name,path);
      const key=path.match(/(?:^|\/)autoloads?\/(\w+)\.gd$/i)?.[1];
      if(key)register(autoloads,fold(key),path);
    }else if(/\.(tscn|tres)$/.test(path)){
      const data=scene(path,text);
      scenes.set(path,data);
      // Literal exported scene paths can replace a component default.
      for(const m of text.matchAll(/^[ \t]*\w{1,96}[ \t]*=[ \t]*"res:\/\/([^"\r\n]{1,240}\.tscn)"[ \t]*(?:;[^\n]*)?\r?$/gm))
        remember(path,m[1]);
      for(const node of data.nodes.values())for(const [target,line] of node.refs)refer(target,{file:path,node,line});
    }
  }

  // Without project.godot an autoload is only a name-based hypothesis.
  // Require a matching *declared* method even for class_name references.
  const callers=new Map<string,Link[]>();
  for(const {file,line,symbol,member} of calls){
    const exact=classes.has(symbol),target=exact?classes.get(symbol):autoloads.get(fold(symbol));
    if(!target||target===file||!scripts.get(target)?.members.has(member))continue;
    const list=callers.get(target)??[];
    if(list.length<32&&!list.some(l=>l.file===file))
      list.push({file,line,at:file,kind:exact?'classCall':'autoloadCall',weak:true});
    callers.set(target,list);
  }

  function downstream(owners:string[]){
    const result=new Map<string,string>();
    for(const owner of owners.slice(0,16))for(const target of forward.get(owner)??[]){
      const scene=scenes.get(target);
      if(!scene)continue;
      for(const node of scene.nodes.values()){
        const file=node.script?.file;
        if(file&&scripts.has(file)&&!result.has(file)&&!owners.includes(file))result.set(file,target);
        if(result.size===16)return result;
      }
    }
    return result;
  }

  const trace=(targets:string[])=>{
    const roots=new Set(targets.slice(0,64).filter(safe));
    const matches=new Map<string,Candidate>();
    const queue=[...roots].map(file=>({file,via:[] as string[]}));
    const seen=new Set<string>();
    function record(link:Link|undefined,via:string[]){
      if(!link||!scripts.has(link.file)||via.includes(link.file)||via.length>5)return;
      const prior=matches.get(link.file);
      if(prior&&(!prior.weak||link.weak))return;
      if(matches.size<64)matches.set(link.file,{...link,via});
    }
    // A single owner node may have many asset properties. An ancestor script
    // is only a candidate for one unambiguous branch, never the whole level.
    function owner(data:Scene,node:Node,via:string[]){
      if(node.script)record(node.script,via);
      else if(node.path){
        let path=node.path;
        for(let n=0;n<16 && path;n++){
          path=path.slice(0,Math.max(0,path.lastIndexOf('/')));
          const parent=data.nodes.get(path)?.script;
          if(!parent)continue;
          // A literal $Child or $Child/Socket selects one branch even
          // when several instances share the same ancestor controller.
          const relativePath=node.path.slice(path?path.length+1:0);
          const named=[...(scripts.get(parent.file)?.paths??[])].find(([p])=>p===relativePath||p.startsWith(relativePath+'/'));
          if(named){
            record({...parent,at:parent.file,line:named[1],kind:'nodePath',weak:true},via);
            break;
          }
          const others=[...data.nodes.values()].some(x=>x!==node&&(!path||x.path.startsWith(path+'/'))&&
            [...x.refs.keys()].some(ref=>/\.(glb|tscn)$/.test(ref)&&!roots.has(ref)));
          if(!others)record({...parent,kind:'ancestor',weak:true},via);
          break;
        }
      }
      for(const {from,to,line,kind} of data.relations){
        if(from!==node.path&&to!==node.path)continue;
        const related=data.nodes.get(from===node.path?to:from)?.script;
        if(related)record({...related,line,kind,weak:true},via);
      }
    }
    let budget=512;
    for(const entry of queue){
      const {file}=entry;
      if(seen.has(file))continue;
      seen.add(file);
      const via=[...entry.via,file];
      const attached=scenes.get(file)?.nodes.get('')?.script;
      if(roots.has(file))record(attached,via);
      if(via.length>=5)continue;
      for(const e of reverse.get(file)??[]){
        if(--budget<0)break;
        if(via.includes(e.file))continue;
        if(!e.node){
          record({file:e.file,at:e.file,line:e.line,kind:e.literal?'literal':'load',weak:e.literal||undefined},via);
          continue;
        }
        const data=scenes.get(e.file)!;
        const chain=[...via,e.file];
        owner(data,e.node,chain);
        const names=attached&&scripts.get(attached.file)?.unique;
        if(names?.size)for(const sibling of data.nodes.values()){
          if(sibling.unique&&sibling.script&&names.has(sibling.name))
            record({...sibling.script,kind:'uniqueName',weak:true},chain);
        }
        if(!seen.has(e.file))queue.push({file:e.file,via});
      }
    }
    // One level of explicit script loaders and statically named callers.
    for(const link of [...matches.values()]){
      const via=[...link.via,link.file];
      for(const e of reverse.get(link.file)??[])if(!e.node&&!e.literal)
        record({file:e.file,at:e.file,line:e.line,kind:'load',weak:true},via);
      for(const caller of callers.get(link.file)??[])record(caller,via);
    }
    return [...matches.values()].sort((a,b)=>Number(!!a.weak)-Number(!!b.weak)||a.via.length-b.via.length).slice(0,8);
  };
  // A shared file can be changed for multiple consumers, even when each
  // instantiates a separate object. Exclude loose string literals, unused
  // declarations and assets which are only mentioned by unrelated scenes.
  function shared(roots:Set<string>,owners=roots){
    type Wrap={asset:string;line:number};
    const result:{resource:string;wraps?:Wrap;uses:{file:string;line:number}[]}[]=[];
    // One wrapper level only. A child node or an unrelated property on
    // the root does not make the entire scene an instance of the model.
    const wrappers=new Map<string,Wrap>();
    for(const [file,scene] of scenes){
      const node=scene.nodes.get(''),asset=node?.instance;
      const line=asset&&node?.refs.get(asset);
      if(file.endsWith('.tscn')&&line&&asset?.endsWith('.glb')&&roots.has(asset))
        wrappers.set(file,{asset,line});
    }
    for(const [resource,edges] of reverse){
      if(edges.length<2||!/\.(glb|tscn|tres)$/.test(resource))continue;
      const wraps=wrappers.get(resource),direct=roots.has(resource)||!!wraps;
      if(!direct&&!files.has(resource))continue;
      const edgesUsed=edges.filter(e=>!e.literal&&e.file!==resource);
      const inside=edgesUsed.filter(e=>owners.has(e.file));
      if(!direct&&!inside.length)continue;
      const uses:{file:string;line:number}[]=[];
      const preferred=direct?edgesUsed:[inside[0],...edgesUsed];
      for(const {file,line} of preferred){
        if(uses.some(u=>u.file===file&&u.line===line))continue;
        uses.push({file,line});
        if(uses.length===4)break;
      }
      if(uses.length>=2)result.push(wraps?{resource,wraps,uses}:{resource,uses});
    }
    const priority=(entry:typeof result[number])=>entry.wraps?2:roots.has(entry.resource)?1:0;
    return result.sort((a,b)=>priority(b)-priority(a)).slice(0,4);
  }
  return Object.assign(trace,{downstream,shared});
}

export function traceControllers(files:Map<string,string>,targets:string[]){
  return controllerIndex(files)(targets);
}
