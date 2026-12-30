import {resourceTake,type Take} from './motion-data';
import {fieldSource,linkFieldItems,type FieldPreview} from './field-links';

export type GameLink={name:string;source:string};
export type GameSound=GameLink & {path:string;cue?:string};
export type GameLinks={
  animation:GameLink[];rig:GameLink[];sounds:GameSound[];field?:FieldPreview;takes?:Take[];
};
type Evidence={take?:Take;animation:string[];rig:string[];refs:string[];cues:string[]};
type Section=Evidence & {node?:string;type:string;id:string;instance?:string;libraries?:string[]};
export type GameSource={sections:Section[];field?:ReturnType<typeof fieldSource>};
export type SceneUse={scene:string;node:string;depth:number};
type Model={path:string;aliases:string[];scriptRefs?:string[];gameLinks?:GameLinks;sceneUses?:SceneUse[]};

function relative(path:string,value:string){
  if(value.startsWith('res://'))return value.slice(6);
  if(value.includes(':')||value.startsWith('/'))return '';
  const parts=path.split('/').slice(0,-1);
  for(const part of value.split('/')){
    if(part==='..'){if(!parts.length)return '';parts.pop();}
    else if(part!=='.')parts.push(part);
  }
  return parts.join('/');
}
function names(text:string,re:RegExp){
  const values=new Set<string>();
  for(const match of text.matchAll(re)){
    values.add(match[1]);
    if(values.size>=256)break;
  }
  return [...values];
}
const empty=():Evidence=>({animation:[],rig:[],refs:[],cues:[]});

// Extract bounded facts, never retain script bodies or evaluate game code.
export function gameSource(path:string,text:string):GameSource{
  const script=path.endsWith('.gd');
  const clean=text.replace(/"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*|;[^\n]*/g,
    token=>token.startsWith(';')&&script?token:token.startsWith('#')||token.startsWith(';')||/^("""|''')/.test(token)?'':token);
  if(script){
    const fact:Section={...empty(),type:'Script',id:''};
    fact.refs=names(clean,/(?:\b(?:load|preload)\s*\(\s*|(?=["']res:\/\/))["']([^"'\n]{1,400}\.(?:glb|wav|mp3|ogg|tres|tscn))["']/gi).map(v=>relative(path,v));
    fact.animation=names(clean,/(?:\b(?:\w*anim\w*|player|playback|sprite)\s*\.\s*(?:play_backwards|play|travel|queue)\s*\(|\.animation\s*=)\s*&?["']([\w .\/-]{1,96})["']/gi);
    for(const label of names(clean,/^(?:static )?func (\w{0,48}(?:pose|animate|recoil|reload|swing|tween|motion)\w{0,32})\s*\(/gmi))
      fact.animation.push(label+'()');
    fact.rig=names(clean,/(?:\b(?:find_bone|add_bone|set_bone_name|get_bone_rest|bone_name\s*=)\s*\(?\s*&?["'])([\w .:-]{1,96})["']/g);
    fact.rig.push(...names(clean,/\b(Skeleton3D|BoneAttachment3D|SkeletonIK3D|Marker3D|PhysicalBone3D)\b/g));
    fact.cues=names(clean,/(?:\b(?:play_sound|play_sfx|play_audio|play_cue|sound|sfx|(?:audio|sounds?)\.play)\s*\(\s*&?["']|\bstreams\.)([\w-]{1,80})/gi);
    return {sections:[fact],field:fieldSource(path,clean)};
  }
  const sections:Section[]=[];
  const attr=(header:string,key:string)=>header.match(new RegExp('\\b'+key+'="([^"]{1,400})"'))?.[1]??'';
  const resourceType=attr(clean.split('\n',1)[0],'type');
  for(const block of clean.split(/(?=^\[\w+)/m)){
    if(sections.length>=4096)break;
    const header=block.split('\n',1)[0];
    const type=header.startsWith('[resource]')?resourceType:attr(header,'type'),id=attr(header,'id'),name=attr(header,'name');
    const row:Section={...empty(),type,id};
    if(header.startsWith('[ext_resource')){
      const file=attr(header,'path');
      if(file)row.refs.push(relative(path,file));
    }else{
      if(header.startsWith('[node')){
        const parent=attr(header,'parent');
        row.node=!parent?'':(parent==='.'?'':parent+'/')+name;
        const instance=header.match(/\sinstance\s*=\s*ExtResource\(\s*"([^"]{1,100})"\s*\)/)?.[1];
        if(instance)row.instance='ext:'+instance;
        // Only the default AnimationPlayer root (its parent) is supported.
        // Neither general resource references nor a nearby GLB prove ownership.
        if(type==='AnimationPlayer'&&parent&&!/^\s*root_node\s*=/m.test(block)){
          row.libraries=Array.from(block.matchAll(/^\s*libraries\/[^\s=]*\s*=\s*(Ext|Sub)Resource\(\s*"([^"]+)"\s*\)/gm),
            m=>m[1].toLowerCase()+':'+m[2]);
        }
      }
      row.refs=names(block,/\b((?:Ext|Sub)Resource\(\s*"[^"]{1,100}"\s*\))/g)
        .map(s=>(s.startsWith('Ext')?'ext:':'sub:')+s.split('"')[1]);
      if(type==='Animation'&&!header.startsWith('[gd_resource'))
        row.animation.push(block.match(/^resource_name\s*=\s*"([^"\n]{1,96})"/m)?.[1]||id||path.split('/').pop()!);
      if(type==='Animation'&&row.animation[0])row.take=resourceTake(block,row.animation[0]);
      if(type==='AnimationLibrary')row.animation.push(...names(block,/&?"([^"\n]{1,96})"\s*:\s*(?:Sub|Ext)Resource\(/g));
      if(/^Animation(Player|Tree|Mixer)$/.test(type))row.animation.push(name+' · '+type);
      if(/^(Skeleton3D|SkeletonIK3D|BoneAttachment3D|Marker3D|PhysicalBone3D|Skin|SkeletonProfile)$/.test(type)){
        row.rig.push([name,type].filter(Boolean).join(' · '));
        row.rig.push(...names(block,/(?:bones\/\d+\/name|bone_name)\s*=\s*&?"([^"\n]{1,96})"/g));
      }
    }
    if(header.startsWith('[ext_resource'))row.id='ext:'+id;
    if(header.startsWith('[sub_resource'))row.id='sub:'+id;
    sections.push(row);
  }
  return {sections};
}

export class GameIndex {
  sources=new Map<string,GameSource>();
  bank=new Map<string,{path:string;source:string}[]>();
  cue(id:unknown,path:string,source:string){
    if(typeof id!=='string'||!id||id.length>96)return;
    const list=this.bank.get(id)??[];
    if(list.length<128)list.push({path,source});
    this.bank.set(id,list);
  }
  // Reverse lookup is built once per scan. Consumers must reject ambiguous cues.
  soundKeys(){
    const keys=new Map<string,Set<string>>();
    for(const [cue,files] of this.bank)for(const file of files){
      const set=keys.get(file.path)??new Set<string>();
      if(set.size<128)set.add(cue);
      keys.set(file.path,set);
    }
    return new Map([...keys].map(([path,set])=>[path,[...set]]));
  }
  connect(models:Model[],sounds:Set<string>){
    const paths=new Map<string,Model>();
    for(const m of models)for(const p of [m.path,...m.aliases])paths.set(p,m);
    // Only a PackedScene assigned as the node's instance establishes a placement.
    // A script preload, exported property or unused dependency cannot establish one.
    const scenes=new Map<string,{node:string;file:string}[]>();
    for(const [file,src] of this.sources)if(file.endsWith('.tscn')){
      const packed=new Map(src.sections.filter(s=>s.id.startsWith('ext:')&&s.type==='PackedScene').map(s=>[s.id,s.refs[0]]));
      const instances=src.sections.flatMap(s=>{
        const target=s.instance&&packed.get(s.instance);
        return target&&s.node!==undefined?[{node:s.node,file:target}]:[];
      });
      scenes.set(file,instances);
    }
    for(const scene of scenes.keys()){
      const active=new Set<string>();
      let remaining=4096;
      const resolve=(path:string,parent:string)=>{
        if(active.size>=16||active.has(path))return;
        active.add(path);
        for(const item of scenes.get(path)??[]){
          if(--remaining<0)break;
          const node=[parent,item.node].filter(Boolean).join('/');
          if(node.length>1024||node.split('/').some(n=>n==='..'||n==='.'))continue;
          const m=paths.get(item.file);
          if(m){
            const uses=m.sceneUses??=[];
            if(uses.length<128)uses.push({scene,node:node||'.',depth:active.size-1});
          }else if(scenes.has(item.file))resolve(item.file,node);
        }
        active.delete(path);
      };
      resolve(scene,'');
    }
    const links=(model:Model):GameLinks=>model.gameLinks??={animation:[],rig:[],sounds:[]};
    const visited=new Map<Model,Set<Evidence>>();
    const add=(model:Model,path:string,row:Evidence)=>{
      const seen=visited.get(model)??new Set<Evidence>();
      if(seen.has(row))return;
      seen.add(row);visited.set(model,seen);
      for(const kind of ['animation','rig'] as const)for(const name of row[kind])
        links(model)[kind].push({source:path,name});
      for(const ref of row.refs)if(sounds.has(ref))
        links(model).sounds.push({source:path,name:'Audio stream',path:ref});
      for(const cue of row.cues)for(const file of this.bank.get(cue)??[])if(sounds.has(file.path))
        links(model).sounds.push({...file,name:cue,cue});
    };
    const resources=new Map<string,Map<string,Section>>();
    // Walk only resources actually assigned to a node. Keep unrelated siblings
    // separate, including in levels containing several instances of one GLB.
    for(const [path,source] of this.sources){
      if(path.endsWith('.gd')||path.endsWith('.tres')){
        const owners=new Set(source.sections.flatMap(row=>row.refs).map(ref=>paths.get(ref)).filter(Boolean));
        // A literal path in a script is a lead even with multiple owners.
        // Never turn it into a scene placement or an assertion of runtime use.
        if(path.endsWith('.gd'))for(const model of owners){
          if(model)(model.scriptRefs??=[]).push(path);
        }
        if(owners.size===1)for(const row of source.sections)add([...owners][0]!,path,row);
        continue;
      }
      if(!path.endsWith('.tscn'))continue;
      const nodes=source.sections.filter(s=>s.node!==undefined);
      const byNode=new Map(nodes.map(n=>[n.node!,n]));
      const byId=new Map(source.sections.filter(s=>s.id).map(s=>[s.id,s]));
      const owners=new Map<string,Set<Model>>();
      const walk=(file:string,row:Section,visit:(p:string,s:Section)=>void,seen=new Set<Section>())=>{
        if(seen.has(row)||seen.size>=256)return;
        seen.add(row);
        visit(file,row);
        if(!resources.has(file))resources.set(file,new Map(this.sources.get(file)!.sections.map(s=>[s.id,s])));
        for(const ref of row.refs){
          const local=resources.get(file)!.get(ref);
          if(local)walk(file,local,visit,seen);
          else if(ref.endsWith('.tscn')){
            // Resolve an instanced subscene for ownership only. Its own
            // animation and sound links are scoped during its separate pass.
            for(const sub of this.sources.get(ref)?.sections??[])if(sub.node!==undefined)
              walk(ref,sub,(p,s)=>{if(s.refs.some(r=>paths.has(r)))visit(p,s);},seen);
          }else if(ref.endsWith('.tres')||ref.endsWith('.gd')){
            for(const sub of this.sources.get(ref)?.sections??[])if(!sub.id)walk(ref,sub,visit,seen);
          }
        }
      };
      for(const node of nodes)walk(path,node,(_,row)=>{
        for(const ref of row.refs){
          const m=paths.get(ref);
          if(!m)continue;
          let scope=node.node!;
          while(true){
            const set=owners.get(scope)??new Set<Model>();
            set.add(m);owners.set(scope,set);
            if(!scope)break;
            scope=scope.split('/').slice(0,-1).join('/');
          }
        }
      });
      for(const node of nodes){
        // A wrapper's player can drive a sibling with the same name as a GLB
        // child. Keep its evidence visible, but never offer it as a bake.
        if(node.libraries?.length){
          const parent=node.node!.split('/').slice(0,-1).join('/');
          const instance=byNode.get(parent)?.instance;
          const file=instance&&byId.get(instance);
          const model=file&&file.type==='PackedScene'&&paths.get(file.refs[0]);
          if(model)for(const ref of node.libraries){
            const library=byId.get(ref);
            if(library?.type!=='AnimationLibrary')continue;
            walk(path,library,(_,row)=>{
              if(!row.take||row.take.tracks.some(t=>t.node!=='.'&&byNode.has(parent?parent+'/'+t.node:t.node)))return;
              const takes=links(model).takes??=[];
              if(takes.length<64&&!takes.includes(row.take))takes.push(row.take);
            });
          }
        }
        let scope=node.node!;
        while(scope&&!owners.has(scope))scope=scope.split('/').slice(0,-1).join('/');
        const group=owners.get(scope);
        if(group?.size===1)walk(path,node,(file,row)=>add([...group][0],file,row));
      }
    }
    linkFieldItems(this.sources,this.bank,paths,sounds,links);
    for(const model of models){
      const data=model.gameLinks;
      if(!data)continue;
      const unique=<T>(rows:T[])=>[...new Map(rows.map(r=>[JSON.stringify(r),r])).values()];
      data.animation=unique(data.animation);
      data.rig=unique(data.rig);
      data.sounds=unique(data.sounds);
    }
  }
}
