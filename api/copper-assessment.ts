import {basename} from 'node:path';
import {codeLines} from './copper-evidence';
import type {Part} from './asset-checks';

// Count only literal, bounded loops. Report multiplicity per pass through the
// enclosing block, never the actual number of objects a game will draw.
function trips(expr:string){
  if(/^\d{1,4}$/.test(expr))return Number(expr);
  if(/^range\(\s*\d{1,4}\s*\)$/.test(expr))return Number(expr.match(/\d+/)![0]);
  if(!expr.startsWith('[')||!expr.endsWith(']')||!/^[\d.,\s[\]+-]+$/.test(expr))return;
  const items=expr.slice(1,-1).replace(/\[[\d.,\s+-]+\]/g,'0').split(',');
  if(items.length<=128&&items.every(x=>x.trim()&&Number.isFinite(Number(x))))return items.length;
}

export function usageEvidence(path:string,parts:Part[],files:Map<string,string>){
  const slug=basename(path,'.glb');
  const calls:{file:string;line:number;part:string;method:string;perPass?:number}[]=[];
  const selectors:{file:string;line:number}[]=[];
  for(const [file,source] of files){
    if(!file.endsWith('.gd')||!source.includes(slug)&&!source.includes('node.name'))continue;
    const loops:{indent:number;n?:number}[]=[];
    for(const [index,line] of codeLines(source).entries()){
      const text=line.trim();
      if(!text||text.length>2000)continue;
      const indent=line.length-line.trimStart().length;
      while(loops.length&&loops.at(-1)!.indent>=indent)loops.pop();
      const loop=text.match(/^for \w+ in (.+):$/);
      if(loop||text.startsWith('while '))loops.push({indent,n:loop?trips(loop[1]):undefined});
      if(selectors.length<3&&/\[\s*(?:String\()?node\.name\)?\s*\]\s*=\s*node\.mesh\b/.test(text))
        selectors.push({file,line:index+1});
      if(calls.length>=12||!text.includes(slug))continue;
      const method=text.match(/\b(place|batch|mesh|get_mesh|add_instance|set_mesh)\s*\(/)?.[1];
      if(!method)continue;
      const literals=[...text.matchAll(/"([^"\n]+)"|'([^'\n]+)'/g)].map(m=>m[1]??m[2]);
      if(!literals.some(x=>x===slug||x==='res://'+path))continue;
      const part=parts.find(p=>literals.includes(p.name)&&p.name!==slug);
      if(!part)continue;
      const n=loops.reduce((n,l)=>n*(l.n??NaN),1);
      calls.push({file,line:index+1,part:part.name,method,perPass:Number.isSafeInteger(n)&&n<=1000000?n:undefined});
    }
  }
  if(!calls.length)return;
  return {calls,selectors,scope:'Static name matches in indexed scripts. Loop counts are per enclosing block before conditions, culling or LOD. Verify routing and overrides. A lookup is not a placement.',
    recommendation:'Test named parts in a copy before suggesting a file split. Keep the original if the budget is met. Engineering owns any scene changes.'};
}
