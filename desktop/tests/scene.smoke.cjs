// Run from the repository root after packaging on an Apple silicon Mac.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const sharp=require('sharp');

async function verify(){
  const studio=path.resolve(process.env.STUDIO||'desktop/out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/Resources/studio');
  const tmp=await fs.mkdtemp('/private/tmp/pd-scene-smoke-');
  try{
    const id='0000000000000001',root=path.join(tmp,'fixture');
    await fs.mkdir(root);
    await fs.writeFile(path.join(tmp,'projects.json'),JSON.stringify({[id]:root}));
    process.env.PD_NATIVE_HOME=tmp;
    process.chdir(studio);
    const {scan}=require(path.join(studio,'dist/api/scan'));
    const {serveScene}=require(path.join(studio,'dist/api/scene-preview'));
    await fs.writeFile(path.join(root,'project.godot'),'config_version=5\n[application]\nconfig/name="Preview test"');
    await fs.copyFile(path.join(studio,'samples/rig.glb'),path.join(root,'robot.glb'));
    await fs.writeFile(path.join(root,'shape.gd'),'extends Node3D\nvar mesh := SphereMesh.new()\n');
    await fs.writeFile(path.join(root,'workbench.tscn'),[
      '[gd_scene format=3]',
      '[ext_resource path="res://robot.glb" id="rig" type="PackedScene"]',
      '[ext_resource path="res://shape.gd" id="script" type="Script"]',
      '[node name="Stage" type="Node3D"]','script = ExtResource("script")',
      '[node name="Robot" parent="." instance=ExtResource("rig")]'
    ].join('\n'));
    const {assets}=await scan(root);
    const doc={assets,id,revision:'fixture'};
    const catalog={entries:new Map([[id,doc]]),failures:new Set()};
    for(const kind of ['scene','procedural']){
      const item=assets.find(a=>a.kind===kind);
      const req={method:'GET',headers:{'x-studio-preview':'local'},query:{v:item.version,r:doc.revision}};
      const res={setHeader(){},type(type){assert.equal(type,'image/png');return this;},
        send(image){this.image=image;},json(info){this.info=info;},
        status(code){throw Error('Did not get a frame. HTTP '+code);}};
      await serveScene(catalog,doc,item,'inspect',req,res);
      assert.equal(res.info.renderable,true);
      await serveScene(catalog,doc,item,'frame',req,res);
      const image=sharp(res.image),meta=await image.metadata();
      assert.deepEqual([meta.width,meta.height],[1280,720]);
      const {channels}=await image.stats();
      assert.ok(channels[1].stdev>8,'Frame is empty or uniform');
      console.log('Godot static preview passed',kind);
    }
  }finally{await fs.rm(tmp,{recursive:true,force:true});}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
