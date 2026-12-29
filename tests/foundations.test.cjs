const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const {join}=require('node:path');
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');

const bundle=buildSync({stdin:{contents:"export * from './ui/foundation';export * from './ui/game-kits';export * from './ui/foundation-guidance';export * from './ui/foundation-godot';export * from './ui/reuse';export {starterFile} from './ui/foundation-art'",resolveDir:process.cwd()},
  target:'node22',loader:{'.gd':'text','.gz':'binary','.wav':'binary'},bundle:true,platform:'node',write:false,format:'cjs'});
const lib={};
const Reader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(bytes=>{this.result=bytes;this.onloadend();});}};
new Function('module','FileReader',bundle.outputFiles[0].text)(lib,Reader);
const {archive,initial,valid,localEdit,classicModes,modes,layout,catalog,atlas}=lib.exports;
test('recipe changes are bounded, repeatable, and leave the original alone',()=>{
  assert.deepEqual(localEdit(initial,'snow, faster with 7 crystals'),{...initial,theme:'snow',speed:6,count:7});
  assert.deepEqual(localEdit(initial,'create a boss'),initial);
  assert.equal(localEdit(initial,'Fit Rover and use Tower').fits,3);
  const all=Object.keys(lib.exports.palettes).flatMap(theme=>lib.exports.starterAssets(theme));
  assert.equal(new Set(all.map(a=>a.id)).size,64);
  const {validRecipe,tuned}=require('../infra/starter/workspace.cjs');
  for(const slot of all)assert(validRecipe(slot.recipe));
  assert.throws(()=>tuned({recipe:initial},JSON.stringify({...initial,script:'forbidden'})));
  for(const patch of [{seed:0},{count:9},{mode:'__proto__'},{code:'unsafe'},{fits:8},{v:3},{speed:3.5}])
    assert.equal(valid({...initial,...patch}),false);
  assert.deepEqual(layout(initial),layout({...initial,theme:'snow'}));
  assert.notDeepEqual(layout(initial),layout({...initial,seed:2}));
});
test('new levels expand without changing old recipes or hiding shuffled goals',()=>{
  const {extent,wayfinding,fitStarter,instructions}=lib.exports;
  const old={...initial,v:1};
  assert.equal(initial.v,2);
  assert.equal(extent(initial).edge,extent(old).edge*2);
  assert.equal(extent(initial).width,extent(old).width*2);
  for(const version of [old,initial]){
    const compatible=catalog(version)[1].id;
    assert.equal(fitStarter(compatible,version.theme,version).v,version.v);
    assert.equal(fitStarter(compatible,version.theme,version.v===1?initial:old),undefined);
  }
  for(const mode of Object.keys(classicModes))for(const count of [3,5,8])for(const seed of [1,2,73,99999]){
    const recipe={...initial,mode,count,seed};
    const {pads,decor}=layout(recipe),{edge,width}=extent(recipe);
    assert.equal(pads.length,count);
    assert.equal(new Set(pads.map(String)).size,count);
    assert.deepEqual(layout({...recipe,fits:7}).pads,pads);
    if(mode==='platform'){
      for(const [x,y] of pads)assert(x>54&&x<width-54&&486-y<=166);
      assert(pads.at(-1)[0]>960);
    }else{
      assert(decor.length>0);
      assert(decor.every(([x,z])=>Math.max(Math.abs(x),Math.abs(z))>edge));
      assert(pads.every(([x,z])=>Math.max(Math.abs(x),Math.abs(z))<edge));
      assert.equal(pads[0][0],0);
      assert(pads[0][1]<-13);
      assert.equal(wayfinding(recipe).marker,mode!=='shooter');
    }
  }
  for(const noun of ['gems','docks','relics','drones'])assert.equal(localEdit(initial,'6 '+noun).count,6);
  assert.match(instructions({...initial,fits:4,mode:'sim'}),/dock/);
});
// Hash uncompressed files in sorted order so ZIP dates and compression
// cannot mask a changed v1 model, texture, cue, script or slot assignment.
test('v1 starter dependencies and generated source stay pinned',async()=>{
  const hash=require('node:crypto').createHash('sha256');
  for(const mode of Object.keys(classicModes))for(const fits of [0,7]){
    const r={...initial,v:1,mode,fits,pixel:!!fits,count:fits?8:3,theme:fits?'snow':'forest'};
    const files=unzipSync(await archive(r,'Prop Dragon'));
    for(const key of Object.keys(files).sort())hash.update(key).update(files[key]);
  }
  assert.equal(hash.digest('hex'),'270028598e4da0e97335bbb71d21dbd7943513365308a449747dc19c5e33d444');
});
for(const v of [1,2])for(const mode of Object.keys(classicModes))test('playable export v'+v+' · '+mode,async t=>{
  for(const fits of [0,7]){
    const r={...initial,v,mode,fits,pixel:!!fits,count:fits?8:3,theme:fits?'snow':'forest'};
    const files=unzipSync(await archive(r,'Moon "x"\n[test]\nrun/main_scene="oops"'));
    const read=f=>new TextDecoder().decode(files[f]);
    assert(!read('project.godot').includes('[test]'));
    assert.deepEqual(JSON.parse(read('foundation.json')).recipe,r);
    const manifest=JSON.parse(read('foundation.json'));
    assert.equal(manifest.generator,'pd-foundation/'+v);
    if(v===2){
      if(mode==='platform')assert.match(read('Main.tscn'),/Camera2D/);
      else {
        assert.match(read('controller.gd'),/nearest/);
        assert.equal(read('Main.tscn').includes('name="Beacon"'),mode!=='shooter');
      }
    }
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
    const checks=[['--import'],['--quit-after','12'],['--script','verify.gd']];
    if(v===2){
      fs.copyFileSync(join(__dirname,'play-foundation.gd'),join(root,'complete.gd'));
      checks.push(['--fixed-fps','60','--script','complete.gd']);
    }
    for(const args of checks){
      const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{timeout:45000,encoding:'utf8'});
      const log=p.stdout+' '+p.stderr;
      assert.equal(p.status,0,log);
      if(args.includes('complete.gd'))assert.ok(log.includes('VERIFIED '+mode+' Complete!'),log);
      assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Parse Error/,log);
    }
  }
});

test('Community catalog contains only reproducible stock and fits every foundation slot',async()=>{
  const {inventory}=require('../scripts/community-catalog.cjs');
  const {manifest,objects}=await inventory();
  assert.equal(manifest.origin,'prop-dragon');
  assert.equal(manifest.assets.length,139);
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
    for(const v of [1,2])for(const slot of lib.exports.starterAssets(theme,v)){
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
  const row={...initial,v:1,fits:5,seed:92};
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

test('every type has at least two private-fork compatible Community kits with bounded settings',async t=>{
  const {validRecipe,tune,tuned}=require('../infra/starter/workspace.cjs');
  const {gameKits}=lib.exports;
  for(const mode of Object.keys(modes))assert.equal(gameKits.filter(k=>k.recipe.mode===mode).length,['adventure','rpg','shooter','survival'].includes(mode)?3:2);
  for(const {title,recipe:r} of gameKits){
    assert(valid(r)&&validRecipe(r),title);
    if(!r.scenario)continue;
    for(const patch of [{v:1},{scenario:'__proto__'},{scenario:[]},{mode:r.mode==='sim'?'rpg':'sim'},{extra:1}]){
      assert.equal(valid({...r,...patch}),false);
      assert.equal(validRecipe({...r,...patch}),false);
    }
    const body=tune({recipe:r,request:'faster'});
    if(atlas(r)||r.mode==='depth'){
      assert(body.instructions.includes('fixed illustrations'));
      for(const bad of [{...r,fits:1},{...r,scenario:undefined}]){
        assert(!valid(bad)&&!validRecipe(bad));
      }
    }else for(const slot of catalog(r))assert(body.instructions.includes(slot.model+'/')||slot.fitted&&body.instructions.includes('/'+slot.model));
    const {mode,v,scenario,...settings}=r;
    assert.equal(tuned({recipe:r},JSON.stringify({...settings,speed:6})).recipe.scenario,scenario);
    const files=unzipSync(await archive(r,title));
    const manifest=JSON.parse(Buffer.from(files['foundation.json']));
    assert.deepEqual(manifest.recipe,r);
    for(const slot of catalog(r)){
      assert.deepEqual(files[slot.path],await lib.exports.starterFile(r,slot.path));
      assert.equal(manifest.assets.find(a=>a.path===slot.path).source.id,slot.id);
    }
    const prop=lib.exports.sceneryPart(r);
    if(prop){
      assert.deepEqual(files[prop.path],await lib.exports.starterFile(r,prop.path));
      assert.equal(manifest.assets.find(a=>a.path===prop.path).source.id,prop.id);
      const edited=localEdit(r,'60 seconds');
      if(scenario==='rally')assert.equal(edited.seconds,60);
      if(!atlas(r)){
        const swapped=unzipSync(await archive({...r,fits:7},title));
        for(const slot of catalog(r))assert(!Buffer.from(files[slot.path]).equals(swapped[slot.path]));
      }
    }
    if(atlas(r)||r.mode==='depth'){
      assert(files['textures/backdrop.jpg'].length>20000);
      assert.equal(localEdit(r,'8 objectives').count,8);
      const alt=localEdit(r,r.theme==='snow'?'dusk':'snow');
      const tinted=unzipSync(await archive(alt,title));
      assert.notDeepEqual(tinted['controller.gd'],files['controller.gd']);
      if(!process.env.FOUNDATION_GODOT)continue;
      const root=fs.mkdtempSync(join(require('node:os').tmpdir(),'pd-atlas-'));
      t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
      for(const dir of ['assets','textures','sounds'])fs.mkdirSync(join(root,dir));
      for(const [file,bytes] of Object.entries(files))fs.writeFileSync(join(root,file),bytes);
      fs.copyFileSync(join(__dirname,mode==='depth'?'play-depth.gd':'play-atlas.gd'),join(root,'complete.gd'));
      for(const args of [['--import'],['--fixed-fps','60','--script','complete.gd']]){
        const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{timeout:20000,encoding:'utf8'});
        const log=p.stdout+' '+p.stderr;
        assert.equal(p.status,0,log);
        assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Parse Error/,log);
        if(args.includes('complete.gd'))assert.ok(log.includes('FINISH '+scenario),log);
      }
      continue;
    }
    if(mode!=='platform'){
      const alt=localEdit(r,r.theme==='snow'?'dusk':'snow');
      const tinted=unzipSync(await archive(alt,title));
      for(const path of ['textures/terrain.png','assets/landscape.glb','Main.tscn',...catalog(r).map(a=>a.path)]){
        assert(!Buffer.from(files[path]).equals(tinted[path]),title+' palette must affect '+path);
      }
    }
    if(!process.env.FOUNDATION_GODOT)continue;
    const root=fs.mkdtempSync(join(require('node:os').tmpdir(),'pd-scenario-'));
    t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
    for(const dir of ['assets','textures','sounds'])fs.mkdirSync(join(root,dir));
    for(const [file,bytes] of Object.entries(files))fs.writeFileSync(join(root,file),bytes);
    const play=fs.readFileSync(join(__dirname,scenario==='trail'?'verify-trail.gd':'play-foundation.gd'),'utf8');
    const marker='    game.set_physics_process(false)';
    const exercise=mode==='platform'?play.replace(marker,fs.readFileSync(join(__dirname,'platform-replay.gd'),'utf8')+marker):play;
    fs.writeFileSync(join(root,'complete.gd'),exercise);
    for(const args of [['--import'],['--fixed-fps','60','--script','complete.gd']]){
      const p=spawnSync(process.env.FOUNDATION_GODOT,['--headless','--path',root,...args],{timeout:45000,encoding:'utf8'});
      const log=p.stdout+' '+p.stderr;
      assert.equal(p.status,0,log);
      assert.doesNotMatch(log,/ERROR:|SCRIPT ERROR|Parse Error/,log);
      if(mode==='platform'&&args.includes('complete.gd'))assert.equal(log.match(/VERIFIED course/g)?.length,2,log);
      if(args.includes('complete.gd'))assert.ok(log.includes('VERIFIED '+mode+' Complete!'),log);
    }
  }
});

test('free remix understands scenario goals and keeps explicitly protected settings',()=>{
  const source={...initial,count:5,theme:'snow',seed:933};
  for(const noun of ['hoops','buoys','tadpoles','sentries','neighbors','log bundles','cores','scarabs','mirrors','gears','pearls','kittens','beetles']){
    assert.deepEqual(localEdit(source,'Set the number of '+noun+' to 6.'),{...source,count:6});
  }
  assert.deepEqual(localEdit(source,'Make it 4 goals but do not shuffle the layout.'),{...source,count:4});
  assert.deepEqual(localEdit(source,"Don’t use pixel art or desert. One fewer objective."),{...source,count:4});
  assert.deepEqual(localEdit(source,"No desert, but add one more objective."),{...source,count:6});
  assert.deepEqual(localEdit(source,'Add a pause menu? Do not use a forest palette.'),source);
  assert.equal(localEdit({...source,count:8},'one more objective').count,8);
  assert.equal(localEdit({...source,count:3},'one less goal').count,3);
  assert.equal(localEdit(source,'Make the goal count six').count,6);
  assert.equal(localEdit(source,'Set the number of pearls to four.').count,4);
  for(const text of ['13 objectives','2 goals','Set the number of waves to 80.'])assert.deepEqual(localEdit(source,text),source);
});

test('a slow, short v3 remix gets a playable timer suggestion without rewriting the saved challenge',()=>{
  const {gameKits,suggestedSeconds,instructions}=lib.exports;
  for(const g of gameKits)assert.equal(suggestedSeconds(g.recipe),0,g.title);
  const extreme={...gameKits.find(g=>g.recipe.scenario==='umbra').recipe,seed:295,speed:3,count:6,seconds:15};
  const pace=suggestedSeconds(extreme);
  assert(pace>18&&pace<=120);
  assert(instructions(extreme).includes('Try '+pace+' seconds'));
  assert.equal(extreme.seconds,15);
  assert.equal(suggestedSeconds({...extreme,seconds:pace}),0);
  assert.equal(suggestedSeconds({...extreme,v:2}),0);
});

test('each starter suggests a different, available choice with a working free example',()=>{
  const {gameKits,guidance,localPreview,illustrated,turnBased}=lib.exports;
  const questions=new Set();
  for(const {title,recipe:r} of gameKits){
    questions.add(guidance(r).question);
    for(const current of [r,{...r,pixel:true,fits:illustrated(r.mode)?0:r.fits^7}]){
      const {question,example,options,slot,other}=guidance(current);
      const {next,changed}=localPreview(current,example);
      assert(valid(next)&&changed,title+' · '+example);
      assert.equal(options.includes('speed'),!turnBased(r));
      assert.equal(options.includes('seconds'),r.mode==='shooter'||r.scenario==='rally');
      if(illustrated(r.mode)){
        assert.deepEqual(next,{...current,pixel:!current.pixel});
        assert.doesNotMatch(question,/swap|replace/i);
      }else{
        assert(question.includes(catalog(current)[slot].model)&&question.includes(other),title);
        assert.deepEqual(next,{...current,fits:current.fits^(1<<slot)},title);
      }
    }
  }
  assert.equal(questions.size,gameKits.length);
  assert.doesNotMatch(guidance(initial,true).question,/Scout|Rover/);
});

test('free replies distinguish a fixed cast, current settings and applied changes',()=>{
  const {gameKits,localPreview}=lib.exports;
  const vault=gameKits.find(g=>g.recipe.scenario==='vault').recipe;
  for(const fixed of gameKits.filter(g=>lib.exports.illustrated(g.recipe.mode))){
    const result=localPreview(fixed.recipe,'Replace the hero with an ice knight');
    assert.match(result.text,/artwork stays together/);
    assert.equal(result.changed,false);
    assert.deepEqual(result.next,fixed.recipe);
  }
  const same=localPreview(vault,'Use a violet dusk palette');
  assert.equal(same.changed,false);
  assert.match(same.text,/Already selected · Violet dusk/);
  const mixed=localPreview(vault,'Use a violet dusk palette and three objectives');
  assert.deepEqual(mixed.next,{...vault,count:3});
  assert.match(mixed.text,/Copper preview · 5 → 3 spires.*Preview restarted.*Already selected · Violet dusk/);
  const part=localPreview(vault,'Swap the hero for a knight and use 8-bit');
  assert.equal(part.next,vault);
  assert.deepEqual(part.proposal.next,{...vault,pixel:true});
  assert.match(part.text,/artwork stays together.*Apply only Modern → 8-bit.*Progress will be kept/);
  assert.match(localPreview(vault,'swap to 8-bit').text,/Progress kept/);
  assert.deepEqual(localPreview(vault,"Don't replace the hero, use snow").next,{...vault,theme:'snow'});
  const tower={...initial,fits:2,theme:'dusk'};
  assert.deepEqual(localPreview(tower,'Use Pine').next,{...tower,fits:0});
  assert.deepEqual(localPreview(tower,'Use Pine valley').next,{...tower,theme:'forest'});
  assert.deepEqual(localPreview(initial,'Replace the hero with Tower').next,initial);
  assert.deepEqual(localPreview(initial,'Change goal count to 3').next,{...initial,count:3});
  assert.match(localPreview(tower,'Use Tower').text,/Already selected · Tower/);
  assert.deepEqual(localPreview(tower,'Replace my character with Rover').next,{...tower,fits:3});
});

test('local changes respect the target, available rules and explicit consent',()=>{
  const {gameKits,localPreview,choiceTip}=lib.exports;
  const starter=key=>gameKits.find(g=>g.recipe.scenario===key).recipe;
  const vault=starter('vault');
  for(const request of ['Slower enemies','Make the imps slower','speed up enemies','decrease enemy speed','faster attacks','give me an ice sword','3 mirrors','2 spires','60 seconds']){
    assert.equal(localPreview(vault,request).next,vault);
    const mixed=request+' and 3 spires';
    const result=localPreview(vault,mixed);
    assert.equal(result.changed,false);
    assert.equal(result.next,vault);
    assert.equal(localEdit(vault,mixed),vault);
    assert.deepEqual(result.proposal.next,{...vault,count:3});
    assert.match(result.text,/Apply only 5 → 3 spires/);
  }
  assert.match(localPreview(vault,'Make my hero slower').text,/Hero speed 6 → 5.*Enemy speed stays/);
  const road=localPreview(starter('cinder'),'Slower speed and 4 miles');
  assert.match(road.text,/Road speed 6 → 5.*6 → 4 miles.*fuel use.*three crossings/);
  assert.match(localPreview(starter('prism'),'8 mirrors').text,/6 → 8 mirrors.*Move count depends/);
  assert.match(localPreview(starter('corsair'),'8 points and faster').text,/turn-based.*Apply only Winning score 6 → 8 points/);
  assert.match(localPreview(starter('rally'),'150 seconds and snow').text,/Apply only .*Frost peak/);
  for(const {recipe:r} of gameKits){
    assert.equal(choiceTip(r,r),'');
    assert.match(choiceTip(r,{...r,pixel:true}),/Modern → 8-bit.*\?/);
    if(lib.exports.illustrated(r.mode))assert.match(choiceTip(r,{...r,count:8}),/→ 8 .*\?/);
  }
});

test('pixel art is sampled before full-resolution world labels and HUD',()=>{
  const events=[];
  const canvas={width:960,height:540};
  const ctx={canvas,save(){},restore(){},drawImage(){events.push('art');},fillText(s){events.push(s);}};
  const {previewLabels}=require('../ui/preview-labels.ts');
  const {label,finishWorld}=previewLabels(ctx,{canvas:{width:320,height:180},drawImage(){events.push('sample');}},'white');
  label('2',35,45);
  finishWorld();
  label('Warmth',40,20);
  assert.deepEqual(events,['sample','art','2','Warmth']);
});

test('free edits name the speed target, disambiguate fights and accept the active player',()=>{
  const {gameKits,localPreview,guidance}=lib.exports;
  const get=key=>gameKits.find(g=>g.recipe.scenario===key).recipe;
  for(const r of [get('vault'),get('tide')]){
    assert.match(guidance(r).options,/hero speed/);
    for(const cmd of ['speed 8','faster','make the game slower','slower speed and 4 objectives']){
      const p=localPreview(r,cmd);
      assert.equal(p.next,r);
      assert.equal(localEdit(r,cmd),r);
      assert(p.proposal.confirmSpeed);
      assert.match(p.text,/Did you mean your hero.*Enemy speed is fixed.*Hero speed 6 →/);
      assert.notEqual(p.proposal.next.speed,r.speed);
    }
    assert.equal(localEdit(r,'hero speed 8').speed,8);
    assert.equal(localEdit(r,'make the fox faster'),r);
    const rejected=localPreview(r,'slow down the imps');
    assert.equal(rejected.next,r);
    assert.equal(rejected.proposal,undefined);
    assert.match(rejected.example,/Hero speed/);
    assert(localPreview(r,rejected.example).changed);
  }
  const fox=get('kindle');
  for(const cmd of ['make the fox faster','speed up my snow fox','Can you make my snowfox move faster?','fox speed 7',"set the fox’s speed to 7"]){
    assert.deepEqual(localEdit(fox,cmd),{...fox,speed:7},cmd);
  }
  assert.equal(localEdit(fox,'make the submarine faster'),fox);
  assert.equal(localEdit(get('trench'),'make the sub faster').speed,7);
  const race=get('corsair');
  for(const cmd of ['first to 8 points','first to eight wins','race to 8','set the winning score to 8']){
    assert.deepEqual(localEdit(race,cmd),{...race,count:8});
    assert.equal(localEdit(fox,cmd),fox);
  }
  assert.equal(localEdit(race,'first to 18 points'),race);
  assert.match(guidance(get('cinder')).options,/road speed/);
  assert.equal(localEdit(get('cinder'),'road speed 5').speed,5);
  for(const {recipe} of gameKits){
    const retry=localPreview(recipe,'make all the enemies faster').example;
    assert(localPreview(recipe,retry).changed,recipe.scenario+' · '+retry);
  }
});

test('free retries preserve the requested direction and value from First Contact',()=>{
  const {gameKits,localPreview}=lib.exports;
  const get=key=>gameKits.find(g=>g.recipe.scenario===key).recipe;
  const road=get('cinder'),vault=get('vault'),race=get('corsair');
  assert.deepEqual(localEdit(road,'Slow the road down to speed 3'),{...road,speed:3});
  assert.deepEqual(localEdit(road,'Speed up the road to 8'),{...road,speed:8});
  assert.deepEqual(localEdit(race,'Make it a longer race to 8 points'),{...race,count:8});
  assert.deepEqual(localEdit(vault,'Make my hero faster, speed 8, with 3 spires'),{...vault,count:3,speed:8});
  assert.equal(localPreview(vault,'slower speed and 3 spires').proposal.confirmSpeed,true);
  assert.equal(localPreview(road,'please go slower at speed 4').example,'Road speed 4');
  assert.equal(localPreview(road,'a little slower').example,'Road speed 5');
  assert.equal(localPreview(race,'we would like to race to 7 points').example,'First to 7 points');
  for(const cmd of ['slow the road down to 9','slow the road down to speed 2','a bit slower at speed 12']){
    const result=localPreview(road,cmd);
    assert.equal(result.next,road);
    assert.doesNotMatch(result.example,/Road speed/);
  }
  assert.equal(localEdit(vault,'Slow the imps down to speed 3'),vault);
  assert.equal(localEdit(road,'Slow the fox down to speed 3'),road);
});

test('preview directions track the current stage and leave full project instructions intact',()=>{
  const {gameKits,playHelp,firstAction,keyboardStart,instructions,extension}=lib.exports;
  for(const {recipe:r} of gameKits){
    const g=r.scenario,first=playHelp(r,'opening');
    assert.ok(first,g);
    assert.doesNotMatch(first,/Win, then|handled pot|leaf pads|vent for air|shelter site|jam trap|moving double-score/i);
    assert.equal(!!keyboardStart(r),['cinder','kindle','burrow','trench'].includes(g));
    if(keyboardStart(r))assert.match(keyboardStart(r),/Select Play preview, then/);
    assert.equal(!!firstAction(r),['corsair','prism','batter'].includes(g));
    if(extension[g]||['batter','kindle'].includes(g)){
      assert.match(instructions(r),/Win, then press E/);
      assert.match(playHelp(r,'advance'),/Press E/);
      assert.match(playHelp(r,'advance',true),/Next stage/);
      assert.notEqual(playHelp(r,'second'),first);
      assert.match(playHelp(r,'replay',true),/Replay/);
    }
    const terms={burrow:'leaf pad',prism:'both sunstones',kindle:'shelter',batter:'jam',trench:'vent',corsair:'moving dock',cinder:'pumps'};
    if(terms[g])for(const touch of [false,true]){
      assert(!playHelp(r,'opening',touch).toLowerCase().includes(terms[g]));
      assert(playHelp(r,'second',touch).toLowerCase().includes(terms[g]));
    }
  }
});

test('free count requests accept everyday qualifiers only for supported goals and ranges',()=>{
  const {gameKits,localPreview}=lib.exports;
  const get=g=>gameKits.find(k=>k.recipe.scenario===g).recipe;
  const vault=get('vault');
  const result=localPreview(vault,'Make my hero faster, speed 8, and only 3 spires');
  assert.equal(result.changed,true);
  assert.deepEqual(result.next,{...vault,speed:8,count:3});
  assert.equal(localEdit(vault,'Give me just three spires please').count,3);
  assert.equal(localEdit(get('kindle'),'Fox speed 9 with only 3 log bundles').count,3);
  assert.equal(localEdit(get('batter'),'just 8 waves').count,8);
  for(const request of ['only 2 spires','only 9 spires','only 3 mirrors','not only 3 spires','only 3 spires per room','only 3 fewer spires']){
    assert.deepEqual(localEdit(vault,request),vault,request);
  }
  const partial=localPreview(vault,'only 3 spires and slower enemies');
  assert.equal(partial.next,vault);
  assert.deepEqual(partial.proposal.next,{...vault,count:3});
});

test('length and explicit matching targets form one request without bypassing consent',()=>{
  const {gameKits,localPreview}=lib.exports;
  const get=g=>gameKits.find(k=>k.recipe.scenario===g).recipe;
  for(const [g,request,count] of [
    ['batter','Make it longer, 8 waves please',8],
    ['batter','Make it shorter with just three waves',3],
    ['tide','five waves and make it longer',5],
    ['cinder','shorter, 4 miles',4],
    ['corsair','Make the game longer, first to 8 points',8]
  ]){
    const r=get(g),out=localPreview(r,request);
    assert.equal(out.changed,true,request);
    assert.deepEqual(out.next,{...r,count});
    assert.equal(out.proposal,undefined);
  }
  const r=get('batter');
  for(const request of ['longer','longer, 5 waves','longer, 9 waves','longer, 8 miles','longer, one more wave','shorter, 8 waves','longer, 3 waves','make my volley longer, 8 waves','longer, 8 waves and change the cake','longer, 8 waves and 7 waves']){
    const out=localPreview(r,request);
    assert.equal(out.changed,false,request);
    assert.equal(out.next,r,request);
  }
  assert.equal(localPreview(r,'shorter, 8 waves').proposal.next.count,8);
  assert.equal(localPreview(r,'Make it longer, 8 waves and add a boss').proposal.next.count,8);
  assert.equal(localPreview(get('prism'),'longer, 8 mirrors').changed,false);
});

test('opening help explains beam and wave jumps without leaking them into stage two',()=>{
  const {gameKits,playHelp}=lib.exports;
  for(const [g,description] of [['prism',/several mirrors/],['batter',/two attackers/i]]){
    const r=gameKits.find(k=>k.recipe.scenario===g).recipe;
    for(const touch of [true,false]){
      assert.match(playHelp(r,'opening',touch),description);
      assert.doesNotMatch(playHelp(r,'second',touch),description);
    }
  }
});
