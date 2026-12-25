const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const {join}=require('node:path');
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');

const bundle=buildSync({stdin:{contents:"export * from './ui/foundation';export * from './ui/foundation-godot';export * from './ui/reuse';export {starterFile} from './ui/foundation-art'",resolveDir:process.cwd()},
  target:'node22',loader:{'.wav':'binary'},bundle:true,platform:'node',write:false,format:'cjs'});
const lib={};
const Reader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(bytes=>{this.result=bytes;this.onloadend();});}};
new Function('module','FileReader',bundle.outputFiles[0].text)(lib,Reader);
const {archive,initial,valid,localEdit,modes,layout,catalog}=lib.exports;
test('recipe changes are bounded, repeatable, and leave the original alone',()=>{
  assert.deepEqual(localEdit(initial,'snow, faster with 7 crystals'),{...initial,theme:'snow',speed:6,count:7});
  assert.deepEqual(localEdit(initial,'create a boss'),initial);
  assert.equal(localEdit(initial,'Fit Rover and use Tower').fits,3);
  const all=Object.keys(lib.exports.palettes).flatMap(lib.exports.starterAssets);
  assert.equal(new Set(all.map(a=>a.id)).size,64);
  const {validRecipe,tuned}=require('../infra/starter/workspace.cjs');
  for(const slot of all)assert(validRecipe(slot.recipe));
  assert.throws(()=>tuned({recipe:initial},JSON.stringify({...initial,script:'forbidden'})));
  for(const patch of [{seed:0},{count:9},{mode:'__proto__'},{code:'unsafe'},{fits:8},{v:2},{speed:3.5}])
    assert.equal(valid({...initial,...patch}),false);
  assert.deepEqual(layout(initial),layout({...initial,theme:'snow'}));
  assert.notDeepEqual(layout(initial),layout({...initial,seed:2}));
});
// Hash uncompressed files in sorted order so ZIP dates and compression
// cannot mask a changed v1 model, texture, cue, script or slot assignment.
test('v1 starter dependencies and generated source stay pinned',async()=>{
  const hash=require('node:crypto').createHash('sha256');
  for(const mode of Object.keys(modes))for(const fits of [0,7]){
    const r={...initial,mode,fits,pixel:!!fits,count:fits?8:3,theme:fits?'snow':'forest'};
    const files=unzipSync(await archive(r,'Prop Dragon'));
    for(const key of Object.keys(files).sort())hash.update(key).update(files[key]);
  }
  assert.equal(hash.digest('hex'),'270028598e4da0e97335bbb71d21dbd7943513365308a449747dc19c5e33d444');
});
for(const mode of Object.keys(modes))test('playable export · '+mode,async t=>{
  for(const fits of [0,7]){
    const r={...initial,mode,fits,pixel:!!fits,count:fits?8:3,theme:fits?'snow':'forest'};
    const files=unzipSync(await archive(r,'Moon "x"\n[test]\nrun/main_scene="oops"'));
    const read=f=>new TextDecoder().decode(files[f]);
    assert(!read('project.godot').includes('[test]'));
    assert.deepEqual(JSON.parse(read('foundation.json')).recipe,r);
    const manifest=JSON.parse(read('foundation.json'));
    assert.equal(manifest.assets.length,mode==='platform'?7:8);
    for(const a of manifest.assets){
      assert.equal(require('node:crypto').createHash('sha256').update(files[a.path]).digest('hex'),a.sha256);
      if(a.path.endsWith('wav'))assert.equal(read(a.path).slice(0,4),'RIFF');
    }
    for(const slot of catalog(r)){
      assert(read('Main.tscn').includes('res://'+slot.path));
      assert.equal(read(slot.path).slice(0,4),mode==='platform'?'<svg':'glTF');
    }
    if(!process.env.FOUNDATION_GODOT)continue;
    const root=fs.mkdtempSync(join(require('node:os').tmpdir(),'pd-game-'));
    t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
    for(const dir of ['assets','textures','sounds'])fs.mkdirSync(join(root,dir));
    for(const [file,bytes] of Object.entries(files))fs.writeFileSync(join(root,file),bytes);
    fs.writeFileSync(join(root,'verify.gd'),`extends SceneTree

func _initialize():
    run.call_deferred()

func run():
    var game = load("res://Main.tscn").instantiate()
    root.add_child(game)
    await physics_frame
    if InputMap.action_get_events("turn_left")[0].physical_keycode != KEY_LEFT or InputMap.action_get_events("turn_right")[0].physical_keycode != KEY_RIGHT:
        push_error("Wrong turn keys")
    Input.action_press("right")
    await physics_frame
    await physics_frame
    Input.action_release("right")
    if game.pilot.position.x <= ${mode==='platform'?40:0}:
        push_error("Movement failed")
    ${mode==='shooter'?'Input.action_press("action")':mode==='platform'?'game.pilot.position = game.get_node("Goal0").position':'game.pilot.position = game.get_node("Goal0").position\n    Input.action_press("interact")'}
    await physics_frame
    await physics_frame
    if game.score != 1:
        push_error("Objective failed")
    game.set_physics_process(false)
    await create_timer(1.5).timeout
    game.queue_free()
    await process_frame
    quit()
`);
    for(const args of [['--import'],['--quit-after','12'],['--script','verify.gd']]){
      const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{timeout:45000,encoding:'utf8'});
      const log=p.stdout+' '+p.stderr;
      assert.equal(p.status,0,log);
      assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Parse Error/,log);
    }
  }
});

test('Community catalog contains only reproducible stock and fits every foundation slot',async()=>{
  const {inventory}=require('../scripts/community-catalog.cjs');
  const {manifest,objects}=await inventory();
  assert.equal(manifest.origin,'prop-dragon');
  assert.equal(manifest.assets.length,75);
  const byId=new Map(manifest.assets.map(a=>[a.id,a]));
  for(const asset of manifest.assets){
    const file=objects.get(asset.file);
    assert.equal(file.length,asset.bytes);
    assert.equal(await lib.exports.fingerprint(file),asset.sha256);
    assert.ok(asset.file.startsWith('objects/'+asset.sha256+'.'));
    assert.ok(!('prompt' in asset||'owner' in asset||'project' in asset));
    if(asset.kind==='model'){
      const bytes=Buffer.from(file);
      assert.equal(bytes.toString('ascii',0,4),'glTF');
      const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
      assert.ok(doc.meshes.length);
      assert.ok(doc.buffers.every(b=>!b.uri)&&!doc.images?.length);
    }
    if(['animation','rig'].includes(asset.kind))assert.ok(JSON.parse(Buffer.from(file)).format);
  }
  for(const theme of Object.keys(lib.exports.palettes)){
    for(const slot of lib.exports.starterAssets(theme)){
      const r=lib.exports.fitStarter(slot.id,theme);
      assert.ok(valid(r)&&catalog(r).some(a=>a.id===slot.id));
      const stock=byId.get(slot.id);
      const bytes=await lib.exports.starterFile(r,slot.path);
      assert.deepEqual(bytes,objects.get(stock.file));
      bytes.fill(0);
      assert.deepEqual(await lib.exports.starterFile(r,slot.path),objects.get(stock.file));
    }
  }
  assert.equal(lib.exports.fitStarter('pd-v1-forest-fox','forest',initial),undefined);
  assert.equal(lib.exports.fitStarter('private-123','forest'),undefined);
  const row={...initial,fits:5,seed:92};
  assert.deepEqual(lib.exports.fitStarter('pd-v1-snow-tower','snow',row),{...row,theme:'snow',fits:7});
  const game=unzipSync(await archive(row,'Secret project title'));
  const {assets}=JSON.parse(Buffer.from(game['foundation.json']));
  for(const asset of assets){
    if(asset.source.origin==='local-scenery')continue;
    assert.equal(asset.source.origin,'prop-dragon');
    assert.equal(byId.get(asset.source.id).sha256,asset.sha256);
  }
  assert.doesNotMatch(JSON.stringify(manifest),/Secret project/);
});

test('private inventory checks source receipts, legacy compatibility, altered and failed results',async()=>{
  const {renderReceipt}=require('../infra/starter/render-receipt.cjs');
  const {openRender,renderEntries}=lib.exports;
  const result={title:'Pocket',surfaces:[{name:'shell'}]};
  const render=renderReceipt('mesh',result,'test');
  const item={type:'mesh',status:'ready',render,id:'a'};
  assert.equal(render.visibility,'private');
  assert.equal(renderReceipt('review','internal feedback'),undefined);
  assert.equal(renderReceipt('design',result,'test').content,'parts');
  assert.deepEqual(renderEntries([item,{...item,status:'failed'},{...item,type:'review'},{...item,type:'sound'}]),[{...item,number:1}]);
  assert.equal((await openRender(item,{item,result})).sourceHash,render.sha256);
  const old={...item,render:undefined};
  assert.equal((await openRender(old,{item:old,result})).sourceHash,render.sha256);
  for(const patch of [{id:'b'},{status:'working'},{render:undefined},{render:{...render,visibility:'public'}},
    {render:{...render,bytes:1}},{render:{...render,content:'jpeg'}}]){
    await assert.rejects(openRender(item,{item:{...item,...patch},result}),/verify/);
  }
  await assert.rejects(openRender(item,{item,result:{...result,title:'Changed'}}),/verify/);
  const image=Buffer.from('jpeg fixture').toString('base64');
  const photo={...item,type:'image',render:renderReceipt('image',image,'test')};
  assert.equal((await openRender(photo,{item:photo,image})).image,'data:image/jpeg;base64,'+image);
  await assert.rejects(openRender(photo,{item:photo,image:'AA=='}),/verify/);
});
