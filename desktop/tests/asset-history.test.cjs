'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join,dirname}=require('node:path');
const {tmpdir}=require('node:os');
const {createHash}=require('node:crypto');
const {createHistory,validHistoryRequest}=require('../asset-history.cjs');

const GiB=1024**3;
const project='0123456789abcdef', other='abcdef0123456789';
const digest=value=>createHash('sha256').update(value).digest('hex').slice(0,24);
const model='models/hero.glb', sound='audio/hit.wav';
const hero=digest(model),hit=digest(sound);
function glb(label){
  const scene=JSON.stringify({asset:{version:'2.0'},scenes:[{name:label}]});
  const data=Buffer.from(scene.padEnd(Math.ceil(scene.length/4)*4));
  const head=Buffer.alloc(20);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(20+data.length,8);
  head.writeUInt32LE(data.length,12);head.write('JSON',16);
  return Buffer.concat([head,data]);
}
const original=glb('first'),changed=glb('other');
const wave=Buffer.from('524946462800000057415645666d74201000000001000100401f0000803e000002001000646174610400000000000000','hex');

function setup(t){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'pd-history-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const roots={[project]:join(base,'Game One'),[other]:join(base,'Game Two')};
  const sources={[project]:new Set(),[other]:new Set()};
  for(const root of Object.values(roots)){
    fs.mkdirSync(root);
    fs.writeFileSync(join(root,'project.godot'),'[application]\nconfig/name="History fixture"\n');
  }
  function profile(name){
    const home=join(base,name);
    fs.mkdirSync(home,{mode:0o700});
    fs.writeFileSync(join(home,'projects.json'),JSON.stringify(roots));
    return home;
  }
  const ctx={
    home:profile('profile'),active:()=>true,
    async catalog(id){
      const assets=[];
      for(const path of sources[id]){
        const info=fs.lstatSync(join(roots[id],path),{throwIfNoEntry:false});
        if(!info)continue;
        const version=digest([info.dev,info.ino,info.size,info.mtimeMs,info.ctimeMs].join(':'));
        assets.push({id:digest(path),kind:path.endsWith('.glb')?'model':'sound',
          path,bytes:info.size,mtime:info.mtimeMs,version,aliases:[]});
      }
      return {id,revision:digest(JSON.stringify(assets)),assets,failed:false};
    },
    confirm:async()=>assert.fail('Unexpected confirmation'),
    savePath:async()=>assert.fail('Unexpected Save As')
  };
  let clock=Date.now(),history;
  const f={
    root:roots[project],base,ctx,profile,free:20*GiB,
    restart(){history=createHistory({now:()=>clock,freeBytes:async()=>f.free});},
    put(path,data,id=project){
      const file=join(roots[id],path);
      fs.mkdirSync(dirname(file),{recursive:true});
      fs.writeFileSync(file,data);
      sources[id].add(path);
      return file;
    },
    request(action,params={}){return history.request(ctx,{project,action,...params});},
    status(asset=hero,id=project){return f.request('status',{project:id,asset});},
    async poll(times=3,step=10_000){
      for(let i=0;i<times;i++){clock+=step;await history.poll(ctx);}
    }
  };
  f.restart();
  f.put(model,original);
  f.put(sound,wave);
  return f;
}

test('history requests reject arbitrary paths, unknown actions and invalid limits',()=>{
  const {permits}=require('../host.cjs');
  const status={project,action:'status'};
  const gate=(page,online,authenticated)=>permits(page,'boot','studio',online,'assetHistory',status,authenticated);
  assert(gate('studio',true,true));
  assert(!gate('studio',true,false));
  assert(!gate('studio',false,true));
  assert(!gate('boot',true,true));
  assert(validHistoryRequest(status));
  assert(validHistoryRequest({project,action:'track',asset:hero,enabled:true}));
  assert(validHistoryRequest({project,action:'limit',gib:5}));
  for(const arg of [null,{},'status',{project:'../game',action:'status'},
    {project,action:'scope',scope:'unsafe'},{project,action:'delete',asset:hero},
    {project,action:'track',asset:model,enabled:true},{project,action:'track',asset:hero,enabled:'yes'},
    {project,action:'track',enabled:true},{project,action:'status',path:model},
    {project,action:'restore',asset:hero,revision:'../blobs'},
    ...[0,-1,1.5,NaN,Infinity,101,'5'].map(gib=>({project,action:'limit',gib}))]){
    assert(!validHistoryRequest(arg),JSON.stringify(arg));
  }
});

test('history starts off, selected assets survive restart and unchanged bytes never add a revision',async t=>{
  const f=setup(t);
  await f.poll();
  const initial=await f.status();
  assert.equal(initial.limit,3*GiB);assert.equal(initial.reserve,10*GiB);
  assert.equal(initial.scope,'off');assert.equal(initial.revisions.length,0);
  await f.request('track',{asset:hero,enabled:true});
  await f.poll();
  const first=await f.status();
  assert.equal(first.scope,'selected');assert.equal(first.revisions.length,1);
  assert.equal(first.items.find(i=>i.id===hero).state,'protected');
  assert.equal((await f.status(hit)).revisions.length,0);
  f.restart();
  f.put(model,original);
  await f.poll();
  assert.deepEqual((await f.status()).revisions,first.revisions);
  f.put(model,glb('draft'));await f.poll(1);
  f.put(model,changed);await f.poll();
  const {revisions}=await f.status();
  assert.equal(revisions.length,2);
  assert.equal(revisions[1].id,first.revisions[0].id);
  assert.deepEqual(Buffer.from((await f.request('preview',{asset:hero,revision:revisions[0].id})).preview),changed);
  assert.deepEqual(fs.readFileSync(join(f.root,model)),changed);
});

test('whole-project capture follows new files, pause and individual exclusions, and turning it off keeps prior bytes',async t=>{
  const f=setup(t);
  await f.request('scope',{scope:'models'});await f.poll();
  assert.equal((await f.status()).revisions.length,1);
  assert.equal((await f.status(hit)).revisions.length,0);
  await f.request('scope',{scope:'all'});await f.poll();
  assert.equal((await f.status(hit)).revisions.length,1);
  await f.request('track',{asset:hero,enabled:false});
  await f.request('pause',{enabled:true});
  const prop='models/new.glb';
  f.put(model,changed);f.put(prop,glb('new'));
  f.restart();await f.poll();
  const paused=await f.status();
  assert(paused.paused);assert.equal(paused.revisions.length,1);
  assert.equal((await f.status(digest(prop))).revisions.length,0);
  await f.request('pause',{enabled:false});await f.poll();
  assert.equal((await f.status(digest(prop))).revisions.length,1);
  assert.equal((await f.status()).revisions.length,1);
  await f.request('scope',{scope:'off'});f.put(prop,glb('later'));await f.poll();
  assert.equal((await f.status(digest(prop))).revisions.length,1);
  assert.equal((await f.status(hit)).revisions.length,1);
});

test('a profile shares one budget and one copy of identical content, while revisions stay private to each project',async t=>{
  const f=setup(t);
  f.ctx.confirm=async()=>true;
  await f.request('limit',{gib:5});
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const first=await f.status(),revision=first.revisions[0].id;
  f.put(model,original,other);
  assert.equal((await f.status(hero,other)).scope,'off');
  await f.request('track',{project:other,asset:hero,enabled:true});await f.poll();
  const second=await f.status(hero,other);
  assert.equal(second.used,first.used);
  assert.equal(second.limit,5*GiB);
  assert.equal(second.revisions.length,1);
  f.put(model,changed);await f.poll();
  const newer=(await f.status()).revisions[0].id;
  await assert.rejects(f.request('preview',{project:other,asset:hero,revision:newer}));
  f.ctx.home=f.profile('another-profile');
  await f.poll();
  const clean=await f.status();
  assert.equal(clean.limit,3*GiB);assert.equal(clean.scope,'off');
  assert.equal(clean.revisions.length,0);
  await assert.rejects(f.request('preview',{asset:hero,revision}));
});

test('insufficient room above the 10 GiB floor preserves earlier versions and resumes after space returns',async t=>{
  const f=setup(t);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const saved=await f.status();
  assert.equal(saved.revisions.length,1);
  f.free=10*GiB+changed.length-1;
  f.put(model,changed);await f.poll();
  const blocked=await f.status();
  assert.deepEqual(blocked.revisions,saved.revisions);
  assert.notEqual(blocked.items.find(i=>i.id===hero).state,'protected');
  assert(blocked.issue||blocked.items.find(i=>i.id===hero).reason);
  f.free=20*GiB;await f.poll();
  assert.equal((await f.status()).revisions.length,2);
});

test('a missing original can be saved separately, but Save As cannot replace files or write inside a project or profile',async t=>{
  const f=setup(t);
  const target=join(f.base,'copy.glb'),file=join(f.root,model);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const args={asset:hero,revision:(await f.status()).revisions[0].id};
  fs.unlinkSync(file);await f.poll();
  assert.equal((await f.status()).items.find(i=>i.id===hero).state,'missing');
  await assert.rejects(f.request('restore',args));
  f.ctx.savePath=async()=>undefined;
  await f.request('save',args);
  assert(!fs.existsSync(target));
  for(const path of [file,join(f.ctx.home,'other.glb'),join(f.base,'copy.gd')]){
    f.ctx.savePath=async()=>path;
    await assert.rejects(f.request('save',args));
    assert(!fs.existsSync(path));
  }
  f.ctx.savePath=async()=>target;
  await f.request('save',args);
  assert.deepEqual(fs.readFileSync(target),original);
  fs.writeFileSync(target,changed);
  await assert.rejects(f.request('save',args));
  assert.deepEqual(fs.readFileSync(target),changed);
  assert(!fs.existsSync(file));
});

test('restore requires confirmation, protects the replaced version and records a recoverable revision',async t=>{
  const f=setup(t);
  const file=join(f.root,model);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const args={asset:hero,revision:(await f.status()).revisions[0].id};
  f.put(model,changed);await f.poll();
  const before=await f.status();
  let asked=0;
  f.ctx.confirm=async()=>{asked++;return false;};
  await f.request('restore',args);
  assert.equal(asked,1);assert.deepEqual(fs.readFileSync(file),changed);
  assert.deepEqual((await f.status()).revisions,before.revisions);
  f.ctx.confirm=async()=>{asked++;return true;};
  await f.request('restore',args);
  assert.equal(asked,2);assert.deepEqual(fs.readFileSync(file),original);
  f.restart();await f.poll();
  const after=await f.status();
  assert.equal(after.revisions.length,3);
  assert(after.revisions[0].restored);
  assert.notEqual(after.revisions[0].id,args.revision);
  const prior=await f.request('preview',{asset:hero,revision:after.revisions[1].id});
  assert.deepEqual(Buffer.from(prior.preview),changed);
});

test('reject a restore if an editor writes during confirmation or the profile closes',async t=>{
  const f=setup(t);
  const file=join(f.root,model);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const args={asset:hero,revision:(await f.status()).revisions[0].id};
  f.put(model,changed);await f.poll();
  const edit=glb('saved during confirmation');
  f.ctx.confirm=async()=>{f.put(model,edit);return true;};
  await assert.rejects(f.request('restore',args));
  assert.deepEqual(fs.readFileSync(file),edit);
  await f.poll();
  f.ctx.confirm=async()=>{f.ctx.active=()=>false;return true;};
  await assert.rejects(f.request('restore',args));
  assert.deepEqual(fs.readFileSync(file),edit);
});

test('pinned revisions outlive automatic retention and unpinning prevents indefinite accumulation',async t=>{
  const f=setup(t);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const args={asset:hero,revision:(await f.status()).revisions[0].id};
  await f.request('pin',{...args,enabled:true});
  f.restart();
  for(let i=0;i<14;i++){
    f.put(model,glb('edit '+i));await f.poll();
  }
  const status=await f.status();
  assert(status.pinned>=original.length);
  assert(status.revisions.some(r=>r.id===args.revision&&r.pin));
  assert(status.revisions.length>1&&status.revisions.length<=12);
  assert.deepEqual(Buffer.from((await f.request('preview',args)).preview),original);
  await f.request('pin',{...args,enabled:false});
  f.put(model,glb('edit 15'));await f.poll();
  const updated=await f.status();
  assert.equal(updated.pinned,0);
  assert(!updated.revisions.some(r=>r.id===args.revision));
});

test('an original replaced with a symbolic link never exposes or replaces the linked file',async t=>{
  const f=setup(t);
  const file=join(f.root,model),outside=join(f.base,'outside.glb');
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const first=await f.status();
  fs.writeFileSync(outside,changed);fs.unlinkSync(file);fs.symlinkSync(outside,file);
  await f.poll();
  assert.deepEqual((await f.status()).revisions,first.revisions);
  f.ctx.confirm=async()=>true;
  await assert.rejects(f.request('restore',{asset:hero,revision:first.revisions[0].id}));
  assert(fs.lstatSync(file).isSymbolicLink());assert.deepEqual(fs.readFileSync(outside),changed);
});

test('retention only prunes older revisions that can free space and respects shared and pinned content',()=>{
  const {trim}=require('../history-store.cjs');
  // The oldest historical copy is also current on another path. Pruning
  // that reference would reclaim nothing. The next version can free space.
  const version=(hash,time,pin=false)=>({hash,bytes:10,time,pin});
  const data={limit:50,projects:{[project]:{files:{
    a:{versions:[version('latest',10),version('kept',3,true),version('unused',2),version('shared',1)]},
    b:{versions:[version('shared',11),version('kept',5)]}
  }}}};
  const {next,used,count}=trim(data,12,30);
  assert.equal(count,1);
  assert.equal(used,30);
  assert.deepEqual(next.projects[project].files.a.versions.map(v=>v.hash),['latest','kept','shared']);
  assert.equal(data.projects[project].files.a.versions.length,4);
  const age=trim(data,32*86400000);
  assert.deepEqual(age.next.projects[project].files.a.versions.map(v=>v.hash),['latest','kept']);
  assert.deepEqual(age.next.projects[project].files.b.versions.map(v=>v.hash),['shared']);
});

test('damaged stored bytes fail verification before preview, export or restore',async t=>{
  const f=setup(t);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const args={asset:hero,revision:(await f.status()).revisions[0].id};
  f.put(model,changed);await f.poll();
  const hash=createHash('sha256').update(original).digest('hex');
  const path=join(f.ctx.home,'asset-history',hash+'.blob');
  assert.equal(fs.statSync(path).mode&0o077,0);
  fs.writeFileSync(path,changed);
  const target=join(f.base,'export.glb');
  f.ctx.confirm=async()=>true;f.ctx.savePath=async()=>target;
  for(const action of ['preview','save','restore'])await assert.rejects(f.request(action,args));
  assert(!fs.existsSync(target));
  assert.deepEqual(fs.readFileSync(join(f.root,model)),changed);
});

test('history streams models above the existing library transfer limit',async t=>{
  const f=setup(t);
  const size=65*1024**2;
  // A sparse GLB with an unused binary chunk keeps the source fixture small.
  const scene=glb('large');
  scene.writeUInt32LE(size,8);
  const bin=Buffer.alloc(8);
  bin.writeUInt32LE(size-scene.length-8);bin.write('BIN',4);
  const file=f.put(model,Buffer.concat([scene,bin]));
  fs.truncateSync(file,size);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const {revisions,used}=await f.status();
  assert.equal(revisions[0].bytes,size);
  assert(used>=size);
});

test('a collapsed catalog tile retains separate histories when identical models diverge',async t=>{
  const f=setup(t);
  const path='models/alias.glb',alias=digest(path);
  f.put(path,original);
  const catalog=f.ctx.catalog;
  f.ctx.catalog=async id=>{
    const doc=await catalog(id);
    doc.assets=doc.assets.filter(item=>item.id!==alias);
    doc.assets.find(item=>item.id===hero).aliases=[path];
    return doc;
  };
  await f.request('scope',{scope:'models'});await f.poll();
  const before=await f.status(alias);
  assert.equal(before.revisions.length,1);
  assert.equal((await f.status()).revisions.length,1);
  f.ctx.catalog=catalog;
  f.put(path,changed);await f.poll();
  const after=await f.status(alias);
  assert.equal(after.revisions.length,2);
  assert.equal((await f.status()).revisions.length,1);
  assert.equal(after.revisions[1].id,before.revisions[0].id);
});

test('failed scans and replacement project folders cannot overwrite an existing timeline',async t=>{
  const f=setup(t);
  const root=f.root,away=join(f.base,'offline');
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const {revisions}=await f.status();
  const catalog=f.ctx.catalog;
  f.ctx.catalog=async id=>({id,failed:true,assets:[]});
  await f.poll();
  f.ctx.catalog=catalog;
  fs.renameSync(root,away);
  await f.poll();
  fs.mkdirSync(root);
  fs.writeFileSync(join(root,'project.godot'),'[application]\nconfig/name="New game"\n');
  f.put(model,changed);await f.poll();
  await assert.rejects(f.status());
  fs.renameSync(root,join(f.base,'Replacement'));
  fs.renameSync(away,root);
  f.restart();await f.poll();
  assert.deepEqual((await f.status()).revisions,revisions);
});

test('restore protects an unsaved external edit while paused or leaves the original intact when space runs out',async t=>{
  const f=setup(t);
  await f.request('track',{asset:hero,enabled:true});await f.poll();
  const args={asset:hero,revision:(await f.status()).revisions[0].id};
  await f.request('label',{...args,label:'  Approved  '});
  await f.request('pause',{enabled:true});
  const file=f.put(model,changed);
  f.ctx.confirm=async()=>true;
  f.free=10*GiB+original.length+1;
  await assert.rejects(f.request('restore',args));
  assert.deepEqual(fs.readFileSync(file),changed);
  assert.equal((await f.status()).revisions.length,1);
  assert.deepEqual(fs.readdirSync(dirname(file)),['hero.glb']);
  f.free=20*GiB;
  await f.request('restore',args);
  f.restart();
  const status=await f.status();
  assert(status.paused);
  assert.equal(status.revisions.length,3);
  assert.equal(status.revisions[2].label,'Approved');
  assert.equal(status.revisions[0].label,undefined);
  const recovered=await f.request('preview',{asset:hero,revision:status.revisions[1].id});
  assert.deepEqual(Buffer.from(recovered.preview),changed);
  assert.deepEqual(fs.readFileSync(file),original);
});

test('only confirmed, unpinned and disabled timelines can be cleared, keeping other projects and their shared file',async t=>{
  const f=setup(t);
  f.put(model,original,other);
  for(const id of [project,other])await f.request('track',{project:id,asset:hero,enabled:true});
  await f.poll();
  const version=(await f.status()).revisions[0].id;
  await assert.rejects(f.request('clear',{asset:hero}));
  await f.request('track',{asset:hero,enabled:false});
  await f.request('pin',{asset:hero,revision:version,enabled:true});
  await assert.rejects(f.request('clear',{asset:hero}));
  await f.request('pin',{asset:hero,revision:version,enabled:false});
  f.ctx.confirm=async()=>false;
  assert.equal((await f.request('clear',{asset:hero})).revisions.length,1);
  f.ctx.confirm=async()=>true;
  assert.equal((await f.request('clear',{asset:hero})).revisions.length,0);
  f.restart();await f.poll();
  assert.equal((await f.status()).revisions.length,0);
  const second=await f.status(hero,other);
  assert.deepEqual(Buffer.from((await f.request('preview',{project:other,asset:hero,revision:second.revisions[0].id})).preview),original);
  assert.deepEqual(fs.readFileSync(join(f.root,model)),original);
});
