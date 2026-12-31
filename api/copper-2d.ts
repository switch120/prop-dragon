// Read Godot 4 text resources as data. Only explicit resource links are followed.
// No script evaluation, image decoding, or filesystem access.
type Block={kind:string;type:string;line:number;attrs:Map<string,string>;props:Map<string,string>};
type Doc={path:string;blocks:Block[];ids:Map<string,Block>;main?:Block};
type Ref={doc:Doc;block:Block};
type Limits={truncated:boolean};
type Item={node:string;type:string;line:number};
const name=(value?:string)=>value?.match(/^[\p{L}\p{N}_ .@+-]{1,80}$/u)?.[0];
const literal=(raw?:string)=>raw?.match(/^&?"([^"\\\r\n]*)"$/)?.[1];
const numeric=(s?:string)=>s&&/^-?\d{1,12}(?:\.\d{1,12})?(?:e[+-]?\d{1,2})?$/i.test(s)?Number(s):undefined;
const bool=(s?:string)=>s==='true'?true:s==='false'?false:undefined;
function relative(s?:string){
  if(!s||s.length>190||!s.split('/').every(p=>name(p)&&!p.startsWith('.')))return;
  return s;
}
function localNode(path?:string){
  return path==='.'?path:relative(path);
}
function vector(raw?:string){
  const match=raw?.match(/^(Rect2|Vector2)\(([\d.eE, +\-]{1,100})\)$/);
  if(!match)return;
  const parts=match[2].split(',').map(s=>numeric(s.trim()));
  if(parts.length===(match[1]==='Rect2'?4:2)&&parts.every(v=>v!==undefined))return parts;
}

// Split only at the outer level, ignoring quoted brackets and commas.
function entries(raw:string|undefined,limit:Limits){
  if(!raw||!((raw.startsWith('[')&&raw.endsWith(']'))||(raw.startsWith('{')&&raw.endsWith('}'))))return [];
  const items:string[]=[];
  let quoted=false,start=1,depth=0;
  for(let i=1;i<raw.length-1;i++){
    const c=raw[i];
    if(quoted){if(c==='\\')i++;else if(c==='"')quoted=false;}
    else if(c==='"')quoted=true;
    else if('([{'.includes(c))depth++;
    else if(')]}'.includes(c))depth--;
    else if(!depth&&c===','){
      items.push(raw.slice(start,i).trim());start=i+1;
      if(items.length===512){limit.truncated=true;return items;}
    }
    if(depth<0)return [];
  }
  if(depth||quoted)return [];
  const tail=raw.slice(start,-1).trim();
  if(tail)items.push(tail);
  return items;
}
function dict(raw:string|undefined,limit:Limits){
  const result=new Map<string,string>();
  for(const entry of entries(raw,limit)){
    const m=entry.match(/^&?"([\p{L}\p{N}_ .@+-]{0,80})"\s*:\s*/u);
    if(m)result.set(m[1],entry.slice(m[0].length));
  }
  return result;
}

function parse(path:string,text:string,limit:Limits):Doc{
  const doc:Doc={path,blocks:[],ids:new Map()};
  let block:Block|undefined,resourceType='',quoted=false,depth=0,start=0,line=1,begin=1,endOfCode=-1;
  for(let i=0;i<=text.length;i++){
    const c=text[i];
    if(c==='\n')line++;
    if(quoted){if(c==='\\')i++;else if(c==='"')quoted=false;continue;}
    if(c==='"'){quoted=true;continue;}
    if(c===';'||c==='#'){
      const end=text.indexOf('\n',i);
      if(!depth)endOfCode=i;
      i=(end<0?text.length:end)-1;continue;
    }
    if(c==='['||c==='('||c==='{')depth++;
    if(c===']'||c===')'||c==='}')depth--;
    if(depth<0||line>50000||doc.blocks.length>2048){limit.truncated=true;break;}
    if(depth||c!=='\n'&&i!==text.length)continue;
    const first=begin,raw=text.slice(start,endOfCode<0?i:endOfCode).trim();
    start=i+1;begin=line;endOfCode=-1;
    if(raw.length>128*1024){limit.truncated=true;continue;}
    if(raw.startsWith('[')){
      block=undefined;
      const tag=raw.match(/^\[(gd_resource|resource|ext_resource|sub_resource|node|connection)(?:\s|\])/);
      if(!tag)continue;
      const attrs=new Map<string,string>();
      for(const m of raw.matchAll(/\s(\w{1,32})="([^"\\\n]{0,400})"/g))attrs.set(m[1],m[2]);
      const kind=tag[1],type=kind==='resource'?resourceType:attrs.get('type')??'';
      if(kind==='gd_resource'){resourceType=type;continue;}
      block={kind,type,line:first,attrs,props:new Map()};
      doc.blocks.push(block);
      const id=attrs.get('id');
      if(id&&kind==='sub_resource')doc.ids.set('Sub:'+id,block);
      if(id&&kind==='ext_resource')doc.ids.set('Ext:'+id,block);
      if(kind==='resource')doc.main=block;
      const instance=raw.match(/\binstance=(ExtResource\("[\w-]{1,100}"\))/);
      if(instance)block.props.set('instance',instance[1]);
    }else if(block){
      const assignment=raw.match(/^([\w/]{1,96})\s*=\s*/);
      if(assignment)block.props.set(assignment[1],raw.slice(assignment[0].length));
    }
  }
  if(depth||quoted)limit.truncated=true;
  return doc;
}

function reference(doc:Doc,raw?:string){
  const match=raw?.match(/^(Sub|Ext)Resource\(\s*"([\w-]{1,100})"\s*\)$/);
  return match?doc.ids.get(match[1]+':'+match[2]):undefined;
}
function external(block?:Block){
  const path=block?.attrs.get('path');
  if(block?.kind==='ext_resource'&&path?.startsWith('res://'))return relative(path.slice(6));
}
function texture(doc:Doc,raw?:string){
  const item=reference(doc,raw);
  const atlas=item?.type==='AtlasTexture'?item:undefined;
  const path=external(atlas?reference(doc,atlas.props.get('atlas')):item);
  if(path&&/\.(?:png|webp|jpe?g|svg|bmp|tga|dds|exr|hdr|ktx)$/i.test(path))
    return {path,region:vector(atlas?.props.get('region'))};
}
function animationFrames(ref:Ref,limit:Limits,timing:boolean){
  const animations=entries(ref.block.props.get('animations'),limit);
  if(animations.length>12)limit.truncated=true;
  return animations.slice(0,12).flatMap(value=>{
    const data=dict(value,limit),clip=name(literal(data.get('name')));
    if(!clip)return [];
    const frames=entries(data.get('frames'),limit);
    const frameData=frames.map(f=>dict(f,limit));
    const textures=frameData.map(f=>texture(ref.doc,f.get('texture')));
    const weights=timing?frameData.map(f=>numeric(f.get('duration'))):[];
    const known=weights.length>0&&weights.every(v=>v!==undefined&&v>0);
    const durations=known&&weights.every(w=>w===weights[0])?{eachWeight:weights[0]}:known?{weights:weights.slice(0,16)}:{};
    const sheets=[...new Set(textures.flatMap(t=>t?[t.path]:[]))];
    const regions=textures.map(t=>t?.region);
    if(sheets.length>4||regions.length>16)limit.truncated=true;
    const loop=data.get('loop');
    return [{clip,frames:frames.length,...durations,speed:numeric(data.get('speed')),loop:bool(loop)??numeric(loop),
      sheets:sheets.slice(0,4),regions:regions.some(Boolean)?regions.slice(0,16):undefined}];
  });
}
function animationTracks(ref:Ref,limit:Limits){
  const tracks=[];
  const props=ref.block.props;
  for(const [key,raw] of props){
    const index=key.match(/^tracks\/(\d{1,4})\/keys$/)?.[1];
    if(!index)continue;
    const prop=(k:string)=>props.get('tracks/'+index+'/'+k);
    const path=prop('path')?.match(/^NodePath\("([^":\\]{1,190})(?::(visible|disabled|playing|monitoring|monitorable))?"\)$/);
    if(!path||!localNode(path[1]))continue;
    const data=dict(raw,limit);
    const times=data.get('times')?.match(/^PackedFloat(?:32|64)Array\(([\d.eE, +\-]{1,1024})\)$/)?.[1].split(',').map(n=>numeric(n.trim()));
    const values=entries(data.get('values'),limit);
    if(!times||times.length!==values.length)continue;
    const keys=[];
    for(let i=0;i<times.length;i++){
      const seconds=times[i];
      if(seconds===undefined)continue;
      if(keys.length>=8){limit.truncated=true;break;}
      if(prop('type')==='"value"'&&path[2]&&bool(values[i])!==undefined)
        keys.push({seconds,value:bool(values[i])});
      if(prop('type')==='"method"'&&!path[2]){
        const method=literal(dict(values[i],limit).get('method'));
        if(method&&['queue_free','free','hide','show','play','stop'].includes(method))keys.push({seconds,method});
      }
    }
    if(keys.length)tracks.push({target:path[1],property:path[2],enabled:bool(prop('enabled')),keys});
    if(tracks.length>=12){limit.truncated=true;break;}
  }
  return tracks;
}

export function inspect2D(path:string,text:string,resources:Map<string,string>=new Map(),timing=false){
  if(!relative(path)||!path.endsWith('.tscn')||text.length>2*1024*1024||!text.includes('2D"'))return;
  const limit={truncated:false},doc=parse(path,text,limit);
  if(!doc.blocks.some(b=>b.kind==='node'&&/^\w+2D$/.test(b.type)))return;
  // External resource IDs are local to each file. No lookups beyond supplied, explicitly referenced files.
  const files=new Map<string,Doc>();
  let remaining=2*1024*1024,reads=0,libraryCount=0,clipCount=0,spriteCount=0;
  function resolve(doc:Doc,raw:string|undefined,type:string):Ref|undefined{
    const block=reference(doc,raw);
    if(!block)return;
    if(block.kind==='sub_resource')return block.type===type?{block,doc}:undefined;
    const file=external(block);
    if(!file?.endsWith('.tres'))return;
    let data=files.get(file);
    if(!data){
      const source=resources.get(file);
      if(!source||source.length>remaining||files.size>=8){limit.truncated=true;return;}
      remaining-=source.length;
      data=parse(file,source,limit);files.set(file,data);
    }
    if(data.main?.type===type)return {doc:data,block:data.main};
  }
  const root=name(doc.blocks.find(b=>b.kind==='node')?.attrs.get('name'));
  const result={path,root,nodes:[] as (Item&{script?:string;instance?:string;localPosition?:number[];waitSeconds?:number;oneShot?:boolean;autostart?:boolean;sceneOverrides?:{property:string;path:string}[]})[],scripts:[] as string[],
    sprites:[] as (Item&{visible?:boolean;texture?:ReturnType<typeof texture>;framesFile?:string;
      autoplay?:string;animation?:string;animations?:ReturnType<typeof animationFrames>;hframes?:number;vframes?:number;
      regionRect?:ReturnType<typeof vector>;regionEnabled?:boolean})[],
    collisions:[] as (Item&{layer?:number;mask?:number;shape?:string;radius?:number;size?:number[];disabled?:boolean})[],
    sounds:[] as {node:string;stream:string;bus?:string}[],
    timelines:[] as {player:string;clip:string;tracks:ReturnType<typeof animationTracks>}[],
    connections:[] as {from:string;to:string;signal:string;method:string;line:number}[],
    truncated:false};
  let budget=7800;
  function push<T>(array:T[],item:T,max:number){
    const size=Buffer.byteLength(JSON.stringify(item))+1;
    if(size>budget||array.length>=max){limit.truncated=true;return;}
    budget-=size;array.push(item);
  }
  for(const b of doc.blocks){
    if(b.kind==='connection'){
      const from=localNode(b.attrs.get('from')),to=localNode(b.attrs.get('to'));
      const signal=name(b.attrs.get('signal')),method=name(b.attrs.get('method'));
      if(from&&to&&signal&&method)push(result.connections,{from,to,signal,method,line:b.line},16);
    }
    if(b.kind!=='node')continue;
    if(++reads>256){limit.truncated=true;break;}
    const id=name(b.attrs.get('name')),parent=b.attrs.get('parent');
    if(!id||parent&&!localNode(parent))continue;
    const node=parent===undefined?'.':parent==='.'?id:parent+'/'+id;
    const type=name(b.type)??'';
    const item={node,type,line:b.line};
    const get=(key:string)=>b.props.get(key);
    const scriptFile=external(reference(doc,get('script')));
    const script=scriptFile?.endsWith('.gd')?scriptFile:undefined;
    const scene=external(reference(doc,get('instance')));
    const instance=scene?.endsWith('.tscn')?scene:undefined;
    if(script&&!result.scripts.includes(script))push(result.scripts,script,12);
    const sceneOverrides:{property:string;path:string}[]=[];
    if(timing)for(const [property,value] of b.props){
      if(property==='instance'||!/^\w{1,64}$/.test(property))continue;
      const path=external(reference(doc,value));
      if(!path?.endsWith('.tscn'))continue;
      if(sceneOverrides.length>=4){limit.truncated=true;break;}
      sceneOverrides.push({property,path});
    }
    const timer=timing&&type==='Timer';
    if(script||instance||node==='.'||type.endsWith('2D')||type==='AnimationPlayer'||timer||sceneOverrides.length)
      push(result.nodes,{...item,script,instance,
        ...(timing&&get('position')?{localPosition:vector(get('position'))}:{}),
        ...(sceneOverrides.length?{sceneOverrides}:{}),
        ...(timer?{waitSeconds:numeric(get('wait_time')),oneShot:bool(get('one_shot')),autostart:bool(get('autostart'))}:{})},28);
    if(type==='Sprite2D'||type==='AnimatedSprite2D'){
      if(++spriteCount>10){limit.truncated=true;continue;}
      const res=resolve(doc,get('sprite_frames'),'SpriteFrames');
      push(result.sprites,{...item,visible:bool(get('visible')),texture:texture(doc,get('texture')),
        hframes:numeric(get('hframes')),vframes:numeric(get('vframes')),framesFile:res&&res.doc!==doc?res.doc.path:undefined,
        regionRect:vector(get('region_rect')),regionEnabled:bool(get('region_enabled')),
        autoplay:name(literal(get('autoplay'))),animation:name(literal(get('animation'))),
        animations:res?animationFrames(res,limit,timing):undefined},10);
    }
    if(type==='AudioStreamPlayer2D'||type==='AudioStreamPlayer'){
      const stream=external(reference(doc,get('stream')));
      if(stream&&/\.(ogg|wav|mp3)$/i.test(stream))push(result.sounds,{node,stream,bus:name(literal(get('bus')))},8);
    }
    if(/^(?:Area|CharacterBody|StaticBody|RigidBody|AnimatableBody|CollisionShape)2D$/.test(type)){
      const shape=reference(doc,get('shape'));
      push(result.collisions,{...item,layer:numeric(get('collision_layer')),mask:numeric(get('collision_mask')),
        shape:name(shape?.type),radius:numeric(shape?.props.get('radius')),size:vector(shape?.props.get('size')),
        disabled:bool(get('disabled'))},18);
    }
    if(type==='AnimationPlayer'){
      const libraries=dict(get('libraries'),limit);
      for(const [key,value] of b.props)if(key.startsWith('libraries/'))libraries.set(key.slice(10),value);
      for(const [prefix,value] of libraries){
        if(++libraryCount>8){limit.truncated=true;break;}
        if(prefix&&!name(prefix))continue;
        const library=resolve(doc,value,'AnimationLibrary');
        if(!library)continue;
        for(const [key,raw] of dict(library.block.props.get('_data'),limit)){
          if(++clipCount>32){limit.truncated=true;break;}
          const anim=resolve(library.doc,raw,'Animation');
          if(!anim||!name(key))continue;
          const tracks=animationTracks(anim,limit);
          if(tracks.length)push(result.timelines,{player:node,clip:prefix?prefix+'/'+key:key,tracks},10);
        }
      }
    }
  }
  result.truncated=limit.truncated;
  return result;
}
