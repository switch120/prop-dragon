'use strict';
// The only write inputs are a checked GLB and a typed operation. A plugin cannot
// supply a script, replacement file, destination filename or scene patch.
const fs=require('node:fs');
const {join,dirname,resolve,sep}=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const MiB=1024*1024, maxModel=128*MiB, maxScene=2*MiB;
const sha=b=>createHash('sha256').update(b).digest('hex');
const exists=p=>fs.lstatSync(p,{throwIfNoEntry:false});
const utf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const controls=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
const stale='The model, scene or destination changed. Review a fresh plan.';
function check(value,message=stale){if(!value)throw Error(message);}

function validate(bytes){
  const invalid='Choose a complete, self-contained GLB 2.0 with embedded geometry and textures.';
  check(bytes instanceof Uint8Array&&bytes.length>=32&&bytes.length<=maxModel,
    'Choose a GLB up to 128 MiB.');
  const b=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const n=b.readUInt32LE(12),bin=b.length-28-n;
  check(b.readUInt32LE(0)===0x46546c67&&b.readUInt32LE(4)===2&&b.readUInt32LE(8)===b.length&&
    n>0&&n<=16*MiB&&n%4===0&&bin>0&&bin%4===0&&b.readUInt32LE(16)===0x4e4f534a&&
    b.readUInt32LE(20+n)===bin&&b.readUInt32LE(24+n)===0x004e4942,invalid);
  let doc;
  try{doc=JSON.parse(utf8.decode(b.subarray(20,20+n)));}catch{throw Error(invalid);}
  const count=x=>Array.isArray(x)&&x.length>0&&x.length<=200000;
  const index=(a,i)=>Number.isSafeInteger(i)&&i>=0&&i<a.length;
  const size=doc?.buffers?.[0]?.byteLength;
  check(doc?.asset?.version==='2.0'&&Array.isArray(doc.buffers)&&doc.buffers.length===1&&
    Number.isSafeInteger(size)&&size>0&&size<=bin&&bin-size<4&&doc.buffers[0].uri===undefined&&
    count(doc.meshes)&&count(doc.nodes)&&count(doc.scenes)&&count(doc.bufferViews)&&count(doc.accessors),invalid);
  // Check extension metadata too. An external image or buffer cannot hitch a ride
  // in a single-file import. Data images remain part of the reviewed GLB bytes.
  let budget=500000;
  function walk(o,depth){
    check(depth<64&&--budget>=0,invalid);
    if(!o||typeof o!=='object')return;
    for(const key of Object.keys(o)){
      const v=o[key];
      if(key.toLowerCase()==='uri')check(typeof v==='string'&&
        /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z\d+/]+={0,2}$/.test(v),invalid);
      walk(v,depth+1);
    }
  }
  walk(doc,0);
  for(const view of doc.bufferViews){
    const offset=view?.byteOffset??0,len=view?.byteLength;
    check(view?.buffer===0&&Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(len)&&
      len>0&&len<=size-offset,invalid);
  }
  const dimensions={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
  for(const a of doc.accessors){
    check(a&&!a.sparse&&index(doc.bufferViews,a.bufferView)&&Object.hasOwn(dimensions,a.type),invalid);
    const view=doc.bufferViews[a.bufferView],offset=a.byteOffset??0;
    const width=dimensions[a.type]*({5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a.componentType]);
    const stride=view.byteStride??width;
    check(Number.isSafeInteger(a.count)&&a.count>0&&a.count<=maxModel&&Number.isSafeInteger(offset)&&offset>=0&&
      Number.isSafeInteger(stride)&&stride>=width&&stride<=252&&offset+stride*(a.count-1)+width<=view.byteLength,invalid);
  }
  for(const mesh of doc.meshes){
    check(count(mesh?.primitives),invalid);
    for(const p of mesh.primitives){
      const pos=p?.attributes?.POSITION;
      check(index(doc.accessors,pos)&&doc.accessors[pos].type==='VEC3'&&
        (p.indices===undefined||index(doc.accessors,p.indices)),invalid);
    }
  }
  check(index(doc.scenes,doc.scene??0),invalid);
  const roots=doc.scenes[doc.scene??0]?.nodes;
  check(count(roots),invalid);
  const seen=new Set();
  let visible=false;
  function descend(i,depth){
    check(index(doc.nodes,i)&&!seen.has(i)&&depth<256,invalid);
    seen.add(i);
    const node=doc.nodes[i];
    check(node&&Array.isArray(node.children??[])&&(node.mesh===undefined||index(doc.meshes,node.mesh)),invalid);
    if(node.mesh!==undefined)visible=true;
    for(const child of node.children??[])descend(child,depth+1);
  }
  for(const i of roots)descend(i,0);
  check(visible,invalid);
  check(Array.isArray(doc.images??[]),invalid);
  for(const image of doc.images??[])check(image&&(typeof image.uri==='string'||
    (index(doc.bufferViews,image.bufferView)&&['image/png','image/jpeg','image/webp','image/ktx2'].includes(image.mimeType))),invalid);
  return true;
}

function directory(path){
  check(typeof path==='string'&&resolve(path)===path&&path!==dirname(path)&&
    exists(path)?.isDirectory()&&fs.realpathSync(path)===path,'Choose a local folder without links.');
}
function stamp(s){return [s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');}
function read(path,limit=maxScene,sumOnly=false){
  const before=exists(path);
  check(before?.isFile()&&before.nlink===1&&before.size>0&&before.size<=limit&&fs.realpathSync(path)===path,
    'A file is missing, linked or too large. Refresh the project and review again.');
  const fd=fs.openSync(path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    check(stamp(fs.fstatSync(fd))===stamp(before));
    const sum=sumOnly?createHash('sha256'):null;
    const result=Buffer.alloc(sum?Math.min(before.size,MiB):before.size);
    let cursor=0;
    while(cursor<before.size){
      const n=fs.readSync(fd,result,sum?0:cursor,Math.min(before.size-cursor,result.length),cursor);
      check(n);cursor+=n;
      if(sum)sum.update(result.subarray(0,n));
    }
    check(stamp(fs.lstatSync(path))===stamp(before)&&fs.realpathSync(path)===path);
    return sum?sum.digest('hex'):result;
  }finally{fs.closeSync(fd);}
}
function project(root){
  directory(root);
  const s=fs.lstatSync(root);
  return sha([s.dev,s.ino,sha(read(join(root,'project.godot')))].join(':'));
}
const skip=/^(?:builds?|dist|out|exports?|node_modules|vendor|coverage|tests?|test-results|tools|docs|previews?|cache|history|backups?|artifacts|tmp|temp|__pycache__|.*\.app)$/i;
function safePart(s){return !!s&&!s.startsWith('.')&&!controls.test(s)&&!/[\\:"*?<>|]/.test(s);}
function scenePath(path){
  return typeof path==='string'&&path.length<=512&&/\.tscn$/.test(path)&&path.split('/').every(safePart);
}
function sceneFile(root,path){
  check(scenePath(path),'Choose a text scene in this project.');
  let dir=root;
  for(const part of path.split('/').slice(0,-1)){
    dir=join(dir,part);directory(dir);
    check(!skip.test(part)&&!exists(join(dir,'project.godot'))&&!exists(join(dir,'.gdignore')),'Choose a scene in the linked game.');
  }
  return join(root,path);
}
async function* files(root,strict=false){
  const queue=[''];
  let remaining=100000;
  for(const folder of queue){
    const dir=join(root,folder);
    directory(dir);
    if(folder&&(exists(join(dir,'project.godot'))||exists(join(dir,'.gdignore'))))continue;
    for await(const entry of await fs.promises.opendir(dir)){
      check(--remaining>=0,'This project is too large for a complete local scan.');
      if(entry.name.startsWith('.'))continue;
      const path=folder?folder+'/'+entry.name:entry.name;
      if(entry.isSymbolicLink()){
        check(!strict,'Check linked files in the game before undoing this import.');continue;
      }
      if(entry.isDirectory()){
        if(!skip.test(entry.name)){
          check(path.length<=512,'Project folder nesting is too deep.');
          queue.push(path);
        }
      }else if(entry.isFile())yield path;
    }
  }
}

// Only offer direct, named Godot 4 nodes. Inherited scenes, dynamic instances,
// modified children and nontrivial visual overrides need the game engineer.
const spatial=new Set(['Node3D','Marker3D','Area3D','StaticBody3D','AnimatableBody3D','RigidBody3D',
  'CharacterBody3D','VehicleBody3D','MeshInstance3D','Skeleton3D','BoneAttachment3D','Camera3D',
  'OmniLight3D','SpotLight3D','DirectionalLight3D','AudioStreamPlayer3D','SpringArm3D','PathFollow3D']);
const quoted=(line,key)=>line.match(new RegExp(' '+key+'="([^"\\\\]*)"'))?.[1];
function parse(content){
  const text=utf8.decode(content),eol=text.includes('\r\n')?'\r\n':'\n',lines=text.split(eol);
  check(lines.length<=50000&&!text.includes('\0')&&/^\[gd_scene [^\]]*\bformat=3(?: |\])/.test(lines[0]),
    'Choose a supported Godot 4 text scene.');
  const nodes=new Map(),models=new Set(),linked=new Set();
  let start=-1,end=lines.length,active;
  for(const [i,line] of lines.entries()){
    // Embedded GDScript can contain apparent section headers inside a multiline
    // string. Leave these scenes to the editor or engineer.
    if(/^\s*script\/source\s*=/.test(line))throw Error('This scene embeds script source. Choose Files only or another scene.');
    if(!line.startsWith('[')){
      if(active&&line.trim()&&!line.trimStart().startsWith(';')){
        if(/^script\s*=/.test(line))active.scripted=true;
        if(/^mesh\s*=\s*(?:Sub|Ext)Resource\("[\w-]+"\)\s*$/.test(line))active.mesh=i;
        else if(!/^(?:transform|position|rotation(?:_degrees)?|scale|visible)\s*=/.test(line))active.simple=false;
      }
      continue;
    }
    active=undefined;
    if(line.startsWith('[ext_resource ')&&quoted(line,'type')==='PackedScene'&&quoted(line,'path')?.endsWith('.glb'))
      models.add(quoted(line,'id'));
    if(line.startsWith('[connection ')||line.startsWith('[editable ')){
      for(const k of ['from','to','path'])linked.add(quoted(line,k));
      end=Math.min(end,i);
    }
    if(!line.startsWith('[node '))continue;
    check(i<end&&nodes.size<5000,'This scene needs a manual placement review.');
    const name=quoted(line,'name'),parent=quoted(line,'parent'),type=quoted(line,'type');
    const instance=line.match(/ instance=ExtResource\("([\w-]+)"\)/)?.[1];
    check(name&&!/[.\/@:"%\\]/.test(name)&&!controls.test(name)&&name.length<=200&&
      (start<0?!parent&&type:parent&&nodes.has(parent)),'Inherited or unusual scene hierarchy. Select Files only or another scene.');
    const path=!parent?'.':parent==='.'?name:parent+'/'+name;
    check(!nodes.has(path)&&path.length<=512,'Ambiguous scene hierarchy. Select another scene.');
    if(parent)nodes.get(parent).children=true;
    if(start<0)start=i;
    const model=!!instance&&models.has(instance);
    active={path,type:type||(model?'GLB':'Instance'),line:i,place:spatial.has(type),replace:false,model,
      scripted:false,simple:!!parent&&!/ (?:groups|instance_placeholder)=/.test(line)};
    nodes.set(path,active);
  }
  check(start>0,'No directly editable nodes in this scene.');
  for(const node of nodes.values()){
    node.replace=node.simple&&!node.children&&!linked.has(node.path)&&
      (node.model||node.type==='MeshInstance3D'&&node.mesh!==undefined);
  }
  return {eol,lines,start,end,nodes};
}
async function inspect(root){
  project(root);
  const scenes=[];
  let truncated=false,remaining=32*MiB,total=0;
  try{
    for await(const path of files(root)){
      if(!scenePath(path))continue;
      if(scenes.length>=256||total>=5000||remaining<=0){truncated=true;break;}
      try{
        const bytes=read(sceneFile(root,path));
        remaining-=bytes.length;
        const nodes=[];
        for(const {path,type,place,replace,scripted} of parse(bytes).nodes.values()){
          if(place||replace)nodes.push({path,type,place,replace,scripted});
        }
        if(nodes.length){scenes.push({path,nodes});total+=nodes.length;}
      }catch{truncated=true;}
    }
  }catch{truncated=true;}
  return {scenes:scenes.sort((a,b)=>a.path.localeCompare(b.path)),truncated};
}

const bucket='prop_dragon';
function destination(root){
  const folder=join(root,bucket);
  if(exists(folder)){
    directory(folder);
    check(!exists(join(folder,'.gdignore'))&&!exists(join(folder,'project.godot')),
      'The prop_dragon folder is ignored or belongs to another game.');
  }
  return folder;
}
function nameFor(root,name){
  check(typeof name==='string'&&name.trim()&&!controls.test(name)&&name.length<=180,'Choose a model name.');
  destination(root);
  let base=name.replace(/\.glb$/i,'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'_')
    .slice(0,64).replace(/^_+|_+$/g,'')||'model';
  if(/^(?:con|prn|aux|nul|com\d|lpt\d)$/.test(base))base='pd_'+base;
  for(let i=1;i<=1000;i++){
    const model=bucket+'/'+base+(i===1?'':'_'+i)+'.glb';
    if(!exists(join(root,model))&&!exists(join(root,model)+'.import'))return model;
  }
  throw Error('Choose a different model name. The destination is full.');
}
function transform(options){
  const {position=[0,0,0],rotation=[0,0,0],scale=1}=options;
  const triple=(a,max)=>Array.isArray(a)&&a.length===3&&[0,1,2].every(i=>Number.isFinite(a[i])&&Math.abs(a[i])<=max);
  check(triple(position,100000)&&triple(rotation,360)&&Number.isFinite(scale)&&scale>=0.001&&scale<=1000,
    'Check position, rotation and uniform scale.');
  // Godot uses YXZ Euler order. Transform3D serializes basis rows, then origin.
  const [x,y,z]=rotation.map(a=>a*Math.PI/180);
  const [cx,cy,cz]=[x,y,z].map(Math.cos),[sx,sy,sz]=[x,y,z].map(Math.sin);
  const basis=[cy*cz+sy*sx*sz,sy*sx*cz-cy*sz,sy*cx,
    cx*sz,cx*cz,-sx,cy*sx*sz-sy*cz,sy*sz+cy*sx*cz,cy*cx];
  return 'transform = Transform3D('+[...basis.map(n=>+((n*scale).toFixed(12))),...position].join(', ')+')';
}
function edit(before,options,model){
  const {node,mode}=options;
  const {eol,lines,end,nodes}=parse(before),target=nodes.get(node);
  check(target?.[mode],'This scene target needs a game engineer. Choose Files only or another node.');
  const id='pd_'+sha(model).slice(0,12);
  check(!before.includes('"'+id+'"')&&!before.includes('res://'+model),'A scene resource already uses this import path. Choose another model name.');
  const ext='[ext_resource type="PackedScene" path="res://'+model+'" id="'+id+'"]';
  const diff=[];
  function update(i,replacement){
    check(lines[i].length<=2048,'This node has a complex definition. Select another node.');
    diff.push('- '+lines[i],'+ '+replacement);
    lines[i]=replacement;
  }
  if(/ load_steps=\d+/.test(lines[0])){
    update(0,lines[0].replace(/ load_steps=(\d+)/,(_,n)=>' load_steps='+(Number(n)+1)));
  }
  diff.push('+ '+ext);
  const ref='instance=ExtResource("'+id+'")';
  if(mode==='replace'&&target.model){
    update(target.line,lines[target.line].replace(/instance=ExtResource\("[\w-]+"\)/,ref));
  }else{
    // For a direct mesh keep its node, path and transform intact. Only the
    // renderer changes. Physics and script siblings remain byte-identical.
    if(mode==='replace')update(target.mesh,'mesh = null');
    const child='PD_'+model.slice(bucket.length+1,-4);
    check(!nodes.has((node==='.'?'':node+'/')+child),'That node already exists. Choose another model name.');
    const inserted=['[node name="'+child+'" parent="'+node+'" '+ref+']'];
    if(mode==='place')inserted.push(transform(options));
    lines.splice(end,0,'',...inserted,'');
    diff.push(...inserted.map(line=>'+ '+line));
  }
  lines.splice(1,0,'',ext);
  const after=Buffer.from(lines.join(eol));
  check(after.length<=maxScene,'The resulting scene would exceed the 2 MiB limit.');
  parse(after);
  return {after,diff:diff.join('\n')};
}
function build(root,options){
  const config=project(root),{name,mode,scene,node,bytes,revision}=options;
  check(['files','place','replace'].includes(mode)&&
    (typeof revision==='string'&&revision.length<=128&&revision.trim()&&!controls.test(revision)||
      Number.isSafeInteger(revision)&&revision>0),'Select a model revision and import mode.');
  check(mode==='place'||[options.position,options.rotation,options.scale].every(v=>v===undefined),
    'Transform settings apply only to new placements.');
  check(mode!=='files'||scene===undefined&&node===undefined,'Files only does not edit scenes.');
  validate(bytes);
  const model=nameFor(root,name),source=sha(bytes);
  const changes=[{path:model,before:null,after:source,diff:'Add GLB · '+bytes.length+' bytes · v'+revision}];
  let before,after;
  if(mode!=='files'){
    before=read(sceneFile(root,scene));
    const editPlan=edit(before,options,model);
    after=editPlan.after;
    changes.push({path:scene,before:sha(before),after:sha(after),diff:editPlan.diff});
  }
  const result={model,mode,name,revision,source,files:changes,...(scene?{scene,node}:{})};
  return {before,after,config,result:{...result,digest:sha(JSON.stringify({root,config,result}))}};
}
async function plan(root,options){return build(root,options).result;}

// Publish complete files only. link() fails if an import name has been taken.
// Existing scenes use a checked replacement in the same directory.
function publish(path,bytes,expected=null,staged=null){
  const dir=dirname(path);
  directory(dir);
  const temp=join(dir,'.pd-'+randomUUID()+'.tmp');
  const fd=fs.openSync(temp,'wx',0o600);
  try{
    try{
      fs.writeFileSync(fd,bytes);
      if(expected)fs.fchmodSync(fd,fs.lstatSync(path).mode&0o777);
      fs.fsyncSync(fd);
    }finally{fs.closeSync(fd);}
    directory(dir);
    check(read(temp,maxModel,true)===sha(bytes));
    if(staged)staged(fs.lstatSync(temp));
    if(expected){
      check(sha(read(path))===expected);
      fs.renameSync(temp,path);
    }else fs.linkSync(temp,path);
  }finally{if(exists(temp))fs.unlinkSync(temp);}
}
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash=/^[a-f0-9]{64}$/;
function privateDir(store,create){
  if(!exists(store)){
    if(!create)return false;
    if(!exists(dirname(store)))privateDir(dirname(store),true);
    directory(dirname(store));fs.mkdirSync(store,{mode:0o700});
  }
  directory(store);
  const s=fs.lstatSync(store);
  check(process.platform==='win32'||s.uid===process.getuid()&&!(s.mode&0o077),
    'Check permissions on the private import backup folder.');
  return true;
}
function history(store){
  const file=join(store,'history.json');
  if(!privateDir(store,false)||!exists(file))return {file,rows:[],digest:null};
  const bytes=read(file),rows=JSON.parse(utf8.decode(bytes));
  check(Array.isArray(rows),'Check the local import history.');
  const last=rows.at(-1);
  if(last)check(uuid.test(last.id)&&hash.test(last.source)&&hash.test(last.config)&&hash.test(last.binaries)&&
    /^\d+:\d+$/.test(last.modelIdentity)&&/^prop_dragon\/[a-z0-9_]+\.glb$/.test(last.model)&&
    (last.mode==='files'?!last.scene:['place','replace'].includes(last.mode)&&
      scenePath(last.scene)&&hash.test(last.before)&&hash.test(last.after)),
    'Check the local import receipt before recovery.');
  return {file,rows,last,digest:sha(bytes)};
}
function commit(store,state){
  privateDir(store,false);
  const bytes=Buffer.from(JSON.stringify(state.rows));
  check(bytes.length<=maxScene,'Import history is full. Keep the private backups for recovery.');
  publish(state.file,bytes,state.digest);
}
function summary(row){
  if(!row)return null;
  const {id,model,mode,name,revision,source,scene,node}=row;
  return {id,model,mode,name,revision,source,...(scene?{scene,node}:{})};
}
async function status(store){return summary(history(store).last);}
function separate(root,store){
  check(typeof store==='string'&&resolve(store)===store&&root!==store&&
    !store.startsWith(root+sep)&&!root.startsWith(store+sep),'Backups must stay outside the linked game.');
}
// Godot's binary .scn/.res references cannot be searched as text. Existing
// resources cannot acquire a new dependency without a change to their file.
// Record the inventory before import, and check it again before removing a GLB.
async function binaryState(root){
  const items=[];
  for await(const path of files(root)){
    if(!/\.(scn|res)$/i.test(path))continue;
    const file=join(root,path),stat=fs.lstatSync(file);
    check(stat.isFile()&&stat.nlink===1&&fs.realpathSync(file)===file,'Check binary resources for links.');
    items.push(JSON.stringify([path,stamp(stat)]));
  }
  return sha(items.sort().join('\n'));
}
async function apply(root,store,options,digest,active=()=>true){
  separate(root,store);
  const binaries=await binaryState(root);
  check(await active(),'Project or session changed. Review the import again.');
  const {before,after,config,result}=build(root,options);
  check(result.digest===digest);
  const {model,scene,node,name,revision,source,mode}=result;
  const id=randomUUID(),row={id,root,config,model,mode,name,revision,source,binaries};
  privateDir(store,true);
  const state=history(store);
  if(scene){
    row.scene=scene;row.node=node;row.before=sha(before);row.after=sha(after);
    const backup=join(store,id+'.scene');
    publish(backup,before);
    check(sha(read(backup))===row.before,'Scene backup failed. The game was not changed.');
  }

  try{
    check(project(root)===config);
    const folder=destination(root);
    if(!exists(folder))fs.mkdirSync(folder);
    destination(root);
    const file=join(root,model);
    check(!exists(file+'.import')&&!exists(file));
    // Persist recovery before publishing the model. Bind its inode too, so
    // an interrupted attempt cannot later remove an unrelated identical copy.
    publish(file,options.bytes,null,stat=>{
      row.modelIdentity=stat.dev+':'+stat.ino;
      state.rows.push(row);commit(store,state);
    });
    check(read(file,maxModel,true)===source);
    if(scene){
      publish(sceneFile(root,scene),after,row.before);
      check(sha(read(sceneFile(root,scene)))===row.after);
    }
  }catch(error){
    if(!row.modelIdentity||history(store).last?.id!==row.id)throw error;
    throw Error('Import interrupted. Check the game files and use Undo import to recover the last batch.');
  }
  return summary(row);
}

// A second scene can refer to an imported model by file or by Godot's generated
// UID. Leave editor-owned import settings in place. Never delete a newer edit.
async function checkUses(root,row){
  const sidecar=join(root,row.model+'.import');
  const contents=exists(sidecar)?utf8.decode(read(sidecar)):'';
  const uid=contents.match(/\buid="(uid:\/\/[a-z0-9]+)"/i)?.[1];
  const name=row.model.split('/').at(-1).toLowerCase();
  let budget=128*MiB;
  for await(const path of files(root,true)){
    if(path===row.scene||path===row.model+'.import')continue;
    if(!/\.(tscn|tres|gd|cs|gdshader|gdshaderinc|gdextension|cfg|godot|json|ini|xml|txt|csv)$/i.test(path))continue;
    const file=join(root,path);
    if(!fs.lstatSync(file).size)continue;
    const bytes=read(file,8*MiB);
    budget-=bytes.length;
    check(budget>=0,'This project is too large to check every reference before undo.');
    const text=bytes.toString('utf8').toLowerCase();
    check(!text.includes(row.model)&&!text.includes('"'+name)&&!text.includes("'"+name)&&(!uid||!text.includes(uid)),'Another file refers to this model. Undo stopped to preserve its use in '+path+'.');
  }
}
async function undo(root,store,id,active=()=>true){
  separate(root,store);
  const state=history(store),row=state.last;
  check(row&&row.id===id&&row.root===root&&row.config===project(root),'Project or import history changed. Check the latest import.');
  destination(root);
  const model=join(root,row.model);
  const scene=row.scene&&sceneFile(root,row.scene);
  const backup=scene&&read(join(store,row.id+'.scene'));
  if(backup)check(sha(backup)===row.before,'The private scene backup no longer matches. Undo stopped.');
  function verify(){
    check(project(root)===row.config&&history(store).digest===state.digest,'Project, session or import history changed. Review again.');
    destination(root);
    const stat=exists(model);
    if(stat)check(stat.dev+':'+stat.ino===row.modelIdentity&&read(model,maxModel,true)===row.source,
      'The imported model changed. Undo stopped to preserve your edits.');
    if(scene){
      const hash=sha(read(sceneFile(root,row.scene)));
      check(hash===row.after||hash===row.before,'The scene changed. Undo stopped to preserve your edits.');
      return hash===row.after;
    }
    return false;
  }
  verify();
  if(exists(model)){
    await checkUses(root,row);
    check(await binaryState(root)===row.binaries,'Binary game resources changed. Verify their dependencies before removing this model.');
  }
  check(await active(),'Project or session changed. Review the import again.');
  const restore=verify();
  if(restore)publish(scene,backup,row.after);
  if(exists(model)){
    const stat=fs.lstatSync(model);
    check(stat.dev+':'+stat.ino===row.modelIdentity&&read(model,maxModel,true)===row.source);
    fs.unlinkSync(model);
  }
  state.rows.pop();commit(store,state);
  return summary(row);
}
module.exports={validate,inspect,plan,apply,status,undo};
