const {test}=require('node:test');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const {serialize}=require('../dist/api/glb');
const {visualRegression,visualProof}=require('../dist/api/visual-regression');

// A textured card split into two triangles. Mirroring the UVs changes only
// the rendered material, without moving a vertex or changing texture bytes.
async function card({shift=0,resize=1,flip=false,jpeg=false,edit=()=>{}}={}){
  const pixels=Buffer.alloc(64*64*3);
  for(let p=0;p<64*64;p++){
    const left=(p%64)<32;
    pixels[p*3]=left?218:30;
    pixels[p*3+1]=left?200:50;
    pixels[p*3+2]=left?130:55;
  }
  const texture=sharp(pixels,{raw:{width:64,height:64,channels:3}});
  const image=await (jpeg?texture.jpeg({quality:88}):texture.png()).toBuffer();
  const u=flip?1:0,v=1-u;
  const chunks=[
    Buffer.from(Float32Array.of(-1,-1,0,1,-1,0,1,1,0,-1,1,0).buffer),
    Buffer.from(Float32Array.of(u,0,v,0,v,1,u,1).buffer),
    Buffer.from(Uint16Array.of(0,1,2,0,2,3).buffer),
    image,Buffer.alloc((4-image.length%4)%4)
  ];
  let cursor=0;
  const views=chunks.slice(0,4).map(chunk=>{
    const view={buffer:0,byteLength:chunk.length,byteOffset:cursor};
    cursor+=chunk.length;
    return view;
  });
  const doc={asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0,scale:[resize,resize,resize],translation:[shift,0,0]}],
    buffers:[{byteLength:cursor}],bufferViews:views,
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:4},
      {bufferView:1,type:'VEC2',componentType:5126,count:4},
      {bufferView:2,type:'SCALAR',componentType:5123,count:6}],
    meshes:[{primitives:[{indices:2,attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],
    textures:[{source:0}],images:[{bufferView:3,mimeType:jpeg?'image/jpeg':'image/png'}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}]};
  edit(doc,chunks);
  const header=Buffer.alloc(20);
  header.write('glTF');header.writeUInt32LE(2,4);header.write('JSON',16);
  return serialize(header,doc,chunks);
}

test('the unlit control tolerates JPEG, uses four matched views and emits only scalar measurements',async()=>{
  const source=await card(),copy=Buffer.from(source);
  const same=await visualRegression(source,source);
  assert.equal(same.status,'pass');
  assert.deepEqual(same.views.map(v=>v.name),['Front','Back','Right','Left']);
  assert.ok(same.views.every(v=>v.outline===0&&v.changed===0&&v.mae===0&&v.pixels>256));
  const compressed=await card({jpeg:true});
  const control=await visualRegression(source,compressed);
  assert.equal(control.status,'pass');
  assert.ok(control.views.every(v=>v.outline===0&&v.mae<5&&v.changed<1));
  assert.deepEqual(Object.keys(control).sort(),['reason','status','views']);
  assert.ok(JSON.stringify(control).length<800);
  assert.deepEqual(source,copy);
});

test('UV reversal with identical geometry and texture triggers a color hold and optional proof',async()=>{
  const source=await card(),reversed=await card({flip:true});
  const result=await visualRegression(source,reversed);
  assert.equal(result.status,'hold');
  assert.match(result.reason,/color/);
  assert.ok(result.views.every(v=>v.outline===0&&v.changed>90&&v.mae>100));
  const {report,png}=await visualProof(source,reversed);
  assert.deepEqual(report,result);
  assert.equal((await sharp(png).metadata()).format,'png');
});

test('a shared projection preserves translation and scale regressions',async()=>{
  const source=await card();
  for(const change of [{shift:.3},{resize:.75}]){
    const report=await visualRegression(source,await card(change));
    assert.equal(report.status,'hold');
    assert.ok(report.views[0].outline>20);
    assert.match(report.reason,/Silhouette/);
  }
});

test('failed decoding, unhandled features and invalid inputs never silently pass',async()=>{
  const source=await card();
  for(const edit of [
    doc=>{doc.images[0]={uri:'external.png'};},
    doc=>{doc.materials[0].pbrMetallicRoughness.baseColorTexture.extensions={KHR_texture_transform:{offset:[.5,0]}};},
    doc=>{delete doc.meshes[0].primitives[0].attributes.TEXCOORD_0;},
    (doc,chunks)=>{chunks[3].fill(0);},
    (doc,chunks)=>{chunks[1].writeFloatLE(NaN,0);},
    doc=>{doc.accessors[0].count=5;},
    doc=>{doc.accessors[1].normalized=true;},
    doc=>{doc.materials[0].alphaMode='UNKNOWN';},
    doc=>{doc.meshes[0].primitives[0].attributes.COLOR_0=0;},
    doc=>{doc.bufferViews[1].byteLength=2;},
    doc=>{doc.nodes[0].children=[0];}
  ]){
    const candidate=await card({edit});
    const result=await visualRegression(source,candidate);
    assert.equal(result.status,'unavailable');
    assert.deepEqual(result.views,[]);
  }
  const invalid=await visualProof(Buffer.alloc(1),source);
  assert.equal(invalid.report.status,'unavailable');
  assert.equal(invalid.png,undefined);
});

test('alpha loss remains visible even with zero overlapping pixels',async()=>{
  const source=await card();
  const invisible=await card({edit:doc=>{
    doc.materials[0].alphaMode='MASK';
    doc.materials[0].pbrMetallicRoughness.baseColorFactor=[1,1,1,0];
  }});
  const gone=await visualRegression(source,invisible);
  assert.equal(gone.status,'hold');
  assert.ok(gone.views.every(v=>v.outline===100&&Number.isFinite(v.mae)));
  assert.equal((await visualRegression(invisible,invisible)).status,'unavailable');
});
