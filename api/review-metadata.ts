// Read only catalog labels and decisions. Never follow a path supplied by a review document.
export type ReviewHint = {label?:string; reason?:string; context?:string};

function* records(text:string) {
  let fields:string[]=[], cell='', quoted=false;
  for(let i=0;i<=text.length;i++){
    const c=text[i]??'\n';
    if(c==='"'){
      if(quoted && text[i+1]==='"'){cell+='"';i++;}
      else quoted=!quoted;
    }else if(!quoted && (c===','||c==='\n')){
      fields.push(cell.trim());cell='';
      if(c==='\n'){yield fields;fields=[];}
    }else cell+=c;
  }
}

export function modelReview(text:string){
  const rows=records(text), headers=rows.next().value;
  const labels=new Map<string,ReviewHint>();
  if(!headers)return labels;
  const [file,title,status]=['GLB','Model','Decision'].map(key=>headers.indexOf(key));
  if(Math.min(file,title,status)<0)return labels;
  for(const row of rows){
    const path=row[file],label=row[title]?.replace(/[\x00-\x1f]/g,' ').slice(0,100);
    if(!label||!path?.endsWith('.glb'))continue;
    const decision=row[status]?.toLowerCase();
    const reason=decision==='open'?'Open model review':decision==='replace'?'Replacement requested':undefined;
    labels.set(path,{label,reason});
  }
  return labels;
}

export function soundShortlist(text:string){
  const cues=JSON.parse(text)?.cues;
  return new Set(Object.keys(cues??{}).filter(key=>/^file-[\w.-]+$/.test(key)&&
    Array.isArray(cues[key])&&cues[key].length).map(key=>key.slice(5)));
}
