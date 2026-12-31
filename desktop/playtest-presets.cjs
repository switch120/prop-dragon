'use strict';
const fs=require('node:fs');
const {open,realpath,opendir}=require('node:fs/promises');
const {join}=require('node:path');
const {createHash,randomUUID}=require('node:crypto');

// Only boolean user switches consumed by project code. The renderer can choose
// detected IDs but never supplies arguments, paths, executables or shell text.
const flagPattern=/^--[a-zA-Z][a-zA-Z0-9_-]{0,47}$/;
const digest=text=>createHash('sha256').update(text).digest('hex').slice(0,24);
const optionId=flag=>'o-'+digest(flag);
const optionKey=id=>typeof id==='string'&&/^o-[0-9a-f]{24}$/.test(id);
const customKey=id=>typeof id==='string'&&/^p-[0-9a-f]{24}$/.test(id);
const validName=name=>typeof name==='string'&&name.length<=40&&name.trim()===name&&name.length>0&&
  !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)&&name.toLowerCase()!=='standard';
const validOptions=ids=>Array.isArray(ids)&&ids.length>=1&&ids.length<=8&&new Set(ids).size===ids.length&&Array.from(ids).every(optionKey);
function validChange(change){
  if(!change||typeof change!=='object'||Array.isArray(change))return false;
  const {action,id,name,options}=change,count=Object.keys(change).length;
  if(action==='select')return count===2&&(id==='standard'||customKey(id)||optionKey(id));
  if(action==='delete')return count===2&&customKey(id);
  return action==='save'&&validName(name)&&validOptions(options)&&(count===3&&id===undefined||count===4&&customKey(id));
}

async function textFile(root,path,limit){
  const file=join(root,path);
  if(await realpath(file)!==file)throw Error();
  const fd=await open(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const stat=await fd.stat();
    if(!stat.isFile()||stat.nlink!==1||stat.size>limit)throw Error();
    const data=Buffer.alloc(stat.size);
    if((await fd.read(data,0,stat.size,0)).bytesRead!==stat.size)throw Error();
    return data.toString('utf8');
  }finally{await fd.close();}
}

// Recognize common GDScript membership tests without evaluating the project.
// Ignore comments, multiline text, unrelated literals and engine arguments.
function handlers(source){
  const found=new Map();
  if(!source.includes('get_cmdline_user_args'))return found;
  const args=new Set();
  let multiline='',iterator,match;
  const lines=source.split('\n');
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    const tokens=[];
    for(let j=0;j<line.length;){
      if(multiline){
        const end=line.indexOf(multiline,j);
        if(end<0)break;
        j=end+3;multiline='';continue;
      }
      const c=line[j++];
      if(c==='#')break;
      if(c==="'"||c==='"'){
        if(line[j]===c&&line[j+1]===c){multiline=c.repeat(3);j+=2;continue;}
        const start=j;
        while(j<line.length&&line[j]!==c)j+=line[j]==='\\'?2:1;
        const value=line.slice(start,j);
        tokens.push(line[j++]===c&&flagPattern.test(value)?value:'?');
      }else if(/[\w]/.test(c)){
        const start=j-1;
        while(j<line.length&&/[\w]/.test(line[j]))j++;
        tokens.push(line.slice(start,j));
      }else if(!/\s/.test(c))tokens.push(c);
    }
    if(!tokens.length)continue;
    const indent=line.search(/\S/);
    if(iterator&&indent<=iterator.indent)iterator=undefined;
    if(match&&indent<=match.indent)match=undefined;
    if(tokens[0]==='func'||tokens[0]==='static'&&tokens[1]==='func')args.clear();
    const record=flag=>{
      if(flagPattern.test(flag)&&!found.has(flag))found.set(flag,i+1);
    };
    const endAt=j=>tokens[j]==='OS'&&tokens[j+1]==='.'&&tokens[j+2]==='get_cmdline_user_args'&&tokens[j+3]==='('&&tokens[j+4]===')'?j+5:
      args.has(tokens[j])?j+1:0;
    const eq=tokens.indexOf('='),variable=tokens[0]==='var'||tokens[0]==='const'?tokens[1]:tokens[0];
    if(eq>0&&tokens[eq+1]!=='='&&/^\w+$/.test(variable)){
      if(endAt(eq+1)===tokens.length)args.add(variable);
      else args.delete(variable);
    }
    // Follow a local loop variable only inside the loop. Match arms must be
    // direct children, not unrelated strings inside a nested match or branch.
    if(tokens[0]==='for'){
      const index=tokens.indexOf('in');
      if(index>1&&tokens.at(-1)===':'&&endAt(index+1)===tokens.length-1){
        iterator={name:tokens[1],indent};
      }
    }
    if(iterator&&tokens[0]==='match'&&tokens[1]===iterator.name&&tokens[2]===':'){
      match={indent};
    }else if(iterator&&match){
      match.arm??=indent;
      if(indent===match.arm&&tokens[1]===':')record(tokens[0]);
    }
    for(let j=0;j<tokens.length;j++){
      if(iterator&&tokens[j]===iterator.name){
        if(tokens[j+1]==='='&&tokens[j+2]==='='&&[undefined,':',')','and','or'].includes(tokens[j+4]))record(tokens[j+3]);
        if(tokens[j-1]==='='&&tokens[j-2]==='='&&[undefined,':',')','and','or'].includes(tokens[j+1]))record(tokens[j-3]);
      }
      const end=endAt(j);
      if(!end)continue;
      const flag=tokens[j-1]==='in'?tokens[j-2]:
        tokens[end]==='.'&&tokens[end+1]==='has'&&tokens[end+2]==='('&&tokens[end+4]===')'?tokens[end+3]:null;
      record(flag);
    }
  }
  return found;
}

function readmeNote(readme,flag){
  const line=readme.split('\n').find(text=>text.split(/[^\w-]+/).includes(flag));
  if(!line)return;
  const at=line.indexOf(flag),start=line.lastIndexOf('. ',at);
  return line.slice(start<0?0:start+2).replace(/[`*]|[\p{Cc}\p{Cf}]/gu,'').slice(0,320);
}

async function discover(root){
  const options=new Map(),dirs=[''];
  const skip=/^(?:builds?|dist|out|exports?|node_modules|vendor|coverage|tests?|test-results|tools|docs|previews?|cache|history|backups?|artifacts|tmp|temp|.*\.app)$/i;
  let entries=0,files=0,remaining=16*1024*1024,limited=false;
  outer:while(dirs.length){
    const path=dirs.shift(),folder=join(root,path);
    try{
      if(await realpath(folder)!==folder)continue;
      const list=[];
      for await(const entry of await opendir(folder)){
        if(++entries>30000){limited=true;break outer;}
        if(entry.name.startsWith('.')||entry.isSymbolicLink()||/[\\\p{Cc}\p{Cf}]/u.test(entry.name))continue;
        list.push(entry);
      }
      if(path&&list.some(e=>e.name==='project.godot'))continue;
      list.sort((a,b)=>a.name<b.name?-1:1);
      for(const entry of list){
        const source=join(path,entry.name);
        if(entry.isDirectory()&&!skip.test(entry.name)){
          if(dirs.length<2048&&source.length<220)dirs.push(source);else limited=true;
        }
        if(!entry.isFile()||!source.endsWith('.gd'))continue;
        if(++files>2048||!remaining||options.size>=64){limited=true;break outer;}
        try{
          const text=await textFile(root,source,Math.min(remaining,1024*1024));
          remaining-=Buffer.byteLength(text);
          for(const [flag,line] of handlers(text)){
            const id=optionId(flag);
            if(options.has(id))continue;
            if(options.size>=64){limited=true;break outer;}
            const label=flag.slice(2).replace(/[-_]+/g,' ').trim().replace(/^./,c=>c.toUpperCase());
            options.set(id,{id,flag,label,source,line});
          }
        }catch{limited=true;}
      }
    }catch{limited=true;}
  }
  if(options.size){
    const readme=await textFile(root,'README.md',256*1024).catch(()=>'');
    for(const item of options.values())item.note=readmeNote(readme,item.flag);
  }
  return {options:[...options.values()],limited};
}

const validSaved=p=>customKey(p?.id)&&validName(p.name)&&validOptions(p.options);
function readSettings(path,root){
  try{
    const stat=fs.lstatSync(path);
    if(stat.isFile()&&stat.nlink===1&&stat.size<=65536&&stat.uid===process.getuid()&&!(stat.mode&0o077)){
      const saved=JSON.parse(fs.readFileSync(path,'utf8'));
      if(saved.root===root){
        if(saved.version===2&&Array.isArray(saved.custom)&&saved.custom.length<=32&&saved.custom.every(validSaved)){
          return {selected:saved.selected,custom:saved.custom.map(({id,name,options})=>({id,name,options}))};
        }
        // 0.30.36 had exactly one non-default choice. Migrate that preference
        // as a regular editable preset, still subject to real handler detection.
        if(saved.version===undefined&&saved.preset==='open-routes'){
          const id='p-'+digest('v1');
          return {selected:id,custom:[{id,name:'Unlocked solo',options:[optionId('--'+saved.preset)]}]};
        }
      }
    }
  }catch{/* A new project or unreadable preference starts in Standard. */}
  return {selected:'standard',custom:[]};
}
async function presets(path,root,change,active=()=>true){
  if(change!==undefined&&!validChange(change))throw Error();
  const {options,limited}=await discover(root);
  const detected=new Set(options.map(o=>o.id));
  const config=readSettings(path,root);
  if(change){
    const {action,id,name,options:ids}=change;
    const index=config.custom.findIndex(p=>p.id===id);
    if(action==='select'){
      if(id!=='standard'&&!detected.has(id)&&index<0)throw Error();
      config.selected=id;
    }else if(action==='delete'){
      if(index<0)throw Error();
      config.custom.splice(index,1);
      if(config.selected===id)config.selected='standard';
    }else{
      if(id&&index<0||!id&&config.custom.length>=32||!ids.every(key=>detected.has(key)))throw Error();
      if(config.custom.some(p=>p.id!==id&&p.name.toLowerCase()===name.toLowerCase()))throw Error();
      config.selected=id||'p-'+digest(randomUUID());
      config.custom.splice(index<0?config.custom.length:index,index<0?0:1,{id:config.selected,name,options:ids});
    }
  }
  const choices=[{id:'standard',name:'Standard',options:[],available:true},
    ...config.custom.map(p=>({...p,available:p.options.every(id=>detected.has(id))})),
    ...options.map(o=>({id:o.id,name:o.label,options:[o.id],available:true}))];
  const missing=!choices.some(p=>p.id===config.selected&&p.available);
  if(change){
    if(!active()||missing&&change.action==='select')throw Error();
    const temp=path+'.'+randomUUID();
    fs.writeFileSync(temp,JSON.stringify({version:2,root,...config}),{flag:'wx',mode:0o600});
    try{fs.renameSync(temp,path);}finally{fs.rmSync(temp,{force:true});}
  }
  return {selected:missing?'standard':config.selected,presets:choices,options,limited,missing};
}

// Freeze exactly the verified flags shown in the confirmation. Renaming a
// preset does not change comparisons. Changing its options does.
function launchPreset(state){
  const selected=state.presets.find(p=>p.id===state.selected);
  const evidence=selected.options.map(id=>state.options.find(o=>o.id===id));
  const flags=evidence.map(o=>o.flag).sort();
  const preset=!flags.length?'standard':flags.length===1&&flags[0]!=='--standard'?flags[0].slice(2):'~'+digest(flags.join(' '));
  const note=state.missing?'Saved options unavailable. Launching Standard without extra options.':
    flags.length?selected.name+' · '+flags.join(' '):'Standard · No extra game options.';
  return {flags,evidence,note:'\n\n'+note,report:{preset,presetName:selected.name}};
}
async function verifyPreset(root,preset){
  for(const {source,flag} of preset.evidence){
    if(!handlers(await textFile(root,source,1024*1024)).has(flag))throw Error();
  }
}
module.exports={validChange,presets,launchPreset,verifyPreset,discover};
