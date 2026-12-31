// A browser File's path includes the selected folder. Its scan ID is
// relative to project.godot. Never turn cloud library IDs into resource paths.
type Item={id:string;name:string;path?:string};
export function relativeResource(item:Item){
  const raw=item.id.startsWith('file:')?item.id.slice(5):item.path;
  if(!raw||item.id.startsWith('project:')||item.id.startsWith('drive-'))return '';
  return raw.replace(/^res:\/\//,'').replaceAll('\\','/');
}

// Compute against the whole collection, so filtering never hides the
// distinction between two files. Keep enough of each parent path to be unique.
export function distinguishingFolders(items:readonly Item[]){
  const groups=new Map<string,Item[]>(),result=new Map<string,string>();
  for(const item of items){
    const key=item.name.toLowerCase(),group=groups.get(key);
    if(group)group.push(item);else groups.set(key,[item]);
  }
  for(const group of groups.values()){
    if(group.length<2)continue;
    const counts=new Map<string,number>();
    const labels=group.map(item=>{
      const parts=relativeResource(item).split('/').slice(0,-1);
      const candidates:string[]=[];
      for(let i=parts.length-1;i>=0;i--){
        const suffix=parts.slice(i).join('/');
        candidates.push(suffix);
        counts.set(suffix,(counts.get(suffix)??0)+1);
      }
      return candidates;
    });
    group.forEach((item,i)=>{
      const folder=labels[i].find(label=>counts.get(label)===1);
      result.set(item.id,folder||'res://'+(labels[i].at(-1)??''));
    });
  }
  return result;
}
