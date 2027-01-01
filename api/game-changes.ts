// Desktop main process only. No HTTP route accepts paths, replacement bytes,
// GDScript or an instruction to install a comparison.
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,constants,existsSync,fchmodSync,fstatSync,fsyncSync,lstatSync,mkdirSync,openSync,readFileSync,realpathSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve,sep} from 'node:path';
import {z} from 'zod';
import {matchesThrow,throwPaths} from './feedback-profiles';
import {flight,operation,render} from './feedback-render';
import {assetId,assetVersion,scan} from './scan';

const sha=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex');
const hash=z.string().regex(/^[0-9a-f]{64}$/);
const id=z.string().regex(/^[0-9a-f]{16}$/);
const choice=z.object({token:z.uuid(),digest:hash,key:hash}).strict();
const request=z.discriminatedUnion('action',[
  z.object({project:id,action:z.literal('apply'),items:z.array(choice).min(1).max(8)}).strict(),
  z.object({project:id,action:z.literal('undo')}).strict(),
  z.object({project:id,action:z.literal('status')}).strict()
]);
const approval=z.object({token:z.uuid(),key:hash,decision:z.literal('approved'),info:z.object({
  asset:z.string().regex(/^[a-f0-9]{24}$/),version:z.string(),source:hash,references:hash,digest:hash,
  operation,profile:flight.optional()
})});
type Choice=z.infer<typeof choice>;
type Change={path:string;before:Buffer;after:Buffer};
type Confirm=(message:string,detail:string,action:string)=>Promise<boolean>;
const receipt=z.object({id:z.uuid(),appliedAt:z.number().optional(),root:z.string(),reviews:z.array(z.object({token:z.uuid(),path:z.string()})).max(8).optional(),changes:z.array(z.object({path:z.string(),before:hash,after:hash})).min(1).max(8)});
// Keep completed restores separate from undoable work, in the same atomic file.
// Existing installations have only an array of active receipts.
const ledger=z.object({
  active:z.array(receipt),
  restores:z.array(receipt.extend({restoredAt:z.number()}))
});
type Activity={paths:string[];appliedAt?:number;restoredAt?:number};
const script='game/field_supplies.gd';
const originalScript='8adc858a75d7e240dfa1293e796e15a57f0536e875646b647502f139b7d50a3e';
export class InstallError extends Error{}
function check(value:unknown,message='Game or review changed. Refresh and review the latest version.'):asserts value{
  if(!value)throw new InstallError(message);
}
function safe(root:string,relative:string){
  const file=resolve(root,relative);
  check(file.startsWith(root+sep)&&file===root+sep+relative&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(relative));
  check(!relative.split('/').some(part=>part.startsWith('.'))&&realpathSync(file)===file);
  return file;
}
function read(path:string,max=24*1024*1024){
  check(realpathSync(path)===path);
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const a=fstatSync(fd);
    check(a.isFile()&&a.nlink===1&&a.size>0&&a.size<=max);
    const bytes=readFileSync(fd);
    check(bytes.length===a.size&&assetVersion(lstatSync(path))===assetVersion(a));
    return bytes;
  }finally{closeSync(fd);}
}
function atomic(path:string,data:Buffer,expected?:string){
  const dir=dirname(path);
  check(realpathSync(dir)===dir);
  const tmp=join(dir,'.pd-'+randomUUID()+'.tmp');
  const fd=openSync(tmp,'wx',0o600);
  try{
    try{
      writeFileSync(fd,data);
      if(expected)fchmodSync(fd,lstatSync(path).mode&0o777);
      fsyncSync(fd);
    }finally{closeSync(fd);}
    check(sha(read(tmp))===sha(data));
    check(expected?sha(read(path))===expected:!existsSync(path),'A file changed during installation. No newer edits were overwritten.');
    renameSync(tmp,path);
  }finally{if(existsSync(tmp))unlinkSync(tmp);}
}

// The raw GLB is shared by pickups, the hand rig and airborne props. Its
// animation is disabled on import. Adapt only the known airborne presentation.
function checkedScript(root:string){
  const before=read(safe(root,script));
  check(sha(before)===originalScript&&
    sha(read(safe(root,'game/field_gesture.gd')))==='2bbcb632c3b81b296ea08b4e12580a4cafc626bd1c7e9ef73bac091b84faaeb5'&&
    sha(read(safe(root,'game/throwables.gd')))==='f7c0973e8fafccb2c13d1b03950602c79eb5f2f7cadf58c9fac11a6b9b9a5840',
    'The Broadcast Zed flight code differs from the tested version. Review the adapter before applying.');
  return before;
}

function canPatchThrows(root:string){
  try{checkedScript(root);return true;}
  catch{return false;}
}

function soundRoutes(root:string){
  const path='catalog_swaps/sounds.json';
  if(!existsSync(join(root,path)))return {};
  const routes=JSON.parse(read(safe(root,path)).toString());
  check(routes&&typeof routes==='object'&&!Array.isArray(routes),'Review the game sound routes first.');
  return routes;
}

// Share catalog IDs only. A missing or unreadable status cannot establish
// eligibility. Apply reads the actual routes again before and after confirmation.
function compatibility(root:string){
  let redirectedSounds:string[]|null=null;
  try{
    redirectedSounds=Object.keys(soundRoutes(root)).filter(path=>/\.wav$/i.test(path)).map(assetId);
  }catch{/* A bad sound map must not block undo or unrelated model previews. */}
  return {canPatchThrows:canPatchThrows(root),redirectedSounds};
}

function releasePatch(root:string,times:number[]):Change{
  const before=checkedScript(root);
  const anchor='\t\t\tnode.root.rotation = Vector3(t.age*10.,t.age*6.,.37)';
  const code=[
    '# Copper release preview. Only airborne visuals change.',
    'var release_ms: int = ['+times.join(', ')+'][t.kind]',
    'if release_ms > 0:',
    '\tif not node.has("release_center"):',
    '\t\tvar mesh: MeshInstance3D = node.model.find_children("*","MeshInstance3D",true,false)[0]',
    '\t\tnode.release_center = mesh.transform * mesh.get_aabb().get_center()',
    '\t\tnode.flight_size = node.model.scale.x',
    '\tvar blend := smoothstep(0.0, float(release_ms), float(t.age) * 1000.0)',
    '\tvar size := lerpf(0.42, float(node.flight_size), blend)',
    '\tnode.model.scale = Vector3.ONE * size',
    '\tnode.model.position = -node.release_center * size'
  ];
  check(before.toString().split(anchor).length===2);
  return {path:script,before,after:Buffer.from(before.toString().replace(anchor,[anchor,...code].join('\n\t\t\t')))};
}

async function prepare(root:string,items:Choice[],lookup:(c:Choice)=>Promise<unknown>){
  const doc=await scan(root);
  const changes:Change[]=[],summary:string[]=[],seen=new Set<string>();
  const times=[0,0,0],reviews:{token:string;path:string}[]=[];
  let total=0;
  for(const item of items){
    const {info,token,key}=approval.parse(await lookup(item));
    check(token===item.token&&key===item.key&&item.digest===info.digest&&!seen.has(info.asset));
    seen.add(info.asset);
    const asset=doc.assets.find(a=>a.id===info.asset);
    check(asset&&asset.version===info.version);
    const refs=Object.entries(asset.referenceVersions??{}).sort();
    check(sha(JSON.stringify(refs))===info.references);
    const before=read(safe(root,asset.path));
    check((total+=before.length)<=64*1024*1024&&sha(before)===info.source);
    const {candidate,summary:description}=render(before,info.operation,info.profile);
    check(sha(candidate)===info.digest);
    if(info.operation[0]==='release'){
      const kind=throwPaths.indexOf(asset.path);
      check(matchesThrow(asset.path,info.profile)&&Number.isInteger(info.operation[1]),
        'Only supported Broadcast Zed throws with the reviewed hand and flight settings can be applied.');
      times[kind]=info.operation[1];
    }else{
      check(!info.profile&&/\.wav$/i.test(asset.path));
      check(!Object.hasOwn(soundRoutes(root),asset.path),'This cue is redirected. Review its active game route first.');
      changes.push({path:asset.path,before,after:candidate});
    }
    reviews.push({token,path:info.profile?script:asset.path});
    summary.push(asset.path+' — '+description);
  }
  if(times.some(Boolean))changes.push(releasePatch(root,times));
  return {summary,changes,reviews};
}

function records(changes:Change[]){
  return changes.map(c=>({path:c.path,before:sha(c.before),after:sha(c.after)}));
}
export async function gameChanges(home:string,input:unknown,lookup:(c:Choice)=>Promise<unknown>,confirm:Confirm,active:()=>boolean){
  const req=request.parse(input);
  check(active()&&realpathSync(home)===home);
  const registered=()=>JSON.parse(read(join(home,'projects.json')).toString())[req.project];
  const root=registered();
  check(typeof root==='string'&&root!=='/'&&root!==home&&realpathSync(root)===root&&!home.startsWith(root+sep)&&!root.startsWith(home+sep));
  const config=sha(read(safe(root,'project.godot')));
  const store=join(home,'feedback-changes',req.project);
  const dir=dirname(store);
  for(const d of [dir,store]){
    if(!existsSync(d)){
      if(req.action==='status')return {...compatibility(root),undo:[] as string[],installed:[] as string[],reviewAgain:[] as string[],restoredTokens:[] as string[],activity:[] as Activity[],files:[] as {path:string;state:string}[]};
      check(req.action==='apply','No matching feedback backup for this game.');
      mkdirSync(d,{mode:0o700});
    }
    const s=lstatSync(d);
    check(realpathSync(d)===d&&s.isDirectory()&&!(s.mode&0o077)&&s.uid===process.getuid?.());
  }
  const index=join(store,'history.json');
  const history=existsSync(index)?read(index):undefined;
  const stored=history?JSON.parse(history.toString()):[];
  const {active:stack,restores}=ledger.parse(Array.isArray(stored)?{active:stored,restores:[]}:stored);
  const last=stack.at(-1);
  const status=()=>{
    const files:{path:string;state:string}[]=[];
    const installed:string[]=[],reviewAgain:string[]=[],restoredTokens:string[]=[],activity:Activity[]=[];
    const seen=new Set<string>();
    // Check each path once. An older batch can still be active when a
    // subsequent edit to the same file was undone.
    const record=(batch:z.infer<typeof receipt>,restoredAt?:number)=>{
      if(batch.root!==root)return;
      activity.push({paths:batch.changes.map(c=>c.path),appliedAt:batch.appliedAt,restoredAt});
      for(const change of batch.changes){
        if(seen.has(change.path))continue;
        seen.add(change.path);
        // The library scan may still describe the previous file. Report only the
        // reviews tied to this write, so a new proposal for the same path stays distinct.
        const tokens=(batch.reviews??[]).filter(r=>r.path===change.path).map(r=>r.token);
        try{
          const digest=sha(read(safe(root,change.path)));
          let state='Changed on disk';
          if(restoredAt!==undefined){
            if(digest===change.before){state='Original restored';restoredTokens.push(...tokens);}
          }else if(digest===change.after){
            state='Applied';installed.push(...tokens);
          }else if(digest===change.before)state='Original on disk';
          if(state==='Changed on disk')reviewAgain.push(...tokens);
          files.push({path:change.path,state});
        }catch{
          reviewAgain.push(...tokens);
          files.push({path:change.path,state:'Needs review'});
        }
      }
    };
    for(const batch of [...stack].reverse())record(batch);
    for(const batch of [...restores].reverse())record(batch,batch.restoredAt);
    activity.sort((a,b)=>(b.restoredAt??b.appliedAt??0)-(a.restoredAt??a.appliedAt??0));
    return {...compatibility(root),undo:last?.root===root?last.changes.map(c=>c.path):[],installed,reviewAgain,restoredTokens,files,activity};
  };
  if(req.action==='status')return status();
  const guard=()=>check(active()&&registered()===root&&config===sha(read(safe(root,'project.godot')))&&
    (history?read(index).equals(history):!existsSync(index)),'Project or session changed. Reopen Feedback.');
  let expected=history&&sha(history);
  const save=()=>{
    const data=Buffer.from(JSON.stringify({active:stack,restores}));
    atomic(index,data,expected);
    expected=sha(data);
  };
  if(req.action==='undo'){
    check(last&&last.root===root,'No matching feedback backup for this game.');
    const restore=()=>last.changes.map(c=>{
      check(/\.wav$/i.test(c.path)||c.path===script&&c.before===originalScript);
      const file=safe(root,c.path),now=sha(read(file));
      check(now===c.after||now===c.before,'A game file has since changed. Undo stopped to preserve the newer edit.');
      const bytes=read(join(store,c.before));
      check(sha(bytes)===c.before);
      return {file,bytes,changed:now===c.after,expected:c.after};
    });
    restore();
    if(!await confirm('Undo the last feedback batch?',root+'\n\n'+last.changes.map(c=>c.path).join('\n')+'\n\nRestore these files from the private backup. Reopen the project afterward.','Restore files'))return {...status(),cancelled:true};
    guard();
    for(const item of restore())if(item.changed)atomic(item.file,item.bytes,item.expected);
    for(const c of last.changes)check(sha(read(safe(root,c.path)))===c.before);
    stack.pop();
    restores.push({...last,restoredAt:Date.now()});
    if(restores.length>50)restores.shift();
    save();
    return {...status(),restored:last.changes.length};
  }
  const build=()=>prepare(root,req.items,lookup);
  const plan=await build();
  const details=[root,plan.summary.join('\n'),'Files to change\n'+plan.changes.map(c=>c.path).join('\n'),
    'Close Godot and the running game first. WAV changes affect every use. Throws change airborne presentation only. A private backup is saved for Undo.'].join('\n\n');
  if(!await confirm('Apply approved feedback to this game?',details,'Apply to game'))return {...status(),cancelled:true};
  const fresh=await build();
  check(JSON.stringify(records(fresh.changes))===JSON.stringify(records(plan.changes)));
  guard();
  for(const c of fresh.changes){
    const backup=join(store,sha(c.before));
    if(!existsSync(backup))atomic(backup,c.before);
    check(read(backup).equals(c.before));
  }
  // Persist undo before the first replacement, including interrupted batches.
  const batch:z.infer<typeof receipt>={id:randomUUID(),root,reviews:fresh.reviews,changes:records(fresh.changes)};
  stack.push(batch);save();
  const written:Change[]=[];
  try{
    for(const c of fresh.changes){
      atomic(safe(root,c.path),c.after,sha(c.before));
      written.push(c);
    }
    for(const c of written)check(read(safe(root,c.path)).equals(c.after));
    batch.appliedAt=Date.now();
    save();
  }catch{
    for(const c of written.reverse()){
      try{atomic(safe(root,c.path),c.before,sha(c.after));}catch{/* Preserve a later edit and the recovery record. */}
    }
    throw new InstallError('Installation interrupted. Check the game files and use Undo last batch to finish recovery.');
  }
  return {...status(),applied:req.items.length};
}
