'use strict';
// Exercise the packaged API and private child IPC. Use a disposable catalog,
// no key, no signed-in account and no requests outside loopback.
const {service}=require('../native.cjs');
const {join}=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {createServer}=require('node:net');
async function run(){
  const root=join(__dirname,'../out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/Resources/studio');
  const profile=fs.mkdtempSync('/private/tmp/pd-agent-test-');
  const game=fs.mkdtempSync('/private/tmp/pd-sync-test-');
  const server=createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  let called=0;
  const native=service(root,profile,profile,port,undefined,async request=>{
    assert.equal(request.op,'agent');
    assert.equal(request.task,'discuss');
    assert.deepEqual(request.images,[]);
    assert.equal(JSON.parse(request.prompt).question,'Describe Beacon.');
    called++;
    return {output:{reply:'Workshop robot'},usage:{input:300,output:16,cached:0,reasoning:0}};
  });
  try{
    await native.start();
    const path='/api/copper/library/workshop/thread';
    const call=async(route,body)=>{
      const response=await fetch('http://127.0.0.1:'+port+route,{method:body?'POST':'GET',
        headers:{'X-Desktop-Session':native.key,'X-Copper-Action':'studio','Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined});
      assert.ok(response.ok,'API returned '+response.status);
      return response.json();
    };
    const state=await call(path);
    assert.equal(state.provider,'propdragon');
    assert.ok(state.enabled&&state.reviews);
    const reply=await call(path,{question:'Describe Beacon.',intent:'ask'});
    assert.equal(reply.reply,'Workshop robot');
    const {glb,fitted}=require('../../infra/starter/model.cjs');
    const bytes=glb(fitted('lantern','{"body":"CA773A","trim":"005354","accent":"FCE598","height":1.1}'));
    const saved=await require('../native.cjs').keepCreation(profile,{name:'Copper lantern.glb',bytes:bytes.toString('base64')});
    const library=await call('/api/copper/creations',{});
    assert.equal(library.assets[0].path,saved.path);
    assert.equal(library.assets[0].facts.triangles,400);
    const model=fitted('lantern','{"body":"CA773A","trim":"005354","accent":"FCE598","height":1.1}');
    model.parts[0][1]='61c9b8';
    const changed={name:'Copper lantern.glb',key:'0000000000000#legacy',originalHash:saved.hash,revision:{version:2,parts:model.parts},bytes:glb(model).toString('base64')};
    const file=await fetch('http://127.0.0.1:'+port+'/api/projects/creations/assets/'+library.assets[0].id+'/file',{headers:{'X-Desktop-Session':native.key}});
    assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
    await require('../native.cjs').keepCreation(profile,changed);
    const v2=await call('/api/copper/creations',{});
    assert.equal(v2.assets.length,1);
    assert.equal(v2.assets[0].id,library.assets[0].id);
    assert.equal(v2.assets[0].creation.revision.version,2);
    assert.equal(v2.assets[0].creation.revision.parts[0][1],'61c9b8');
    assert.notEqual(v2.assets[0].version,library.assets[0].version);
    assert.equal(called,1);
    assert.deepEqual((await call('/api/metrics/usage')).days,[]);
    fs.writeFileSync(join(game,'project.godot'),'[application]\nconfig/name="Firefly"\n[input]\njump={\n}\n');
    fs.writeFileSync(join(game,'lamp.glb'),bytes);
    fs.writeFileSync(join(game,'player.gd'),'func tick():\n    print(Input.is_key_pressed(KEY_A))');
    const id=await native.add(game);
    await native.stop();
    await native.start();
    async function scanUntil(accept){
      for(let i=0;i<90;i++){
        const doc=await call('/api/projects/'+id);
        if(doc.game&&accept(doc))return doc;
        await new Promise(resolve=>setTimeout(resolve,250));
      }
      throw Error('Timed out waiting for Godot catalog');
    }
    const reloaded=await call('/api/projects/creations');
    assert.equal(reloaded.assets[0].creation.revision.version,2);
    console.log('Revised GLB kept the model ID, updated the catalog and survived restart.');
    const initial=await scanUntil(doc=>doc.game.rawKeys.length===1);
    assert.equal(initial.game.name,'Firefly');
    assert.deepEqual(initial.game.actions,['jump']);
    assert.equal(initial.catalog.length,2);
    fs.writeFileSync(join(game,'player.gd'),'func tick():\n    print(InputMap.action_get_events("jump"))');
    fs.writeFileSync(join(game,'world.tscn'),'[gd_scene format=3]\n');
    const updated=await scanUntil(doc=>doc.game.inputHelp&&doc.catalog.length===3);
    assert.equal(updated.game.rawKeys.length,0);
    assert.notEqual(initial.revision,updated.revision);
    assert.equal(initial.assets[0].version,updated.assets.find(a=>a.kind==='model').version);
    fs.unlinkSync(join(game,'world.tscn'));
    await scanUntil(doc=>doc.game.inputHelp&&doc.catalog.length===2);
    assert.equal(called,1);
    console.log('Godot root registration, live edit, addition, removal and stable model version passed.');
    console.log('Connected Desktop with no personal credentials used Prop Dragon AI once, without recording a BYO charge.');
  }finally{
    await native.stop();
    fs.rmSync(game,{recursive:true,force:true});
    fs.rmSync(profile,{recursive:true,force:true});
  }
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
