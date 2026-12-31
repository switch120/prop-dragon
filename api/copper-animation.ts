// Only inspect the text scenes on a candidate's reference path. A scene
// can have several players. Its declarations are leads, not runtime proof.
export function sceneAnimationEvidence(files:Map<string,string>,paths:string[],clips:string[]){
  const names=new Set(clips),suffixes=new Map<string,string>();
  for(const raw of names){
    const key=raw.replace(/[-_$](?:cycle|loop|loop_mode)$/i,'');
    if(key!==raw&&raw.length<=96)suffixes.set(key,suffixes.has(key)?'':raw);
  }
  const scenes=[...new Set(paths.filter(f=>f.endsWith('.tscn')&&files.has(f)))];
  let truncated=scenes.length>4,remaining=3300;
  const items:{file:string;line:number;kind:string;name:string;raw?:string}[]=[];
  function add(file:string,line:number,kind:string,name:string,raw?:string){
    const entry={file,line,kind,name,raw};
    const bytes=Buffer.byteLength(JSON.stringify(entry))+1;
    if(bytes>remaining||items.length>=24){truncated=true;return;}
    remaining-=bytes;items.push(entry);
  }
  for(const file of scenes.slice(0,4)){
    let type='';
    const lines=files.get(file)!.split(/\r?\n/,20001);
    if(lines.length>20000)truncated=true;
    for(let i=0;i<Math.min(lines.length,20000);i++){
      const s=lines[i].trim();
      if(s.startsWith('['))type='';
      if(s.length>1536)continue;
      if(s.startsWith('[')){
        type=s.match(/^\[(?:node|sub_resource)\s+[^\]]*?\btype="(\w{1,50})"/)?.[1]??'';
        continue;
      }
      if(type==='AnimationNodeAnimation'){
        const name=s.match(/^animation\s*=\s*&?"([\w .:/|-]{1,96})"\s*$/)?.[1];
        if(name)add(file,i+1,names.has(name)?'exactRawClip':suffixes.get(name)?'possibleSuffix':'unmatchedRawClip',name,suffixes.get(name)||undefined);
      }else if(type==='BoneAttachment3D'){
        const bone=s.match(/^bone_name\s*=\s*&?"([\w .:-]{1,96})"\s*$/)?.[1];
        if(bone)add(file,i+1,'boneAttachment',bone);
      }else if(type==='AnimationTree'){
        const target=s.match(/^(root_motion_track|anim_player|root_node)\s*=\s*NodePath\("([\w .:/-]{1,132})"\)\s*$/);
        if(target)add(file,i+1,target[1],target[2]);
      }
    }
  }
  if(items.length)return {items,truncated,limits:'Scene declarations may refer to other players or libraries. Verify suffix changes after import.'};
}
