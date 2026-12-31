'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
const {glb,fitted}=require('../../infra/starter/model.cjs');
const {importer,valid}=require('../creation-import.cjs');
const inbox=require('../creation-inbox.cjs');

const project='1234567890abcdef',second='abcdef1234567890';
const scene='room.tscn',original='[gd_scene format=3]\n[node name="Room" type="Node3D"]\n[node name="Desk" type="Node3D" parent="."]\n';
const bytes=glb(fitted('lantern','{"height":1,"body":"fff000","trim":"222222","accent":"666666"}'));
const source={name:'Desk lamp',revision:4,bytes};
const placement={mode:'place',scene,node:'Desk',position:[0,.5,0],rotation:[0,30,0],scale:1};

function fixture(t){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'pd-host-import-')));
  const host=importer();
  t.after(()=>{host.reset();fs.rmSync(base,{recursive:true,force:true});});
  const appData=join(base,'profile'),home=join(appData,'native');
  fs.mkdirSync(home,{recursive:true,mode:0o700});
  const root=join(base,'Game'),other=join(base,'Other');
  for(const dir of [root,other]){
    fs.mkdirSync(dir);
    fs.writeFileSync(join(dir,'project.godot'),'[application]\nconfig/name="Fixture"\n');
    fs.writeFileSync(join(dir,scene),original);
  }
  const register=target=>fs.writeFileSync(join(home,'projects.json'),JSON.stringify({[project]:target,[second]:other}));
  register(root);
  const ctx={home,appData,active:()=>true,idle:async()=>{},confirm:async()=>assert.fail('Unexpected confirmation')};
  const run=(action,args={})=>host.run(ctx,{action,project,...args});
  const plan=async(args={})=>(await run('plan',{...source,mode:'files',...args})).plan;
  const queue=(args={})=>inbox.queue(root,appData,{creation:source.name,intent:'Put the lamp on the desk.',...args});
  const save=()=>host.run(ctx,{action:'save',...source});
  return {base,host,ctx,root,other,register,run,plan,queue,save};
}

test('the host uses registered games and rejects arbitrary file and write arguments',async t=>{
  const {run,root,ctx,queue}=fixture(t);
  const {id}=await queue();
  assert.deepEqual((await run('status')).requests.map(x=>x.id),[id]);
  assert.deepEqual((await run('status',{project:second})).requests,[]);
  assert.equal((await run('inspect')).scenes[0].path,scene);
  await assert.rejects(run('status',{project:'0123456789abcdef'}));
  await assert.rejects(run('inspect',{root}),/Invalid import/);
  await assert.rejects(run('dismiss',{project:second,id}));
  await assert.rejects(run('apply',{id,bytes}),/Invalid import/);
  assert.equal(valid({action:'plan',project,...source,mode:'files',scene}),false);
  assert.equal(valid({action:'plan',project,...source,...placement,position:[0,0,NaN]}),false);
  await run('dismiss',{id});
  assert.deepEqual((await run('status')).requests,[]);
  ctx.active=()=>false;
  await assert.rejects(run('status'),/Invalid import/);
});

test('a ticket binds its exact title and optional creation revision to one project',async t=>{
  const {plan,queue,run}=fixture(t);
  const {id:request}=await queue({revision:4});
  await assert.rejects(plan({request,revision:3}),/revision differs/);
  await assert.rejects(plan({request,name:'Other lamp'}),/revision differs/);
  await assert.rejects(plan({request,project:second}),/expired/);
  assert.equal((await plan({request})).revision,4);
  const open=await queue();
  assert.equal((await plan({request:open.id,revision:7})).revision,7);
  await run('dismiss',{id:open.id});
  await assert.rejects(plan({request:open.id}),/expired/);
  assert.deepEqual((await run('status')).requests.map(x=>x.id),[request]);
});

test('only the current local preview token can reach confirmation',async t=>{
  const {host,root,run,plan}=fixture(t);
  const first=await plan(),secondPlan=await plan();
  assert.notEqual(first.id,secondPlan.id);
  for(const args of [{id:first.id},{id:randomUUID()},{id:secondPlan.id,project:second}]){
    await assert.rejects(run('apply',args),/preview expired/);
  }
  host.reset();
  await assert.rejects(run('apply',{id:secondPlan.id}),/preview expired/);
  assert.equal(fs.existsSync(join(root,first.model)),false);
});

test('cancel keeps the request, apply consumes it once and undo restores the exact original',async t=>{
  const {root,run,queue,plan,ctx}=fixture(t);
  const {id:request}=await queue({...placement,revision:4});
  const preview=await plan({...placement,request});
  const model=join(root,preview.model),file=join(root,scene);
  const apply=()=>run('apply',{id:preview.id});
  ctx.confirm=async(_,detail)=>{
    for(const label of [root,'Desk lamp · v4',preview.model,scene,'Desk'])assert.ok(detail.includes(label));
    return false;
  };
  assert.deepEqual(await apply(),{cancelled:true});
  assert.equal((await run('status')).requests[0].id,request);
  assert.equal(fs.existsSync(model),false);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  ctx.confirm=async()=>true;
  const {installed}=await apply();
  assert.deepEqual(fs.readFileSync(model),bytes);
  assert.ok(fs.readFileSync(file,'utf8').includes(preview.model));
  assert.deepEqual(await run('status'),{requests:[],last:installed});
  await assert.rejects(apply(),/preview expired/);
  await assert.rejects(run('undo',{id:preview.id}),/history changed/);
  const undo=()=>run('undo',{id:installed.id});
  ctx.confirm=async()=>false;
  assert.deepEqual(await undo(),{cancelled:true});
  assert.equal(fs.existsSync(model),true);
  ctx.confirm=async()=>true;
  assert.deepEqual((await undo()).undone,installed);
  assert.equal(fs.existsSync(model),false);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.deepEqual(await run('status'),{requests:[],last:null});
});

test('a direct Files only import leaves the scene and unrelated plugin requests intact',async t=>{
  const {root,run,queue,plan,ctx}=fixture(t);
  const pending=await queue({revision:5});
  const preview=await plan();
  assert.equal(preview.files.length,1);
  ctx.confirm=async()=>true;
  const {installed}=await run('apply',{id:preview.id});
  assert.equal(installed.mode,'files');
  assert.deepEqual(fs.readFileSync(join(root,installed.model)),bytes);
  assert.equal(fs.readFileSync(join(root,scene),'utf8'),original);
  assert.deepEqual((await run('status')).requests.map(x=>x.id),[pending.id]);
});

for(const change of ['session','request','registration','scene','busy game']){
  test('checks '+change+' again after confirmation',async t=>{
    const {root,other,run,register,queue,plan,ctx}=fixture(t);
    const {id:request}=await queue({revision:4});
    const preview=await plan({...placement,request});
    let active=true;
    ctx.active=()=>active;
    ctx.confirm=async()=>{
      if(change==='session')active=false;
      if(change==='request')await inbox.dismiss(root,ctx.appData,request);
      if(change==='registration')register(other);
      if(change==='scene')fs.appendFileSync(join(root,scene),'; newer edit\n');
      if(change==='busy game')ctx.idle=async()=>{throw Error('Game running');};
      return true;
    };
    await assert.rejects(run('apply',{id:preview.id}),/changed|Game running/);
    for(const dir of [root,other]){
      assert.equal(fs.existsSync(join(dir,preview.model)),false);
      const expected=dir===root&&change==='scene'?original+'; newer edit\n':original;
      assert.equal(fs.readFileSync(join(dir,scene),'utf8'),expected);
    }
  });
}

test('save works without a linked game, respects cancellation and never overwrites or writes into Godot',async t=>{
  const {base,root,ctx,save}=fixture(t);
  fs.unlinkSync(join(ctx.home,'projects.json'));
  ctx.choose=async name=>{assert.equal(name,'Desk lamp-v4.glb');return null;};
  assert.deepEqual(await save(),{cancelled:true});
  const nested=join(root,'props');
  fs.mkdirSync(nested);
  ctx.choose=async()=>join(nested,'test.glb');
  await assert.rejects(save(),/outside a Godot project/);
  assert.deepEqual(fs.readdirSync(nested),[]);
  ctx.choose=async()=>join(base,'test.gd');
  await assert.rejects(save(),/\.glb filename/);
  const out=join(base,'lamp.glb');
  ctx.choose=async()=>out;
  assert.deepEqual(await save(),{saved:'lamp.glb'});
  assert.deepEqual(fs.readFileSync(out),bytes);
  fs.writeFileSync(out,'later edit');
  await assert.rejects(save(),/already exists/);
  assert.equal(fs.readFileSync(out,'utf8'),'later edit');
  ctx.choose=async()=>{ctx.active=()=>false;return join(base,'other.glb');};
  assert.deepEqual(await save(),{cancelled:true});
  assert.equal(fs.existsSync(join(base,'other.glb')),false);
});
