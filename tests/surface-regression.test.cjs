const {test}=require('node:test');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const {serialize}=require('../dist/api/glb');
const {checkOptimization,optimizationDecision}=require('../dist/api/optimization-check');
const {compareMaterials}=require('../dist/api/material-regression');

async function card({mark=false,flip=false,flat=false,jpeg=false,amplitude=30,edit=()=>{}}={}){
  const width=128,base=Buffer.alloc(width*width*3,190),normal=Buffer.alloc(base.length);
  for(let i=0;i<width*width;i++){
    const x=i%width,y=Math.floor(i/width);
    if(mark&&x>=50&&x<54&&y>=61&&y<65)base.fill(12,3*i,3*i+3);
    normal[3*i]=128;
    normal[3*i+1]=flat?128:128+(flip?-1:1)*(y<64?amplitude:-amplitude);
    normal[3*i+2]=252;
  }
  const encode=async bytes=>{
    const img=sharp(bytes,{raw:{width,height:width,channels:3}});
    return (jpeg?img.jpeg({quality:95,chromaSubsampling:'4:4:4'}):img.png()).toBuffer();
  };
  const chunks=[],views=[];
  let cursor=0;
  for(const bytes of [Buffer.from(Float32Array.of(-1,-1,0,1,-1,0,1,1,0,-1,1,0).buffer),
    Buffer.from(Float32Array.of(0,0,1,0,1,1,0,1).buffer),Buffer.from(Uint16Array.of(0,1,2,0,2,3).buffer),
    await encode(base),await encode(normal)]){
    views.push({buffer:0,byteOffset:cursor,byteLength:bytes.length});
    const pad=Buffer.alloc((4-bytes.length%4)%4);
    chunks.push(bytes,pad);cursor+=bytes.length+pad.length;
  }
  const doc={asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0}],buffers:[{byteLength:cursor}],bufferViews:views,
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:4},{bufferView:1,type:'VEC2',componentType:5126,count:4},
      {bufferView:2,type:'SCALAR',componentType:5123,count:6}],
    meshes:[{primitives:[{indices:2,attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],
    textures:[{source:0},{source:1}],images:[3,4].map(bufferView=>({bufferView,mimeType:jpeg?'image/jpeg':'image/png'})),
    materials:[{name:'Leaf',normalTexture:{index:1},pbrMetallicRoughness:{baseColorTexture:{index:0}}}]};
  edit(doc,chunks);
  const header=Buffer.alloc(20);
  header.write('glTF');header.writeUInt32LE(2,4);header.write('JSON',16);
  return serialize(header,doc,chunks);
}

test('a small painted mark can independently block a copy and supply a separate local crop',async()=>{
  let proof;
  const result=await checkOptimization(await card({mark:true}),await card(),(a,b,size)=>{proof=[a,b,size];});
  assert.equal(result.visual.status,'pass');
  assert.equal(result.materials.status,'pass');
  assert.equal(result.detail.status,'hold');
  assert.ok(result.detail.changed>4);
  assert.equal(proof[0].length,proof[2]**2*4);
  assert.notDeepEqual(proof[0],proof[1]);
  assert.equal(optimizationDecision(0,result).safe,false);
  assert.doesNotMatch(JSON.stringify(result),/Buffer|base64/);
});

test('raking light catches damaged pixels even with identical bindings and base color',async()=>{
  const src=await card();
  for(const options of [{flip:true},{flat:true}]){
    const check=await checkOptimization(src,await card(options));
    assert.deepEqual(check.materials.changes,[]);
    assert.equal(check.visual.status,'pass');
    assert.equal(check.lighting.status,'hold');
    assert.equal(check.status,'hold');
  }
});

test('conversion and positive strength edits give bounded factual evidence without a blanket hold',async()=>{
  const src=await card();
  const expected=await card({jpeg:true,edit:d=>{d.materials[0].normalTexture.scale=.5;}});
  const result=await checkOptimization(src,expected);
  assert.equal(result.status,'pass');
  assert.equal(result.lighting.maps,1);
  assert.deepEqual(result.materials.changes,[{material:'Leaf',field:'normalScale',from:1,to:.5}]);
  assert.equal((await checkOptimization(src,await card({flip:true,edit:d=>{d.materials[0].normalTexture.scale=.5;}}))).status,'hold');
});

test('suppressed alpha and disabled, swapped or removed normal bindings trigger holds',async()=>{
  const src=await card();
  for(const edit of [
    m=>m.normalTexture.scale=0,m=>m.normalTexture.index=0,m=>delete m.normalTexture,
    m=>m.normalTexture.scale=-1,m=>m.alphaMode='MASK'
  ]){
    const result=await checkOptimization(src,await card({edit:d=>edit(d.materials[0])}));
    assert.equal(result.materials.status,'hold');
    assert.equal(result.status,'hold');
  }
  const mask=a=>card({edit:({materials:[m]})=>{m.alphaMode='MASK';m.pbrMetallicRoughness.baseColorFactor=[1,1,1,a];}});
  const hidden=await compareMaterials(await mask(1),await mask(0));
  assert.equal(hidden.materials.status,'hold');
  assert.match(hidden.materials.reason,/invisible/);
});

test('compare used materials by binding, tolerate reindexing and reject ambiguous correspondence',async()=>{
  const pair=(reverse,remap,duplicate=false)=>card({edit:d=>{
    d.materials.push({name:duplicate?'Leaf':'Stem'});
    const prim=d.meshes[0].primitives;
    prim.push({...prim[0],material:1});
    if(reverse)d.materials.reverse();
    if(remap)prim.forEach(p=>p.material=1-p.material);
  }});
  const src=await pair(false,false);
  assert.equal((await compareMaterials(src,await pair(true,true))).materials.status,'pass');
  for(const copy of [await pair(true,false),await pair(false,false,true)]){
    const result=await checkOptimization(src,copy);
    assert.equal(result.materials.status,'unavailable');
    assert.equal(result.status,result.visual.status==='hold'?'hold':'unavailable');
    assert.equal(optimizationDecision(0,result).safe,false);
  }
});

test('malformed or unsupported normal textures cannot pass, even with clean unlit pixels',async()=>{
  const src=await card();
  for(const edit of [
    (d,chunks)=>chunks[8].fill(0),d=>{d.images[1]={uri:'external.png'};},
    d=>d.materials[0].normalTexture.scale='0',d=>d.materials[0].normalTexture.texCoord=1,
    d=>d.materials[0].normalTexture.extensions={KHR_texture_transform:{offset:[0,0]}}
  ]){
    const result=await checkOptimization(src,await card({edit}));
    assert.equal(result.status,'unavailable');
    assert.equal(optimizationDecision(0,result).safe,false);
  }
});

test('signed response detects a low-contrast Y inversion, without flagging a solid map or a repack',async()=>{
  const src=await card({amplitude:2});
  const result=await checkOptimization(src,await card({amplitude:2,flip:true}));
  assert.equal(result.lighting.worst.changed,0);
  assert.ok(result.lighting.worst.meanError<12);
  assert.deepEqual(result.lighting.worst.reversedAxes,['Y']);
  assert.equal(result.status,'hold');
  for(const amplitude of [0,2]){
    const same=await checkOptimization(await card({amplitude}),await card({amplitude,jpeg:true}));
    assert.equal(same.status,'pass');
    assert.deepEqual(same.lighting.worst.reversedAxes,[]);
  }
});
