// Additional static clues for clip selection. Input is codeLines output, never executed.
// Restrict output to animation keys, registered resource paths and source locations.
type Library={namespace:string;path:string;line:number};
type Rule={line:number;containsLower?:string[];guardedOrder?:string[]};
const indent=(s:string)=>s.length-s.trimStart().length;
function block(lines:string[],i:number,n:number){
  const out:string[]=[];
  for(let j=i+1;j<Math.min(lines.length,i+n+1);j++){
    const s=lines[j];
    if(!s.trim())continue;
    if(indent(s)<=indent(lines[i]))break;
    out.push(s.trim());
  }
  return out;
}

export function dynamicPlayback(input:string[]){
  const lines=input.slice(0,20000).map(s=>s.length<=1024?s:'');
  const libraries:Library[]=[],rules:Rule[]=[];
  const tables=new Map<string,Library[]>();
  let truncated=input.length>lines.length;
  let manualProcess:number|undefined,manualPlayer:string|undefined;
  const seeks=new Map<string,number>(),advances=new Map<string,number>();
  for(const [i,source] of lines.entries()){
    const s=source.trim();
    if(!s)continue;
    const table=source.match(/^const\s+(\w{1,64})\s*(?::\s*Dictionary)?\s*:?=\s*\{\s*$/);
    if(table&&tables.size<48){
      const rows:Library[]=[];
      for(let j=i+1;j<Math.min(lines.length,i+34);j++){
        const row=lines[j].trim();
        if(row==='}')break;
        const m=row.match(/^&?["']([\w .-]{1,48})["']\s*:\s*(?:preload|load)\(\s*["']res:\/\/([\w .\/-]{1,200}\.(?:glb|t?res))["']\s*\),?$/);
        if(!m||m[2].split('/').some(part=>!part||part.startsWith('.')))continue;
        rows.push({namespace:m[1],path:m[2],line:j+1});
      }
      if(rows.length)tables.set(table[1],rows);
      continue;
    }
    // Bind dictionary entries only when that same key and table are registered.
    const loop=s.match(/^for\s+(\w{1,64})(?:\s*:\s*\w+)?\s+in\s+(\w{1,64})\s*:$/);
    if(loop&&tables.has(loop[2])){
      for(const stmt of block(lines,i,8)){
        const call=stmt.match(/^\w+\.add_animation_library\(\s*(\w+)\s*,\s*(\w+)\[\s*(\w+)\s*\]\s*\)$/);
        if(!call||call[1]!==loop[1]||call[2]!==loop[2]||call[3]!==loop[1])continue;
        const keys=tables.get(loop[2])!;
        if(libraries.length+keys.length>8)truncated=true;
        libraries.push(...keys.slice(0,8-libraries.length));
        break;
      }
    }
    // A list traversal tests substrings against each name in engine order.
    const list=s.match(/^(?:var\s+)?(\w+)(?:\s*:\s*\w+)?\s*:?=\s*\w+\.get_animation_list\(\)$/);
    if(list&&rules.length<6){
      const iter=lines[i+1]?.trim().match(/^for\s+(\w+)\s+in\s+(\w+)\s*:$/);
      if(iter&&iter[2]===list[1]&&indent(source)===indent(lines[i+1])){
        const body=block(lines,i+1,6);
        const lower=body[0]?.match(/^var\s+(\w+)\s*:?=\s*(?:str\((\w+)\)|(\w+))\.to_lower\(\)$/);
        const test=body[1]?.match(/^if\s+(.+):$/);
        if(lower&&(lower[2]??lower[3])===iter[1]&&test){
          const terms=test[1].split(/\s+or\s+/).map(x=>x.match(/^(\w+)\.contains\(["']([\w .-]{1,40})["']\)$/));
          if(terms.length<=8&&terms.every(t=>t&&t[1]===lower[1]))
            rules.push({line:i+4,containsLower:terms.map(t=>t![2])});
        }
      }
    }
    const inline=s.match(/^for\s+(\w+)\s+in\s+\[([^\]]{1,512})\]\s*:$/);
    if(inline&&rules.length<6){
      const test=block(lines,i,4)[0]?.match(/^if\s+\w+\.has_animation\(\s*(\w+)\s*\)\s*:$/);
      if(test&&inline[1]===test[1]){
        const names=inline[2].split(',').map(x=>x.trim().match(/^&?["']([\w .:|\/-]{1,64})["']$/)?.[1]);
        if(names.length<=12&&names.every((x):x is string=>!!x))rules.push({line:i+1,guardedOrder:names});
      }
    }
    const manual=s.match(/^(\w{1,64})\.callback_mode_process\s*=\s*AnimationMixer\.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL$/);
    if(manual&&!manualPlayer){manualProcess=i+1;manualPlayer=manual[1];}
    const call=s.match(/^(\w{1,64})\.(seek|advance)\(/);
    if(call){
      const sites=call[2]==='seek'?seeks:advances;
      if(sites.size<32&&!sites.has(call[1]))sites.set(call[1],i+1);
    }
  }
  if(!libraries.length&&!rules.length&&!manualProcess)return;
  return {libraries,rules,manualProcess,seek:manualPlayer?seeks.get(manualPlayer):undefined,
    advance:manualPlayer?advances.get(manualPlayer):undefined,truncated};
}
