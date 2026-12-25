const {test} = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const {renderThumbnail,sceneTriangles} = require('../dist/api/thumbnail-image');

async function fixture(change=()=>{},format='png',side=4) {
  const data=await sharp({create:{width:side,height:side,channels:3,background:'#ed2b03'}}).toFormat(format).toBuffer();
  const positions=new Float32Array([0,0,0, 1,0,0, 0,1,0]);
  const uv=new Float32Array([0,0, 1,0, 0,1]);
  const indices=new Uint16Array([0,1,2]);
  const bin=Buffer.concat([Buffer.from(positions.buffer),Buffer.from(uv.buffer),Buffer.from(indices.buffer),Buffer.alloc(2),data]);
  const model={
    asset:{version:'2.0'},buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:24},{buffer:0,byteOffset:60,byteLength:6},
      {buffer:0,byteOffset:68,byteLength:data.length}],
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3},{bufferView:1,componentType:5126,type:'VEC2',count:3},
      {bufferView:2,componentType:5123,type:'SCALAR',count:3}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],textures:[{source:0}],images:[{bufferView:3}],
    scenes:[{nodes:[0]}],nodes:[{children:[1,2]},{mesh:0},{mesh:0,translation:[2,0,0]}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}]
  };
  change(model);
  const json=Buffer.from(JSON.stringify(model));
  function chunk(tag,data,pad){
    const header=Buffer.alloc(8),padding=Buffer.alloc((4-data.length%4)%4,pad);
    header.writeUInt32LE(data.length+padding.length);header.writeUInt32LE(tag,4);
    return Buffer.concat([header,data,padding]);
  }
  const glb=Buffer.concat([Buffer.alloc(12),chunk(0x4e4f534a,json,32),chunk(0x004e4942,bin,0)]);
  glb.writeUInt32LE(0x46546c67);glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);
  return glb;
}

for(const type of ['png','jpeg'])test('render embedded '+type+' material with two transformed nodes in a transparent square',async()=>{
  const thumb=await renderThumbnail(await fixture(undefined,type));
  const {data,info}=await sharp(thumb).raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height,info.channels],[144,144,4]);
  const red=[0,0];
  for(let i=0;i<data.length;i+=4)if(data[i+3]>200 && data[i]>data[i+1]*2)red[+(i/4%144>=72)]++;
  assert.ok(red.every(n=>n>200));
  assert.equal(data[3],0);
});
test('embedded JPEG above 4K keeps its base color',async()=>{
  const thumb=await renderThumbnail(await fixture(undefined,'jpeg',4097));
  const pixels=await sharp(thumb).raw().toBuffer();
  assert.ok(pixels.some((r,i)=>i%4===0&&pixels[i+3]>200&&r>pixels[i+1]*2));
});
test('static scene preview sends only world-space triangles with Godot winding',async()=>{
  const raw=sceneTriangles(await fixture(doc=>{doc.nodes[0].name='user secret';}));
  const points=Array.from(new Float32Array(raw.buffer,raw.byteOffset,raw.length/4));
  assert.deepEqual(points,[0,0,0, 0,1,0, 1,0,0, 2,0,0, 2,1,0, 3,0,0]);
  const external=await fixture(doc=>{doc.buffers[0].uri='external.bin';});
  assert.throws(()=>sceneTriangles(external));
});

test('several materials on one mesh share the same projection',async()=>{
  const original=await renderThumbnail(await fixture());
  const multi=await renderThumbnail(await fixture(doc=>{
    const primitives=doc.meshes[0].primitives;
    primitives.push(primitives[0],primitives[0]);
  }));
  assert.deepEqual(multi,original);
});
test('opaque GLB metadata after the BIN chunk stays intact and outside the renderable buffer',async()=>{
  const glb=await fixture();
  const extra=Buffer.from([4,0,0,0,0x43,0x32,0x50,0x41,1,2,3,4]);
  const wrap=bytes=>{
    const result=Buffer.concat([bytes,extra]);
    result.writeUInt32LE(result.length,8);
    return result;
  };
  const full=wrap(glb), before=Buffer.from(full);
  assert.deepEqual(await renderThumbnail(full),await renderThumbnail(glb));
  assert.deepEqual(full,before);
  full.writeUInt32LE(8,glb.length);
  await assert.rejects(renderThumbnail(full));
  const overlap=wrap(await fixture(doc=>{doc.buffers[0].byteLength+=8;}));
  await assert.rejects(renderThumbnail(overlap));
});
test('refuse invalid GLB data, cyclic hierarchies, oversized accessors and external geometry',async()=>{
  for(const edit of [
    doc=>doc.nodes[0].children.push(0),
    doc=>doc.accessors[0].count=Number.MAX_SAFE_INTEGER,
    doc=>doc.bufferViews[1].byteLength=12,
    doc=>doc.buffers[0].uri='other.bin',
    doc=>doc.accessors[0].sparse={}
  ])await assert.rejects(renderThumbnail(await fixture(edit)));
  await assert.rejects(renderThumbnail(Buffer.from('not a GLB')));
});
