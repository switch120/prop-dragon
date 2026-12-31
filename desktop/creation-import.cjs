'use strict';
// Only the trusted host resolves a game directory or opens a save picker.
// Plugin tickets are suggestions. A ticket never authorizes a write.
const path=require('node:path');
const fs=require('node:fs/promises');
const {registered}=require('./game-runner.cjs');
const placement=require('./creation-placement.cjs');
const inbox=require('./creation-inbox.cjs');
const {randomUUID}=require('node:crypto');
const id=v=>typeof v==='string'&&/^[a-f0-9]{16}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const text=(v,n)=>typeof v==='string'&&!!v.trim()&&v.length<=n&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(v);
const triple=(v,limit)=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>Number.isFinite(v[i])&&Math.abs(v[i])<=limit);
function valid(v){
  if(!v||typeof v!=='object'||Array.isArray(v))return false;
  const only=(...keys)=>Object.keys(v).every(k=>k==='action'||keys.includes(k));
  const model=()=>text(v.name,180)&&v.bytes instanceof Uint8Array&&v.bytes.byteLength>19&&v.bytes.byteLength<=128*1024**2&&
    Number.isSafeInteger(v.revision)&&v.revision>0;
  if(v.action==='save')return only('bytes','name','revision')&&model();
  if(!id(v.project))return false;
  switch(v.action){
    case 'status':case 'inspect':return only('project');
    case 'dismiss':return only('project','id')&&uuid(v.id);
    case 'undo':case 'apply':return only('project','id')&&uuid(v.id);
    case 'plan':{
      if(!model()||v.request!==undefined&&!uuid(v.request))return false;
      const keys=['project','name','bytes','revision','mode','request'];
      if(v.mode==='files')return only(...keys);
      if(!text(v.scene,512)||!text(v.node,512))return false;
      keys.push('scene','node');
      if(v.mode==='replace')return only(...keys);
      return v.mode==='place'&&only(...keys,'position','rotation','scale')&&triple(v.position,100000)&&
        triple(v.rotation,360)&&Number.isFinite(v.scale)&&v.scale>=0.001&&v.scale<=1000;
    }
    default:return false;
  }
}
async function save(ctx,arg){
  placement.validate(arg.bytes);
  const name=arg.name.replace(/\.glb$/i,'').replace(/[^\p{L}\p{N} _-]/gu,'_').trim().slice(0,90)||'Model';
  const file=await ctx.choose(name+'-v'+arg.revision+'.glb');
  if(!file||!ctx.active())return {cancelled:true};
  if(path.extname(file).toLowerCase()!=='.glb')throw Error('Choose a .glb filename.');
  const dir=await fs.realpath(path.dirname(file));
  for(let parent=dir;;parent=path.dirname(parent)){
    const marker=await fs.lstat(path.join(parent,'project.godot')).catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(marker)throw Error('Choose a location outside a Godot project. Use Import into Godot to add the model to a game.');
    if(parent===path.dirname(parent))break;
  }
  if(!ctx.active())throw Error('Studio closed.');
  const target=path.join(dir,path.basename(file));
  const handle=await fs.open(target,'wx',0o600).catch(e=>{
    if(e.code==='EEXIST')throw Error('That file already exists. Choose a new name to keep both copies.');
    throw e;
  });
  try{await handle.writeFile(arg.bytes);await handle.sync();}finally{await handle.close();}
  return {saved:path.basename(file)};
}
function importer(){
  let pending,timer;
  const reset=()=>{clearTimeout(timer);pending=undefined;};
  async function run(ctx,arg){
    if(!ctx.active()||!valid(arg))throw Error('Invalid import request.');
    if(arg.action==='save')return save(ctx,arg);
    const {project,action}=arg;
    const {root}=await registered(ctx.home,project);
    const current=async()=>ctx.active()&&(await registered(ctx.home,project)).root===root;
    const folder=path.join(ctx.home,'creation-imports',project);
    if(action==='status')return {requests:await inbox.list(root,ctx.appData),last:await placement.status(folder)};
    if(action==='inspect')return placement.inspect(root);
    if(action==='dismiss'){
      if(await current())await inbox.dismiss(root,ctx.appData,arg.id);
      return {};
    }
    const ticket=async key=>(await inbox.list(root,ctx.appData)).find(r=>r.id===key);
    if(action==='plan'){
      reset();
      const {action,project,request,...options}=arg;
      const item=request?await ticket(request):null;
      if(request&&(!item||item.creation.trim().toLowerCase()!==options.name.trim().toLowerCase()||
        item.revision!==undefined&&item.revision!==options.revision))
        throw Error('The request expired or the model or revision differs. Choose the requested version or start a separate import.');
      const plan=await placement.plan(root,options);
      if(!await current())throw Error('The project changed. Review again.');
      const token=randomUUID();
      pending={token,plan,options,item,root,active:ctx.active};
      timer=setTimeout(reset,10*60*1000);timer.unref();
      return {plan:{...plan,id:token}};
    }
    if(action==='undo'){
      const last=await placement.status(folder);
      if(!last||last.id!==arg.id)throw Error('Import history changed. Refresh before undoing.');
      if(!await ctx.confirm('Undo this Godot import?',root+'\n\nRemove '+last.model+(last.scene?' and restore '+last.scene:'')+
        '. Close the Godot editor first. Later edits can prevent undo.','Undo import'))return {cancelled:true};
      if(!await current())throw Error('The project changed.');
      await ctx.idle();
      const undone=await placement.undo(root,folder,arg.id,current);
      reset();
      return {undone};
    }
    const job=pending;
    if(!job||job.token!==arg.id||job.root!==root||!job.active())throw Error('This preview expired. Review the files again.');
    const {plan,options,item}=job;
    const details=options.name+' · v'+options.revision+'\n'+root+'\n\n'+plan.files.map(f=>(f.before?'Edit ':'Add ')+f.path).join('\n')+
      (options.node?'\nTarget node · '+options.node:'')+'\n\nClose the Godot editor first. Desktop will back up affected files.';
    if(!await ctx.confirm('Apply this import to the game?',details,'Apply to game'))return {cancelled:true};
    await ctx.idle();
    if(pending!==job||!job.active()||!await current()||item&&JSON.stringify(await ticket(item.id))!==JSON.stringify(item))
      throw Error('The project or request changed. Review again.');
    reset();
    const installed=await placement.apply(root,folder,options,plan.digest,current);
    let notice='';
    if(item)try{await inbox.dismiss(root,ctx.appData,item.id);}catch{notice='Imported. Dismiss the completed request manually.';}
    return {installed,notice};
  }
  return {run,reset};
}
module.exports={valid,importer};
