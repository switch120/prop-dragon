const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {permits}=require('../host.cjs');
const build=require('../foundation-build.cjs');

test('native Foundation handoff generates trusted files in a fresh location only',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'pd-foundation-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const bundle=join(dir,'foundation-game.cjs');
  build(bundle);
  const {createGame}=require(bundle);
  const request={name:'My game',recipe:{v:1,mode:'adventure',theme:'snow',speed:5,count:5,seconds:45,seed:1,fits:0}};
  const allowed=arg=>permits('studio','boot','studio',true,'foundation',arg,true);
  assert.ok(allowed(request));
  const current={name:'Canyon',recipe:{...request.recipe,v:2,mode:'sim',fits:6}};
  assert.ok(allowed(current));
  assert.ok(!allowed({...current,recipe:{...current.recipe,v:3}}));
  const groups={
    adventure:['trail','rally','airmail'],platform:['star','clock'],rpg:['post','lotus','spirit'],
    sim:['harbor','outpost'],shooter:['umbra','reactor','swarm'],puzzle:['prism','burrow'],
    depth:['vault','tide'],strategy:['batter','corsair'],survival:['kindle','cinder','trench']
  };
  for(const [mode,games] of Object.entries(groups))for(const scenario of games){
    const pilot={name:scenario,recipe:{...request.recipe,v:3,mode,scenario}};
    assert.ok(!allowed({...pilot,recipe:{...pilot.recipe,mode:mode==='sim'?'platform':'sim'}}));
    assert.ok(allowed(pilot));
    const target=await createGame(dir,pilot);
    const manifest=JSON.parse(await fs.readFile(join(target,'foundation.json')));
    assert.deepEqual(manifest.recipe,pilot.recipe);
    const flat=['platform','puzzle','strategy','survival'].includes(mode);
    const part=mode==='depth'?'strike.png':scenario==='trail'?'relay.glb':flat?'bonus.svg':'bonus.glb';
    assert.ok(manifest.assets.some(a=>a.path==='assets/'+part),scenario);
    assert.equal(manifest.assets.filter(a=>a.path.endsWith('.wav')).length,mode==='depth'?3:4);
    for(const {path,sha256} of manifest.assets)
      assert.equal(require('node:crypto').createHash('sha256').update(await fs.readFile(join(target,path))).digest('hex'),sha256);
  }
  assert.ok(!allowed({...request,path:'/tmp/arbitrary'}));
  await assert.rejects(createGame(dir,{...request,recipe:{...request.recipe,code:'unsafe'}}));
  const root=await createGame(dir,request);
  assert.match(await fs.readFile(join(root,'project.godot'),'utf8'),/My game/);
  const manifest=JSON.parse(await fs.readFile(join(root,'foundation.json')));
  assert.deepEqual(manifest.recipe,request.recipe);
  assert.equal(manifest.generator,'pd-foundation/1');
  for(const {path,sha256} of manifest.assets)
    assert.equal(require('node:crypto').createHash('sha256').update(await fs.readFile(join(root,path))).digest('hex'),sha256);
  const profile=join(dir,'profile');
  await fs.mkdir(profile);
  await fs.writeFile(join(profile,'projects.json'),'{}');
  const runtime=require('../native.cjs').service(join(dir,'app'),profile,dir);
  const id=await runtime.add(root);
  assert.equal(JSON.parse(await fs.readFile(join(profile,'projects.json')))[id],root);
  const catalog=await require('../../dist/api/scan.js').scan(root);
  assert.ok(catalog.assets.some(a=>a.kind==='model'));
  assert.ok(catalog.assets.some(a=>a.kind==='sound'));
  const latest=await createGame(dir,current);
  const generated=JSON.parse(await fs.readFile(join(latest,'foundation.json')));
  assert.equal(generated.generator,'pd-foundation/2');
  assert.ok(generated.slots.every(s=>s.id.startsWith('pd-v2-')));
  const updated=await require('../../dist/api/scan.js').scan(latest);
  assert.ok(updated.assets.some(a=>a.kind==='model'));
  assert.ok(updated.assets.some(a=>a.kind==='sound'));
  await fs.writeFile(join(root,'controller.gd'),'custom');
  await assert.rejects(createGame(dir,request),{code:'EEXIST'});
  await assert.rejects(createGame(join(root,'assets'),request),/outside/);
  assert.equal(await fs.readFile(join(root,'controller.gd'),'utf8'),'custom');
  await createGame(dir,{name:'Platformer',recipe:{...request.recipe,mode:'platform'}});
});
