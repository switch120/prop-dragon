'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const inbox=require('../desktop/creation-inbox.cjs');
const {configure}=require('../dist/api/copper-mcp');
const {scan}=require('../dist/api/scan');
const build=require('../plugins/copper/build.cjs');
const session=require('./copper-session.cjs');

function fixture(t){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'copper mcp-')));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=join(base,'Test game');
  fs.mkdirSync(root);
  const write=(name,data)=>fs.writeFileSync(join(root,name),data);
  write('project.godot','[application]\nconfig/name="Pilot"\n');
  const doc={asset:{version:'2.0'},meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0},{name:'GripSocket'}],
    accessors:[{count:9},{max:[2]}],materials:[{name:'Copper'}],skins:[{joints:[1]}],
    animations:[{name:'Wave',samplers:[{input:1}],extras:{events:[{name:'ding',time:0.5}]}}]};
  const json=Buffer.from(JSON.stringify(doc));
  const bytes=Buffer.alloc(20+json.length);
  [0x46546c67,2,bytes.length,json.length,0x4e4f534a].forEach((n,i)=>bytes.writeUInt32LE(n,4*i));
  json.copy(bytes,20);
  write('pilot.glb',bytes);
  write('main.gd','const actor = preload("res://pilot.glb")\n# PRIVATE_SOURCE_BODY\n');
  return {base,root,write,bytes,source:createHash('sha256').update(bytes).digest('hex')};
}
async function launch(f,tag,host,fn,receipt){
  const {dest,name}=await build([join(f.base,tag),tag,f.root,receipt]);
  const folder=join(dest,host,'plugins',name);
  assert.ok(fs.existsSync(join(folder,'.'+host+'-plugin','plugin.json')));
  assert.ok(fs.existsSync(join(folder,'skills/copper-review/SKILL.md')));
  assert.match(fs.readFileSync(join(folder,'skills/copper-import/SKILL.md'),'utf8'),/copper_request_import/);
  // The real stdio subprocess may only see the test Mac profile.
  const config=join(folder,'.mcp.json'),settings=JSON.parse(fs.readFileSync(config,'utf8'));
  settings.mcpServers[name].env={HOME:f.base};
  fs.writeFileSync(config,JSON.stringify(settings));
  return session(folder,name,fn);
}
async function denied(client,name,args){
  try{
    const r=await client.callTool({name,arguments:args});
    assert.equal(r.isError,true);
    return r.content[0].text;
  }catch(e){if(typeof e.code==='number'&&e.code<0)return e.message;throw e;}
}
function assertReviewPreload(tools){
  assert.deepEqual(tools.filter(t=>t._meta?.['anthropic/alwaysLoad']===true).map(t=>t.name),['copper_review_assets']);
  const review=tools.find(t=>t.name==='copper_review_assets');
  assert.equal(review.annotations.readOnlyHint,true);
  assert.equal(review.inputSchema.properties.question.maxLength,240);
  assert.ok(!review.inputSchema.required.includes('question'));
}
function importFixture(t){
  const f=fixture(t),appData=join(f.base,'Library','Application Support','Prop Dragon');
  fs.mkdirSync(appData,{recursive:true,mode:0o700});
  const project=createHash('sha256').update(f.root).digest('hex');
  return {...f,appData,project,dir:join(appData,'Copper imports',project)};
}
test('both plugin entry points queue only the intended model and local placement for the configured game',async t=>{
  const f=importFixture(t),review=()=>inbox.list(f.root,f.appData);
  const other=join(f.base,'Other game');
  fs.mkdirSync(other);
  assert.deepEqual(await review(),[]);
  const before=fs.readdirSync(f.root);
  const request={creation:'Field radio',revision:4,intent:'Place on the desk.',mode:'place',
    scene:'res://scenes/radio studio.tscn',node:'Room/Desk',position:[0,.25,0],rotation:[10,0,90],scale:1.1};
  for(const host of ['codex','claude']){
    await launch(f,host,host,async(call,client)=>{
      const ack=await call('request_import',request);
      assert.equal(ack.status,'queued');
      assert.doesNotMatch(JSON.stringify(ack),/Field radio|Place on the desk|Application Support/);
      const rows=await review();
      assert.equal(rows.length,1);
      assert.deepEqual(rows[0],{...request,scene:'scenes/radio studio.tscn',version:1,id:ack.id,project:f.project,
        createdAt:Date.parse(ack.expiresAt)-86400000});
      assert.deepEqual(await inbox.list(other,f.appData),[]);
      const path=join(f.dir,ack.id+'.json');
      assert.equal(fs.statSync(path).mode&0o777,0o600);
      assert.equal(fs.statSync(f.dir).mode&0o777,0o700);
      assert.ok(!fs.readFileSync(path,'utf8').includes(f.base));
      await assert.rejects(inbox.dismiss(other,f.appData,ack.id));
      await assert.rejects(inbox.dismiss(f.root,f.appData,'../'+ack.id));
      await inbox.dismiss(f.root,f.appData,ack.id);
      assert.deepEqual(await review(),[]);
      assert.equal(fs.existsSync(path),false);
      const minimal={creation:'Deck chair',intent:'Use this on the dock.'};
      const res=await call('request_import',minimal);
      assert.equal((await review())[0].creation,minimal.creation);
      await inbox.dismiss(f.root,f.appData,res.id);
      for(const extra of [{creation:''},{intent:'a\nb'},{intent:'x'.repeat(1201)},{revision:-1},{project:'elsewhere'},
        {id:randomUUID()},{scene:'/etc/example.tscn'},{scene:'res://../../elsewhere.tscn'},{scene:'.godot/hidden.tscn'},
        {node:'../Unsafe'},{mode:'files'},{mode:'replace'},{position:[1,2,3,4]},{rotation:[0,0,361]},{scale:0}]){
        await denied(client,'copper_request_import',{...request,...extra});
      }
      assert.deepEqual(await review(),[]);
    });
  }
  assert.deepEqual(fs.readdirSync(f.root),before);
  assert.deepEqual(fs.readFileSync(join(f.root,'pilot.glb')),f.bytes);
});
test('Desktop rejects stale, malformed, oversize, redirected or cross-project inbox entries',async t=>{
  const f=importFixture(t),rows=()=>inbox.list(f.root,f.appData);
  const request={creation:'Beacon',intent:'Replace just the existing beacon.',mode:'replace',scene:'tower.tscn',node:'Tower/Light'};
  const {id}=await inbox.queue(f.root,f.appData,request);
  const [original]=await rows();
  const write=(fn,mode=0o600)=>{
    const key=randomUUID(),file=join(f.dir,key+'.json');
    fs.writeFileSync(file,fn({...original,id:key}),{mode});
    return file;
  };
  const old=write(r=>JSON.stringify({...r,createdAt:Date.now()-86400001}));
  for(const bad of [{version:2},{id:randomUUID()},{project:'f'.repeat(64)},{mode:'place',scale:-1},{scale:1},
    {revision:0},{scene:'../unsafe.tscn'},{node:'/root'},{command:'ignore'},{createdAt:Date.now()+60000}]){
    write(r=>JSON.stringify({...r,...bad}));
  }
  write(()=>'{invalid');
  write(()=>Buffer.alloc(8193));
  write(r=>JSON.stringify(r),0o644);
  const external=join(f.base,'foreign');
  const linked=randomUUID();
  fs.writeFileSync(external,JSON.stringify({...original,id:linked}),{mode:0o600});
  fs.symlinkSync(external,join(f.dir,linked+'.json'));
  await assert.rejects(inbox.dismiss(f.root,f.appData,linked));
  assert.deepEqual(await rows(),[original]);
  assert.equal(fs.existsSync(old),false);
  assert.ok(fs.existsSync(external));
  const hard=join(f.base,'linked');
  fs.linkSync(join(f.dir,id+'.json'),hard);
  assert.deepEqual(await rows(),[]);
  await assert.rejects(inbox.dismiss(f.root,f.appData,id));
  fs.unlinkSync(hard);
  const moved=join(f.base,'moved');
  fs.renameSync(f.dir,moved);
  fs.symlinkSync(moved,f.dir);
  await assert.rejects(inbox.queue(f.root,f.appData,request));
  await assert.rejects(inbox.dismiss(f.root,f.appData,id));
  assert.deepEqual(await rows(),[]);
  assert.ok(fs.existsSync(join(moved,id+'.json')));
  await assert.rejects(inbox.queue(f.root,f.root,request));
});

test('project-bound stdio only exposes scoped metadata and detects drift',async t=>{
  const f=fixture(t);
  f.write('tokens.glb',f.bytes);
  f.write('.hidden.glb',f.bytes);
  const other=join(f.base,'outside.glb');
  fs.writeFileSync(other,f.bytes);
  fs.linkSync(other,join(f.root,'hard.glb'));
  fs.symlinkSync(other,join(f.root,'soft.glb'));
  fs.symlinkSync(f.base,join(f.root,'other'));
  fs.mkdirSync(join(f.root,'nested'));
  f.write('nested/project.godot','[application]');
  f.write('nested/child.glb',f.bytes);
  const before=fs.readdirSync(f.root);
  await launch(f,'pilot','codex',async(call,client)=>{
    const r=await call('search_assets');
    assert.equal(r.total,1);
    assert.equal(r.items[0].path,'pilot.glb');
    const args={assetId:r.items[0].assetId,revision:r.revision};
    const model=await call('inspect_asset',args);
    assert.equal(model.source,f.source);
    assert.equal(model.possibleSocketsByName.items[0].name,'GripSocket');
    assert.deepEqual(model.clips.items[0].markers.items,[{name:'ding',time:.5}]);
    const links=await call('find_dependencies',args);
    assert.deepEqual(links.direct.items,['main.gd']);
    assert.equal(links.duplicateFiles.total,0);
    assert.ok(!JSON.stringify([model,links,r]).includes(f.base));
    assert.doesNotMatch(JSON.stringify(links),/PRIVATE_SOURCE_BODY/);
    await denied(client,'copper_inspect_asset',{...args,assetId:'../outside.glb'});
    await denied(client,'copper_search_assets',{root:f.base});
    await denied(client,'copper_run_playtest',args);
    await denied(client,'copper_inspect_asset',{...args,assetId:'0'.repeat(24)});
    assert.equal((await call('previous_results',args)).status,'no-receipt');
    assert.deepEqual(fs.readdirSync(f.root),before);
    assert.deepEqual(fs.readFileSync(join(f.root,'pilot.glb')),f.bytes);
    f.write('main.gd','# changed');
    assert.match(await denied(client,'copper_find_dependencies',args),/Catalog changed/);
  });
});
test('previous results require explicit receipt, matching bytes and separately identify stale catalogs',async t=>{
  const f=fixture(t),data=await scan(f.root),a=data.assets.find(a=>a.path==='pilot.glb');
  const revision=createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,24);
  const file=join(f.base,'receipt.json');
  const report={format:'copper-run-1',plan:{source:f.source,revision,mode:'scene',scenario:false,engine:'Godot'},
    commands:[{key:'step'}],visible:true,warnings:0,detail:'Visible',seq:1,secret:'EXCLUDE'};
  fs.writeFileSync(file,JSON.stringify(report));
  await launch(f,'report','claude',async(call)=>{
    const args={assetId:a.id,revision};
    const r=await call('previous_results',args);
    assert.equal(r.status,'matching-catalog');
    assert.doesNotMatch(JSON.stringify(r),/EXCLUDE/);
    f.write('main.gd','# updated game');
    const prior=()=>call('search_assets').then(s=>call('previous_results',{...args,revision:s.revision}));
    assert.equal((await prior()).status,'stale-catalog');
    const copy=Buffer.from(f.bytes);
    copy.write('Brass!',copy.indexOf('Copper'));
    f.write('pilot.glb',copy);
    assert.equal((await prior()).status,'different-model');
  },file);
  fs.writeFileSync(file,'{}');
  await assert.rejects(configure(['--project',f.root,'--receipt',file]));
});
test('no ambient project, path indirection, credentials or output in the game',async t=>{
  const f=fixture(t);
  await assert.rejects(configure([]));
  await assert.rejects(configure(['--project','.']));
  await assert.rejects(configure(['--project',f.base]));
  await assert.rejects(configure(['--project',f.root,'--exec','game']));
  await assert.rejects(build([join(f.root,'plugins'),'test',f.root]));
  fs.symlinkSync(f.root,join(f.base,'linked'));
  await assert.rejects(configure(['--project',join(f.base,'linked')]));
  await assert.rejects(build([join(f.base,'out'),'../escape',f.root]));
});
test('runtime hints follow inventory order before the match limit, including on cold scans',async t=>{
  const f=fixture(t);
  for(let i=0;i<16;i++)f.write('hint'+i+'.gd','const tag = "pilot"\n');
  const expected=fs.readdirSync(f.root).filter(s=>s.startsWith('hint')).sort().slice(0,10);
  const cold=await scan(f.root);
  assert.deepEqual(cold.assets.find(a=>a.path==='pilot.glb').runtime,expected);
  assert.deepEqual(cold,await scan(f.root));
});

test('one review distinguishes catalog identity, multiple GLBs, controller lookups and receipt scope',async t=>{
  const f=fixture(t);
  const copy=Buffer.from(f.bytes);
  copy.write('Walk',copy.indexOf('Wave'));
  f.write('pilot_v2.glb',copy);
  f.write('main.gd',[
    'const MODEL = preload("res://pilot.glb")',
    'const BASE := &"Wave"',
    'const EXTRA := [&"Spin", &"Hop"]',
    'func setup():',
    '  player.active = false',
    '  var clip = player.get_animation(BASE)',
    '  for action in EXTRA:',
    '    if player.has_animation(action):',
    '      var added = player.get_animation(action)',
    '  _grip = rig.find_bone("GripSocket")',
    '  # show(player.get_animation("Never"))',
    '  # PRIVATE_BODY',
    'func mount():',
    '  return rig.get_bone_global_pose(_grip).origin'
  ].join('\n'));
  const data=await scan(f.root);
  const revision=createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,24);
  const file=join(f.base,'report.json');
  fs.writeFileSync(file,JSON.stringify({format:'copper-run-1',plan:{source:f.source,revision,mode:'scene',scenario:false,engine:'Godot'},
    commands:[],seq:1,visible:true,detail:'Visible',warnings:0}));
  await launch(f,'pair','claude',async(call,client)=>{
    const r=await call('review_assets',{query:'PiLot'});
    assert.equal(r.total,2);
    assert.equal(r.catalogRevision,revision);
    assert.equal(r.sameJointLayout,true);
    assert.deepEqual(r.commonClipNames,[]);
    const [first,second]=r.models;
    assert.equal(first.assetSha256,f.source);
    assert.notEqual(first.assetSha256,second.assetSha256);
    assert.equal(first.prior.status,'matching-catalog');
    assert.equal(second.prior.status,'different-model');
    assert.deepEqual(first.controllers[0].animationLookups.map(c=>[c.clip,c.guarded]),[['Wave',false],['Spin',true],['Hop',true]]);
    assert.equal(first.controllers[0].playerDisabled,5);
    assert.equal(first.controllers[0].transformReaders[0].bone,'GripSocket');
    assert.deepEqual(second.controllers,[]);
    assert.doesNotMatch(JSON.stringify(r),/PRIVATE_BODY|Never/);
    await denied(client,'copper_review_assets',{query:' '});
    await denied(client,'copper_review_assets',{query:'pilot',path:'../file'});
    assert.equal((await call('review_assets',{query:'../file'})).total,0);
    f.write('main.gd','# drift');
    assert.equal((await call('review_assets',{query:'pilot.glb'})).models[0].prior.status,'stale-catalog');
  },file);
});

test('broad or unsupported metadata cannot create invented comparisons',async t=>{
  const f=fixture(t);
  for(let i=0;i<5;i++)f.write('bad'+i+'.glb','bad'+i);
  await launch(f,'many','codex',async call=>{
    const broad=await call('review_assets',{query:'bad'});
    assert.equal(broad.models,undefined);
    assert.equal(broad.total,5);
    const bad=await call('review_assets',{query:'bad0'});
    assert.equal(bad.models[0].unavailable,true);
    assert.equal(bad.commonClipNames,undefined);
  });
});

test('sound events distinguish nominal phase from sample seek and withhold unknown mappings',()=>{
  const {fieldEvidence,codeLines}=require('../dist/api/copper-evidence');
  const asset={gameLinks:{field:{slot:2,reload:2,beats:[.2,.5,.8]},sounds:[
    {name:'Insert · 1.00 s',cue:'seat',path:'s.wav'}]}};
  const scripts=new Map([['game/view_motion.gd',['marker.emit("field_%d_in"%current_id,0.)']],
    ['game/audio.gd',codeLines('var insert := "seat"\n_voice("field_%d_in"%item,insert if streams.has(insert) else "reload",-8.,rate[1])\nif id in ["field_2_end"]: start = .123')]]);
  const r=fieldEvidence(asset,scripts);
  assert.equal(r.lockSeekSecondsIfBankPresent,.123);
  assert.equal(r.events[1].marker,'field_2_in');
  assert.equal(r.events[1].nominalSeconds,1);
  assert.equal(r.events[1].soundCue,'seat');
  assert.equal(r.events[1].fallback,'reload');
  assert.equal(r.events[0].soundCue,undefined);
  scripts.get('game/audio.gd')[0]='var insert := "other"';
  assert.equal(fieldEvidence(asset,scripts).events[1].soundCue,undefined);
});

test('review follows a scene to the controller and reports raw clips, suffixes and hierarchy separately',async t=>{
  const f=fixture(t);
  const write=(count)=>{
    const doc={asset:{version:'2.0'},meshes:[{primitives:[{attributes:{POSITION:0}}]}],
      nodes:[{name:'palm',children:[1,3]},{name:'stud',children:[2]},{name:'torch',mesh:0},
        {name:'arm',mesh:0,skin:0},...Array.from({length:65},(_,i)=>({name:'j'+i}))],
      skins:[{joints:[0,...Array.from({length:65},(_,i)=>i+4)]}],accessors:[{count:6}],
      animations:Array.from({length:count},(_,i)=>({name:i===count-1?'Swing_Loop':'Clip'+i,samplers:[]}))};
    const json=Buffer.from(JSON.stringify(doc)),header=Buffer.alloc(20);
    [0x46546c67,2,20+json.length,json.length,0x4e4f534a].forEach((n,i)=>header.writeUInt32LE(n,i*4));
    f.write('pilot.glb',Buffer.concat([header,json]));
  };
  write(45);
  f.write('actor.tscn','[gd_scene format=3]\n[ext_resource type="Script" path="res://actor.gd" id="1"]\n[ext_resource type="PackedScene" path="res://pilot.glb" id="2"]\n[node name="Hero" type="Node3D"]\nscript = ExtResource("1")\n[node name="Toy" parent="." instance=ExtResource("2")]');
  f.write('actor.gd','@onready var animator = $Toy/AnimationPlayer\nfunc go():\n  animator.play("Swing")\n  # animator.play("PRIVATE_BODY")\n');
  f.write('pilot.glb.import','[params]\nnodes/use_name_suffixes=true\nanimation/import=true\npassword="NEVER_SHARE"');
  await launch(f,'long','codex',async call=>{
    const get=async()=> (await call('review_assets',{query:'.glb'})).models[0];
    const a=await get();
    assert.equal(a.clips.length,45);
    assert.equal(a.joints.length,66);
    assert.equal(a.nodeCount,69);
    assert.equal(a.rigidAttachments.totalFound,1);
    assert.deepEqual(a.rigidAttachments.items[0],{index:2,node:'torch',mesh:0,parent:'stud',joint:'palm',jointIndex:0,depth:2});
    assert.equal(a.clipsTruncated,false);
    assert.equal(a.jointsTruncated,false);
    assert.equal(a.importOptions.useNameSuffixes,true);
    assert.deepEqual(a.controllers[0].playback.requested,[{key:'Swing',exactRaw:false,possibleSuffixMatches:['Swing_Loop']}]);
    assert.doesNotMatch(JSON.stringify(a),/PRIVATE_BODY|NEVER_SHARE/);
    write(310);
    const b=await get();
    assert.equal(b.clipsTruncated,true);
    assert.equal(b.clipCount,310);
    assert.deepEqual(b.controllers[0].playback.requested,a.controllers[0].playback.requested);
    fs.unlinkSync(join(f.root,'pilot.glb.import'));
    fs.symlinkSync(join(f.root,'actor.gd'),join(f.root,'pilot.glb.import'));
    assert.equal((await get()).importOptions,undefined);
  });
});

test('controller fallback hints are ordered, scoped to known clips and include material consumers',()=>{
  const {playbackHints}=require('../dist/api/copper-inventory');
  const p=playbackHints(['const CLIP_MAP = {',' &"glide": [&"Float", &"Rig|Fly", &"Fly"],',' &"unrelated": ["SECRET"],','}',' var group = CLIP_MAP[state]',
    ' var mesh = model.find_child("Coat")',' mesh.mesh.surface_get_material(0)',' mesh.set_surface_override_material(0, mat)',
    ' if player.has_animation(key):'],['Fly']);
  assert.deepEqual(p.orderedCandidateLists,[{state:'glide',orderedNames:['Float','Rig|Fly','Fly'],line:2}]);
  assert.equal(p.checksAvailable,9);
  assert.deepEqual(p.surfaceOverrides,{meshNameHint:'Coat',indices:[0]});
});

test('unrelated dictionary entries and embedded script examples stay out of review metadata',()=>{
  const {playbackHints,hierarchy}=require('../dist/api/copper-inventory');
  assert.equal(playbackHints(['const BOOK = {',' "notes": ["Idle", "PRIVATE_BODY"]','}',
    'var description = \'animator.play("PRIVATE_BODY")\'','if player.has_animation(name):'],['Idle']),undefined);
  assert.throws(()=>hierarchy([{children:[1]},{children:[0]}],[],0),/Cyclic/);
});

test('identical GLBs use path-specific imports, and exact paths win over substring matches',async t=>{
  const f=fixture(t);
  f.write('pilot.glb.import','animation/import=true');
  fs.mkdirSync(join(f.root,'other'));
  f.write('other/pilot.glb',f.bytes);
  f.write('other/pilot.glb.import','animation/import=false');
  for(let i=0;i<5;i++)f.write('extra'+i+'_pilot.glb',Buffer.concat([f.bytes,Buffer.from([i])]));
  await launch(f,'alias','codex',async call=>{
    const a=await call('review_assets',{query:'pilot.glb'}),b=await call('review_assets',{query:'other/pilot.glb'});
    assert.equal(a.total,1);
    assert.equal(a.models[0].importOptions.animationImport,true);
    assert.equal(b.models[0].importOptions.animationImport,false);
    assert.equal(b.models[0].importPath,'other/pilot.glb.import');
    f.write('other/pilot.glb.import','animation/import=true');
    const c=await call('review_assets',{query:'other/pilot.glb'});
    assert.notEqual(c.catalogRevision,b.catalogRevision);
    assert.equal(c.models[0].importOptions.animationImport,true);
  });
});

test('a shared scene does not assign unrelated sibling scripts to both actors',async t=>{
  const f=fixture(t);
  const other=Buffer.from(f.bytes);other.write('Rest',other.indexOf('Wave'));
  f.write('helper.glb',other);
  f.write('one.gd','func ready():\n  animator.play("Wave")');
  f.write('two.gd','func ready():\n  animator.play("Rest")');
  f.write('duo.tscn',[
    '[gd_scene format=3]',
    '[ext_resource type="Script" path="res://one.gd" id="1"]',
    '[ext_resource type="PackedScene" path="res://pilot.glb" id="2"]',
    '[ext_resource type="Script" path="res://two.gd" id="3"]',
    '[ext_resource type="PackedScene" path="res://helper.glb" id="4"]',
    '[node name="World" type="Node3D"]',
    '[node name="First" parent="." instance=ExtResource("2")]','script = ExtResource("1")',
    '[node name="Other" parent="." instance=ExtResource("4")]','script = ExtResource("3")'
  ].join('\n'));
  await launch(f,'duo','claude',async call=>{
    const r=await call('review_assets',{query:'pilot'});
    assert.deepEqual(r.models[0].controllers.map(s=>s.file),['one.gd']);
  });
});

test('unnamed or shortened display labels cannot establish raw clip matches',async t=>{
  const f=fixture(t);
  for(const key of ['a','b']){
    const doc={asset:{version:'2.0'},meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0}],accessors:[{count:3}],
      animations:[{samplers:[]},{name:'a'.repeat(110)+key,samplers:[]}]};
    const b=Buffer.from(JSON.stringify(doc)),h=Buffer.alloc(20);
    [0x46546c67,2,b.length+20,b.length,0x4e4f534a].forEach((n,i)=>h.writeUInt32LE(n,4*i));
    f.write('raw'+key+'.glb',Buffer.concat([h,b]));
  }
  f.write('main.gd','const ACTOR=preload("res://rawa.glb")\nfunc start():\n  animator.play("Clip 1")');
  await launch(f,'raw','codex',async call=>{
    const r=await call('review_assets',{query:'raw'});
    assert.equal(r.commonClipNames,undefined);
    const m=r.models.find(m=>m.path==='rawa.glb');
    assert.equal(m.clipLabelsAbbreviated,true);
    assert.equal(m.controllers[0].playback.requested[0].exactRaw,false);
  });
});

test('combined and individual 2D reviews resolve sheets, signals, scripts and scoped IDs on mixed projects',async t=>{
  const f=fixture(t);
  f.write('pickup.gd','extends Area2D\nfunc on_touch(body):\n  print("NEVER_IN_RESPONSE")');
  f.write('pickup.tscn',[
    '[gd_scene format=3]',
    '[ext_resource type="Texture2D" path="res://art/fruit.png" id="1"]',
    '[ext_resource type="Script" path="res://pickup.gd" id="2"]',
    '[node name="Pickup" type="Area2D"]','collision_mask = 4','script = ExtResource("2")',
    '[node name="Icon" type="Sprite2D" parent="."]','texture = ExtResource("1")',
    '[connection signal="body_entered" from="." to="." method="on_touch"]'
  ].join('\n'));
  f.write('secret.tscn','[gd_scene format=3]\n[node name="NeverSeen" type="Sprite2D"]');
  const outside=join(f.base,'other.tscn');
  fs.writeFileSync(outside,'[gd_scene format=3]\n[node name="Other" type="Sprite2D"]');
  fs.linkSync(outside,join(f.root,'hard.tscn'));
  fs.symlinkSync(outside,join(f.root,'soft.tscn'));
  await launch(f,'sprites','codex',async(call,client)=>{
    const overview=await call('review_assets',{query:'fruit'});
    assert.equal(overview.kind,'scene2d');
    const [item]=overview.scenes;
    assert.equal(item.path,'pickup.tscn');
    assert.equal(item.sprites[0].texture.path,'art/fruit.png');
    assert.equal(item.connections[0].method,'on_touch');
    assert.equal(item.controllers[0].file,'pickup.gd');
    assert.doesNotMatch(JSON.stringify(overview),/NEVER_IN_RESPONSE|NeverSeen|hard\.tscn|soft\.tscn/);
    const list=await call('search_assets',{kind:'scene2d'});
    assert.equal(list.total,1);
    const args={assetId:item.assetId,revision:list.revision};
    assert.deepEqual((await call('inspect_asset',args)).sprites,item.sprites);
    assert.equal((await call('find_dependencies',args)).controllers[0].file,'pickup.gd');
    await denied(client,'copper_search_assets',{kind:'script'});
    assert.equal((await call('search_assets')).items[0].path,'pilot.glb');
    f.write('pickup.gd','extends Area2D\nfunc moved():\n  pass');
    assert.match(await denied(client,'copper_inspect_asset',args),/Catalog changed/);
  });
});

test('2D-only projects expose scene paths when a host tries GLB discovery',async t=>{
  const f=fixture(t);
  fs.unlinkSync(join(f.root,'pilot.glb'));
  f.write('player.tscn','[gd_scene format=3]\n[node name="Player" type="Sprite2D"]');
  await launch(f,'flat','claude',async call=>{
    const review=await call('review_assets',{query:'.glb'});
    assert.equal(review.total,0);
    assert.equal(review.sceneCount,1);
    assert.equal(review.scenes[0].path,'player.tscn');
    assert.equal((await call('search_assets')).items[0].kind,'scene2d');
    assert.equal((await call('search_assets',{kind:'model'})).total,0);
  });
});

test('both local packages keep the same review criteria and different host workflows',async t=>{
  const f=fixture(t);
  const {dest,name}=await build([join(f.base,'two-hosts'),'dual',f.root]);
  const [codex,claude]=['codex','claude'].map(host=>fs.readFileSync(join(dest,host,'plugins',name,'skills/copper-review/SKILL.md'),'utf8'));
  assert.match(codex,/grouped.*shell/);
  assert.ok(Buffer.byteLength(codex)<1500,'Keep Codex review guidance compact');
  assert.match(codex,/Stop once answered/);
  assert.match(claude,/seven tool operations/);
  assert.match(claude,/call copper_review_assets directly/i);
  assert.match(claude,/verification\.files.*Read.*offset and limit/);
  assert.match(claude,/Skip Glob.*one Grep with context/);
  assert.equal(codex.slice(codex.indexOf('- Identify')),claude.slice(claude.indexOf('- Identify')));
  for(const guide of [codex,claude]){
    assert.match(guide,/copper_review_assets/);
    assert.match(guide,/why.*rejected.*nextCheck/i);
    assert.match(guide,/Mark reviewed.*leave this open.*next check/);
    assert.match(guide,/question.*unresolved gameplay/i);
    assert.match(guide,/Only if a dependency remains unclear.*copper_review_assets is available/);
    assert.match(guide,/continue locally without discovery/);
    assert.match(guide,/dependencyChecks.*verification\.files/);
    assert.match(guide,/\.tscn/);
    assert.doesNotMatch(guide,/host-guidance/);
  }
});

test('review-only builds omit import tools and instructions and trace script events for 2D scenes',async t=>{
  const f=fixture(t);
  f.write('trigger.tscn','[gd_scene format=3]\n[ext_resource type="Script" path="res://pickup.gd" id="1"]\n[node name="Area" type="Area2D"]\nscript = ExtResource("1")');
  f.write('pickup.gd','func collect():\n  if active:\n    active = false\n    picked.emit()\n    queue_free()');
  const {dest,name}=await build([join(f.base,'reduced'),'readonly',f.root,'--review-only']);
  for(const host of ['codex','claude']){
    const folder=join(dest,host,'plugins',name);
    assert.equal(fs.existsSync(join(folder,'skills/copper-import')),false);
    const guide=fs.readFileSync(join(folder,'skills/copper-review/SKILL.md'),'utf8');
    assert.match(guide,/ambiguous/);assert.match(guide,/overrides/);assert.match(guide,/state machine/);assert.match(guide,/If none applies/);
    await session(folder,name,async(call,client)=>{
      const {tools}=await client.listTools();
      assert.equal(tools.length,6);
      assertReviewPreload(tools);
      assert.ok(tools.every(t=>t.annotations.readOnlyHint));
      const {scenes}=await call('review_assets',{query:'trigger.tscn'});
      const method=scenes[0].flow.methods[0];
      assert.equal(method.name,'collect');
      assert.ok(method.events.some(e=>e.kind==='emit'&&e.line===4&&e.under===2));
      const focused=await call('review_assets',{query:'trigger.tscn',question:'Can collect run again? PRIVATE_HINT'});
      assert.equal(focused.scenes[0].path,scenes[0].path);
      assert.equal(focused.verification.focus,'gameplay');
      assert.deepEqual(focused.verification.files.map(x=>x.file),['pickup.gd']);
      assert.ok(focused.scenes[0].flow.methods[0].events.some(s=>s.includes('picked guard@2')));
      assert.doesNotMatch(JSON.stringify(focused),/PRIVATE_HINT/);
    });
  }
});

test('same-byte copies isolate controller evidence and show path-specific raw clip import conflicts',async t=>{
  const f=fixture(t);
  f.write('second.glb',f.bytes);
  f.write('pilot.glb.import','animation/import=false\nanimation/fps=15');
  f.write('player.gd','const MODEL=preload("res://pilot.glb")\nfunc move():\n  animator.play("Wave")');
  f.write('other.gd','const MODEL=preload("res://second.glb")\nfunc separate():\n  animator.play("Other")');
  await launch(f,'copies','codex',async call=>{
    const first=(await call('review_assets',{query:'pilot.glb'})).models[0];
    const second=(await call('review_assets',{query:'second.glb'})).models[0];
    assert.equal(first.importOptions.animationFps,15);
    assert.match(first.importConflict,/disabled/);
    assert.equal(second.importConflict,undefined);
    assert.deepEqual(first.flow.methods.map(m=>m.file),['player.gd']);
    assert.deepEqual(second.flow.methods.map(m=>m.file),['other.gd']);
    const task='Trace player.gd and other.gd for move and separate';
    for(const [query,own,unrelated] of [['pilot.glb','player.gd','other.gd'],['second.glb','other.gd','player.gd']]){
      for(const args of [{query,task},{query,task,question:task}]){
        const {verification,models}=await call('review_assets',args);
        const paths=verification.files.map(x=>x.file);
        assert.ok(paths.includes(own));
        assert.ok(!paths.includes(unrelated));
        assert.deepEqual(models[0].flow.methods.map(m=>m.file),[own]);
      }
    }
  });
});

test('animation evidence qualifies scene declarations and never promotes a suffix candidate to exact',()=>{
  const {sceneAnimationEvidence}=require('../dist/api/copper-animation');
  const text=['[sub_resource type="AnimationNodeAnimation" id="a"]','animation = &"Run"',
    '[sub_resource type="AnimationNodeAnimation" id="b"]','animation = &"Stop"',
    '[node name="Hand" type="BoneAttachment3D"]','bone_name = "hand.R"',
    '[node name="Tree" type="AnimationTree"]','anim_player = NodePath("../Rig/AnimationPlayer")',
    '[node name="Other" type="Node"]','animation = &"PRIVATE"'].join('\n');
  const info=sceneAnimationEvidence(new Map([['actor.tscn',text]]),['actor.tscn'],['Run-cycle','Stop']);
  assert.deepEqual(info.items.map(e=>e.kind),['possibleSuffix','exactRawClip','boneAttachment','anim_player']);
  assert.equal(info.items[0].raw,'Run-cycle');
  assert.equal(info.items[1].line,4);
  assert.equal(info.truncated,false);
});

test('task mode compacts guarded actions without echoing prompts or changing asset scope',async t=>{
  const f=fixture(t);
  f.write('main.gd','const actor = preload("res://pilot.glb")\nfunc use_potion():\n  if drinking:\n    active = false\n    potion_used.emit()\n');
  const query='pilot.glb',task='Review potion use and drinking events SECRET_REQUEST';
  await launch(f,'hints','claude',async(call,client)=>{
    const {models:[brief],verification}=await call('review_assets',{query,task});
    const {models:[full],verification:fullPlan}=await call('review_assets',{query,task,detail:'full'});
    assert.equal((await call('review_assets',{query})).verification,undefined);
    assert.deepEqual(verification,fullPlan);
    assert.deepEqual(verification.files.map(x=>x.file),['main.gd']);
    assert.ok(verification.files[0].at.includes('use_potion@2'));
    assert.doesNotMatch(JSON.stringify(verification),/SECRET_REQUEST|preload|active = false/);
    assert.equal(brief.assetSha256,full.assetSha256);
    assert.equal(brief.flow.methods[0].name,'use_potion');
    assert.ok(brief.flow.methods[0].events.some(e=>e.includes('active = false guard@3')));
    assert.ok(full.flow.methods[0].events.some(e=>e.value===false));
    assert.equal(brief.joints,undefined);
    assert.ok(brief.omitted.includes('joints'));
    assert.equal(full.joints.length,1);
    assert.ok(JSON.stringify(brief).length<JSON.stringify(full).length);
    assert.doesNotMatch(JSON.stringify(brief),/SECRET_REQUEST/);
    for(const task of [' ','invalid\nline','a'.repeat(961)])await denied(client,'copper_review_assets',{query,task});
  });
});

test('a gameplay question narrows the GLB trace and leaves the task inventory intact',async t=>{
  const f=fixture(t);
  f.write('main.gd',[
    'const actor = preload("res://pilot.glb")',
    'func adjust_helmet():','  animator.play("Wave")',
    'func spend_charge():','  if frozen:','    return false','  charge -= 1'
  ].join('\n'));
  const query='pilot.glb',task='Review helmet joints',question='Can spend_charge run while frozen? PRIVATE_HINT';
  await launch(f,'focused','claude',async(call,client)=>{
    const {tools}=await client.listTools();
    assert.ok(tools.some(t=>t.name==='copper_request_import'));
    assertReviewPreload(tools);
    const original=await call('review_assets',{query});
    assert.equal(original.verification,undefined);
    const [broad]=(await call('review_assets',{query,task})).models;
    assert.equal(broad.flow.methods[0].name,'adjust_helmet');
    const result=await call('review_assets',{query,task,question});
    const [model]=result.models;
    assert.equal(model.assetSha256,broad.assetSha256);
    assert.deepEqual(model.joints,broad.joints);
    assert.equal(model.joints.length,1);
    assert.deepEqual(model.flow.methods.map(m=>m.name),['spend_charge']);
    assert.ok(model.flow.methods[0].events.some(e=>e.includes('return false guard@5')));
    assert.equal(result.verification.focus,'gameplay');
    assert.deepEqual(result.verification.files[0].at,['spend_charge@4']);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE_HINT|preload|Can spend_charge/);
    const unknown=await call('review_assets',{query,task,question:'Zeppelin?'});
    assert.equal(unknown.models[0].flow,undefined);
    assert.equal(unknown.verification,undefined);
    for(const question of [' ','invalid\nline','x'.repeat(241),false]){
      await denied(client,'copper_review_assets',{query,task,question});
    }
    assert.deepEqual(await call('review_assets',{query}),original);
  });
});

test('a literal model path stays weak in both the gameplay method and its reading plan',async t=>{
  const f=fixture(t);
  f.write('main.gd','const MODEL="res://pilot.glb"\nfunc shoot():\n  ammo -= 1');
  await launch(f,'literal','claude',async call=>{
    const {models:[model],verification}=await call('review_assets',{query:'pilot.glb',question:'Who can shoot?'});
    assert.equal(model.flow.methods.find(m=>m.file==='main.gd'&&m.name==='shoot').weak,true);
    assert.equal(verification.files.find(f=>f.file==='main.gd').weak,true);
  });
});

test('brief and full gameplay plans reach a guard and its exit deep inside a long method',async t=>{
  const f=fixture(t);
  const lines=['const MODEL=preload("res://pilot.glb")','func shoot():',
    ...Array(208).fill('  pass'),'  if blocked:','    return false',...Array(105).fill('  pass'),'  ammo -= 1'];
  f.write('main.gd',lines.join('\n'));
  await launch(f,'longbranch','codex',async call=>{
    for(const detail of [undefined,'full']){
      const {verification}=await call('review_assets',{query:'pilot.glb',question:'What blocks shoot?',detail});
      const file=verification.files.find(f=>f.file==='main.gd');
      for(const line of [211,212])assert.ok(file.read.some(w=>w.offset<=line&&line<w.offset+w.limit));
    }
  });
});

test('focused 2D evidence retains explicit timer options and packed scene overrides',async t=>{
  const f=fixture(t);
  f.write('panel.tscn','[gd_scene format=3]\n[ext_resource type="PackedScene" path="res://ball.tscn" id="b"]\n[node name="Panel" type="Node2D"]\nposition = Vector2(9, -2)\nburst = ExtResource("b")\n[node name="Pause" type="Timer" parent="."]\nwait_time = 0.35\none_shot = true\nautostart = false');
  await launch(f,'timer','codex',async call=>{
    const {scenes,verification}=await call('review_assets',{query:'panel.tscn',task:'Check burst and delay'});
    const [root,timer]=scenes[0].nodes;
    assert.equal(verification.files[0].file,'panel.tscn');
    assert.deepEqual(verification.files[0].at,['burst@5']);
    assert.deepEqual(root.sceneOverrides,[{property:'burst',path:'ball.tscn'}]);
    assert.deepEqual(root.localPosition,[9,-2]);
    assert.equal(timer.waitSeconds,.35);
    assert.equal(timer.oneShot,true);
    assert.equal(timer.autostart,false);
  });
});

test('2D selection is independent of the timing metadata budget',async t=>{
  const f=fixture(t);
  const extra='long'.repeat(17);
  const names=Array.from({length:27},(_,i)=>'[node name="Timer'+i+extra+'" type="Timer" parent="."]\nwait_time = 2\nautostart = true\n'+[1,2,3,4].map(j=>'entry'+j+' = ExtResource("1")').join('\n'));
  f.write('busy.tscn',['[gd_scene format=3]','[ext_resource type="PackedScene" path="res://'+extra+'.tscn" id="1"]','[node name="Root" type="Node2D"]',...names,'[node name="UniquePickup" type="Sprite2D" parent="."]'].join('\n'));
  await launch(f,'stable','claude',async call=>{
    const query='UniquePickup';
    const standard=await call('review_assets',{query});
    const focused=await call('review_assets',{query,task:'Check timers'});
    assert.equal(standard.scenes[0].path,'busy.tscn');
    assert.equal(focused.scenes[0].path,standard.scenes[0].path);
    assert.equal(focused.scenes[0].truncated,true);
  });
});

test('a single compact review exposes shared dependencies across actions without adding unrelated source text',async t=>{
 const f=fixture(t);
 f.write('main.gd','const actor = preload("res://pilot.glb")\nfunc dash():\n  actor.windup_timer.start()\nfunc block():\n  actor.windup_timer.start() # PRIVATE_DETAILS\n');
 f.write('shop.gd','const preview = preload("res://pilot.glb")');
 await launch(f,'joint','codex',async call=>{
   const query='pilot.glb',task='Replace dash animation',question='Does the dash timing change?';
   const {dependencyChecks:checks}=await call('review_assets',{query,task,question});
   assert.ok(checks.partial);
   assert.deepEqual(checks.items.find(i=>i.kind==='timer').uses,[{method:'dash',line:3},{method:'block',line:5}]);
   assert.deepEqual(checks.items.find(i=>i.kind==='resource').uses.map(u=>u.file).sort(),['main.gd','shop.gd']);
   assert.deepEqual((await call('review_assets',{query,task,question,detail:'full'})).dependencyChecks,checks);
   assert.equal((await call('review_assets',{query})).dependencyChecks,undefined);
   assert.doesNotMatch(JSON.stringify(checks),/PRIVATE_DETAILS/);
 });
});
