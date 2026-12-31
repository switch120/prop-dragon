const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtemp,mkdir,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const sharp=require('sharp');
const {parse,serialize}=require('../dist/api/glb');
const {profileMesh,reduce,uniqueFaces,levels}=require('../dist/api/reduction');
const {difference}=require('../dist/api/render-diff');
const {combineChecks,optimizationDecision}=require('../dist/api/optimization-check');

function fixture(change=()=>{}){
  const points=[],uv=[],indices=[];
  for(let y=0;y<17;y++)for(let x=0;x<17;x++){
    points.push(x,y,0);uv.push(x/16,y/16);
    const i=x+y*17;
    if(x&&y)indices.push(i-18,i-17,i,i-18,i,i-1);
  }
  const image=Buffer.from([1,2,3,4,5,6,7,8]);
  const parts=[Buffer.from(Float32Array.from(points).buffer),Buffer.from(Float32Array.from(uv).buffer),
    Buffer.from(Uint32Array.from(indices).buffer),image];
  let offset=0;
  const bufferViews=parts.map(part=>{
    const view={byteOffset:offset,buffer:0,byteLength:part.length};offset+=part.length;return view;
  });
  const doc={asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0,translation:[4,0,0]}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],textures:[{source:0}],
    images:[{bufferView:3,mimeType:'image/png'}],buffers:[{byteLength:offset}],bufferViews,
    accessors:[{bufferView:0,count:289,type:'VEC3',componentType:5126,min:[0,0,0],max:[16,16,0]},
      {bufferView:1,count:289,type:'VEC2',componentType:5126},
      {bufferView:2,count:indices.length,type:'SCALAR',componentType:5125}]};
  change(doc,parts);
  const header=Buffer.alloc(20);
  header.write('glTF');header.writeUInt32LE(2,4);header.write('JSON',16);
  return serialize(header,doc,parts);
}

test('independent reduction targets repack indices and preserve transforms, material, texture bytes and UV pairs',async()=>{
  const source=fixture(),before=Buffer.from(source),original=parse(source);
  const control=new AbortController();
  const base=await reduce(source);
  assert.equal(base.profile.triangles,512);
  let previous=512;
  for(const {ratio} of levels){
    const {profile,bytes,regression}=await profileMesh(source,ratio,control.signal);
    // This fixture contains a deliberately undecodable image. Never approve
    // the neutral thumbnail fallback or omit the check from the worker result.
    assert.equal(regression.status,'unavailable');
    assert.equal(optimizationDecision(0,regression).safe,false);
    const output=parse(Buffer.from(bytes));
    assert.ok(profile.triangles<previous&&profile.geometry<base.profile.geometry);
    assert.ok(profile.rasterMs>=0&&profile.previewMs>0);
    previous=profile.triangles;
    assert.deepEqual(output.materials,original.materials);
    assert.deepEqual(output.nodes,original.nodes);
    assert.equal(output.accessors[2].componentType,5123);
    assert.equal(output.accessors[2].count,profile.triangles*3);
    const [pos,uv,idx,img]=output.views.map(v=>v.byteOffset);
    for(let i=0;i<profile.vertices;i++)for(let j=0;j<2;j++)
      assert.equal(output.bin.readFloatLE(pos+i*12+j*4)/16,output.bin.readFloatLE(uv+i*8+j*4));
    for(let i=0;i<profile.triangles*3;i++)assert.ok(output.bin.readUInt16LE(idx+i*2)<profile.vertices);
    assert.deepEqual(output.bin.subarray(img,img+8),original.bin.subarray(-8));
  }
  assert.deepEqual(source,before);
});

test('neither a good silhouette nor a UV pass overrides a failed or missing visual check',()=>{
  const result=(status,applicable=true)=>({status,reason:status,views:[{},{}],applicable});
  const gate=(visual,uv,outline=0)=>optimizationDecision(outline,combineChecks(visual,uv)).safe;
  const pass=result('pass'),hold=result('hold'),missing=result('unavailable');
  assert.equal(gate(hold,pass),false);
  assert.equal(gate(pass,hold),false);
  assert.equal(gate(missing,hold),false);
  assert.equal(gate(pass,missing),false);
  assert.equal(gate(pass,result('unavailable',false)),true);
  assert.equal(gate(pass,pass,4.99),true);
  assert.equal(gate(pass,pass,5),false);
  assert.equal(gate(pass,pass,NaN),false);
  assert.equal(optimizationDecision(0,undefined).safe,false);
});

test('import comparison counts duplicate faces independently of winding and rejects repeated indices',()=>{
  assert.equal(uniqueFaces(Uint32Array.from([899999,1,2,1,2,899999,899999,2,1,1,2,899998])),2);
  assert.throws(()=>uniqueFaces(Uint32Array.from([1,1,2])));
});

test('rejects animation, rigging, morphs, multi-primitive assets and out of range indices before simplifying',async()=>{
  for(const change of [d=>d.animations=[{}],d=>d.skins=[{joints:[0]}],
    d=>d.meshes[0].primitives[0].targets=[{POSITION:0}],
    d=>d.meshes[0].primitives.push(d.meshes[0].primitives[0]),
    (d,p)=>p[2].writeUInt32LE(289,0),d=>d.images[0].bufferView=0])
    await assert.rejects(reduce(fixture(change),.4));
  const controller=new AbortController();controller.abort();
  assert.throws(()=>profileMesh(fixture(),.4,controller.signal),{name:'AbortError'});
});

test('difference uses the foreground union and separates outline from shading',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'renders-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const take=join(dir,'take');await mkdir(take);
  const save=(root,alpha,color)=>sharp(Buffer.from([color,color,color,255,255,255,255,alpha,0,0,0,0]),
    {raw:{width:3,height:1,channels:4}}).png().toFile(join(root,'front.png'));
  await save(dir,255,80);await save(take,255,80);
  assert.deepEqual(await difference(dir,take,'front'),{outline:0,mae:0});
  await save(take,255,90);
  assert.deepEqual(await difference(dir,take,'front'),{outline:0,mae:5});
  await save(take,0,80);
  assert.equal((await difference(dir,take,'front')).outline,50);
});

test('local comparison requires a matching source, releases its slot and returns a smaller copy without a provider',async()=>{
  const {EventEmitter}=require('node:events');
  const {createHash}=require('node:crypto');
  const {Copper}=require('../dist/api/copper');
  const original=fixture(),before=Buffer.from(original);
  const digest=createHash('sha256').update(original).digest('hex');
  const res=new EventEmitter();
  let copy;
  res.type=mime=>{assert.equal(mime,'model/gltf-binary');return res};
  res.send=b=>{copy=b};
  const trial=Object.create(Copper.prototype);
  trial.source=async()=>original;
  const request={version:'1',digest};
  await assert.rejects(trial.localCopy({},{...request,digest:'0'.repeat(64)},res),/source changed/);
  const pending=trial.localCopy({},request,res);
  await assert.rejects(trial.localCopy({},request,res),/other local comparison/);
  await pending;
  assert(copy.length<original.length);
  assert.deepEqual(parse(copy).materials,parse(original).materials);
  assert.deepEqual(original,before);
  assert.equal(res.listenerCount('close'),0);
});
