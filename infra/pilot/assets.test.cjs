const test=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const source=buildSync({entryPoints:['ui/asset-transfer.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
const mod={exports:{}};
new Function('module','exports',source)(mod,mod.exports);
const {formats,validateFile,packStudio,unpackStudio,uploadFile}=mod.exports;

test('Studio transport keeps editable data and detaches local IDs',async()=>{
 const point={x:.5,y:.5};
 const tracks=[{index:2,bone:'arm',axis:'x',gain:1,poses:[{time:0,pivot:point,tip:{x:1,y:0}}]}];
 for(const [kind,meta] of [['rig',{body:'Biped',joints:[{name:'Hip',...point,parent:-1}]}],
      ['animation',{tracks,duration:1,cues:[{time:.3,phase:'During',text:'Look up'}]}]]){
   const file=packStudio({title:'Test',kind,notes:'Instructions',meta,modelId:'private',project:'hidden',id:'x'});
   assert.equal(formats.kind(file.name),kind);
   assert.equal((await file.text()).includes('private'),false);
   const item=await unpackStudio(file);
   assert.deepEqual(item.meta,meta);
   assert.equal(item.notes,'Instructions');
   assert.equal(item.modelId,undefined);
   const broken=new File([file.slice(0,-1)],file.name);
   await assert.rejects(unpackStudio(broken));
 }
});
test('Studio attachments retain exact bytes and provenance, reject mismatched signatures',async()=>{
 for(const [kind,name,prefix] of [['sound','voice.ogg','OggS'],['animation','walk.mp4','0000ftyp'],['rig','sketch.webp','RIFF0000WEBP']]){
   const blob=new Blob([prefix,new Uint8Array(128)]);
   const meta=kind==='sound'?{provenance:{license:'CC0'}}:kind==='animation'?{duration:2,tracks:[]}:
    {body:'Quadruped',joints:[{name:'Root',x:0,y:0,parent:-1}]};
   const file=packStudio({kind,meta,blob,title:'Demo',notes:'Test',filename:name});
   const out=await unpackStudio(file);
   assert.deepEqual(await out.blob.arrayBuffer(),await blob.arrayBuffer());
   assert.deepEqual(out.meta.provenance,meta.provenance);
   await assert.rejects(validateFile(new File([file],'wrong.glb')));
   await assert.rejects(validateFile(new File([blob],'wrong.jpg')));
 }
});
test('accept exported plans only and reconstruct motion handles for editing',async()=>{
 const file=obj=>new File([JSON.stringify(obj)],'plan.json');
 const plan={format:'rig-plan/1',title:'Feet',notes:'foot',body:'Custom',joints:[{name:'Root',x:.5,y:0,parent:-1}]};
 assert.equal((await uploadFile(file(plan))).name,'Feet.pdrig');
 await assert.rejects(uploadFile(file({...plan,joints:[{...plan.joints[0],parent:0}]})));
 await assert.rejects(uploadFile(file({arbitrary:true})));
 const motion={format:'perform/1',duration:2,direction:[{phase:'Before',text:'Start'}],
   tracks:[{bone:'Arm',axis:'z',keys:[{time:0,degrees:0},{time:1,degrees:90}]}]};
 const item=await unpackStudio(await uploadFile(file(motion)));
 assert.equal(item.meta.tracks[0].poses.length,2);
 assert.equal(item.notes,'Start');
 assert.equal(item.kind,'animation');
});
