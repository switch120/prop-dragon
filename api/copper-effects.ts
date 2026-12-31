// Bounded source hints only. Never evaluate project expressions or return a script body.
type Point=[number,number,number];
type Pair={node:string;face:string;x:number[];y:number;z:number};
type Loop={name:string;indent:number;values:number[]};
type ChildLoop={name:string;indent:number;parent:string;guard?:{type:string;indent:number}};
type Placement={file:string;line:number;method:string;type:string;variable:string;
  parent?:string;positions?:Point[];scale?:Point;localCoords?:boolean};

function number(text:string){
  return /^[+-]?(?:\d{1,9}(?:\.\d{0,10})?|\.\d{1,10})$/.test(text)?Number(text):undefined;
}
function vectors(text:string,loop?:Loop):Point[]|undefined{
  const args=/^Vector3\s*\(([^()]{1,120})\)$/.exec(text)?.[1].split(',').map(s=>s.trim());
  if(!args||args.length!==3)return;
  const y=number(args[1]),z=number(args[2]);
  if(y===undefined||z===undefined)return;
  const xs=loop&&args[0]===loop.name?loop.values:[number(args[0])];
  if(xs.includes(undefined))return;
  return xs.map(x=>[x!,y,z]);
}

// Only comparisons with a numeric constant, or a short state label, are publishable.
function activation(value:string){
  if(value==='true'||value==='false')return value==='true';
  const terms=value.split(/\s+and\s+/);
  if(terms.length>4)return;
  const all=[];
  for(const term of terms){
    const test=term.match(/^([a-zA-Z_]\w{0,39})\s*(>=|<=|==|!=|>|<)\s*(\S+)$/);
    if(!test)return;
    const [,field,op,rhs]=test;
    const state=/^(?:\w+_)?(?:mode|phase|state)$/i.test(field)&&['==','!='].includes(op)
      ?rhs.match(/^(["'])([a-zA-Z_]\w{0,23})\1$/)?.[2]:undefined;
    const observed=state??number(rhs);
    if(observed===undefined)return;
    all.push({field,op,value:observed});
  }
  return {all};
}

// A literal offset, proportional term and conditional offset are common on mesh axes.
function axisScale(value:string){
  const terms=value.split('+');
  if(terms.length>4)return;
  const sum=[];
  for(const raw of terms){
    const term=raw.trim(),n=number(term);
    if(n!==undefined){sum.push(n);continue;}
    const offset=term.match(/^\(\s*([.\d-]+)\s+if\s+([a-zA-Z_]\w{0,39})\s+else\s+([.\d-]+)\s*\)$/);
    if(offset){
      const yes=number(offset[1]),no=number(offset[3]);
      if(yes===undefined||no===undefined)return;
      sum.push({when:offset[2],then:yes,else:no});
      continue;
    }
    const ratio=term.match(/^\(\s*([a-zA-Z_]\w{0,39})\s*\/\s*([.\d-]+)\s*\)\s*\*\s*([.\d-]+)$/);
    if(!ratio)return;
    const divide=number(ratio[2]),multiply=number(ratio[3]);
    if(!divide||multiply===undefined)return;
    sum.push({field:ratio[1],divide,multiply});
  }
  return {sum};
}

function compare(points:Point[],geometry:unknown){
  if(points.length!==2||points[0][0]>=0||points[1][0]<=0)return;
  const shape=geometry as {facePairs?:Pair[];bounds?:{min:number[];max:number[]}}|undefined;
  if(!Array.isArray(shape?.facePairs))return;
  const [,y,z]=points[0],bounds=shape.bounds;
  const center=bounds?(bounds.min?.[2]+bounds.max?.[2])/2:0;
  if(!Number.isFinite(center)||z===center)return;
  const face=z>center?'+Z':'-Z';
  const round=(v:number)=>Number(v.toFixed(5));
  let best=Infinity,candidate;
  for(const pair of shape.facePairs.slice(0,24)){
    if(pair?.face!==face||!Array.isArray(pair.x)||pair.x.length!==2||typeof pair.node!=='string'||
      ![...pair.x,pair.y,pair.z].every(Number.isFinite)||pair.x[0]>=0||pair.x[1]<=0)continue;
    const dx=points.map((p,i)=>p[0]-pair.x[i]),dy=y-pair.y,dz=z-pair.z;
    const distance=Math.hypot(...dx,dy,dy,dz,dz);
    if(distance>=best)continue;
    best=distance;
    candidate={node:pair.node.slice(0,64),face,deltaX:dx.map(round),deltaY:round(dy),deltaZ:round(dz)};
  }
  return candidate;
}

export function effectEvidence(scripts:Map<string,string[]>,geometry:unknown){
  const placements:(Placement & {modelSibling?:string;candidate?:ReturnType<typeof compare>})[]=[],updates=[];
  let budget=1024*1024,lineBudget=20000;
  for(const [file,lines] of scripts){
    if(budget<=0||lineBudget<=0)break;
    if(!file.endsWith('.gd')||file.length>180)continue;
    const built=new Map<string,Placement>(),instances=new Set<string>(),siblings=new Map<string,string>();
    let method='',loop:Loop|undefined,children:ChildLoop|undefined;
    function flush(){
      for(const item of built.values()){
        if(placements.length>=4)break;
        if(item.parent&&item.positions)
          placements.push({...item,modelSibling:siblings.get(item.parent),candidate:compare(item.positions,geometry)});
      }
      built.clear();instances.clear();siblings.clear();loop=undefined;children=undefined;
    }
    for(let i=0;i<lines.length;i++){
      const raw=lines[i],line=i+1;
      budget-=raw.length;
      if(--lineBudget<0||budget<0)break;
      if(raw.length>2048){flush();method='';continue;}
      // The caller strips comments and docstrings with codeLines. Mask other string literals
      // before splitting statements so example code in strings cannot create false bindings.
      const text=raw.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#.*/g,
        s=>s[0]==='#'?'':/^["'][a-zA-Z_]\w{0,23}["']$/.test(s)?s:'""').trim();
      if(!text)continue;
      const indent=raw.length-raw.trimStart().length;
      if(!indent){
        flush();
        method=text.match(/^(?:static\s+)?func\s+(\w{1,48})\s*\(/)?.[1]??'';
        continue;
      }
      if(!method)continue;
      if(loop&&indent<=loop.indent)loop=undefined;
      if(children&&indent<=children.indent)children=undefined;
      if(children?.guard&&indent<=children.guard.indent)children.guard=undefined;
      if(text.startsWith('for ')){
        const iter=text.match(/^for\s+(\w{1,48})\s+in\s+\[\s*([+\d.-]+)\s*,\s*([+\d.-]+)\s*\]\s*:$/);
        const each=text.match(/^for\s+(\w{1,48})\s+in\s+(\w{1,48})\.get_children\(\)\s*:$/);
        loop=undefined;children=undefined;
        if(iter){
          const a=number(iter[2]),b=number(iter[3]);
          if(a!==undefined&&b!==undefined)loop={name:iter[1],indent,values:[Math.min(a,b),Math.max(a,b)]};
        }
        if(each)children={name:each[1],parent:each[2],indent};
        continue;
      }
      for(const part of text.split(';',40)){
        let s=part.trim();
        const guard=s.match(/^(?:if|elif)\s+(\w+)\s+is\s+(MeshInstance3D|[CG]PUParticles3D)\s*:\s*/);
        if(children&&guard&&guard[1]===children.name){
          children.guard={indent,type:guard[2]};
          s=s.slice(guard[0].length);
        }
        const change=s.match(/^(\w+)\.(emitting|scale\.[xyz])\s*=\s*(.{1,128})$/);
        if(change&&children?.guard&&change[1]===children.name&&updates.length<4){
          const property=change[2],expression=property==='emitting'?activation(change[3]):axisScale(change[3]);
          if(expression!==undefined)updates.push({file,line,parent:children.parent,type:children.guard.type,property,expression});
        }
        const declared=s.match(/^(?:var\s+)?(\w{1,48})\s*(?::\s*\w*)?\s*=\s*([^=].*)$/);
        if(declared){
          const [,name,value]=declared;
          built.delete(name);instances.delete(name);siblings.delete(name);
          const ctor=value.match(/^(MeshInstance3D|[CG]PUParticles3D)\.new\(\)$/);
          if(ctor&&built.size<24)built.set(name,{file,line,method,type:ctor[1],variable:name});
          if(/\.instantiate\(\)$/.test(value)&&instances.size<24)instances.add(name);
          continue;
        }
        const link=s.match(/^(\w{1,48})\.add_child\(\s*(\w{1,48})\s*\)$/);
        if(link){
          const item=built.get(link[2]);
          if(item)item.parent=link[1];
          if(instances.has(link[2])&&siblings.size<24)siblings.set(link[1],link[2]);
        }
        const set=s.match(/^(\w{1,48})\.(position|scale|local_coords)\s*=\s*(.+)$/);
        const item=set&&built.get(set[1]);
        if(!item||!set)continue;
        if(set[2]==='position'){item.positions=vectors(set[3],loop);item.line=line;}
        if(set[2]==='scale')item.scale=vectors(set[3])?.[0];
        if(set[2]==='local_coords')item.localCoords=set[3]==='true'?true:set[3]==='false'?false:undefined;
      }
    }
    flush();
  }
  if(!placements.length)return;
  return {placements,updates,limits:'Static hints. Updates filter direct children of the named parent. Candidate deltas are effect minus nearest same-side landmark in presumed aligned local frames. Confirm model selection, offsets and visuals in game.'};
}
