const {test} = require('node:test');
const assert = require('node:assert/strict');
const {describeGLB, editGLB} = require('../dist/api/glb');

function fixture(change = () => {}) {
  const bin = Buffer.alloc(108);
  const floats = [0,0,0, 1,0,0, 0,1,0, 0,1,2, 0,0,0, 1,0,0, 0,0,0];
  floats.forEach((n,i) => bin.writeFloatLE(n, i * 4));
  const sampler = {input:1,output:2,interpolation:'LINEAR'};
  const clip = {
    samplers:[sampler, {...sampler, interpolation:'STEP'}],
    channels:[{sampler:0,target:{node:0,path:'translation'}},{sampler:1,target:{node:1,path:'translation'}}],
  };
  const doc = {
    asset:{version:'2.0'}, buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:12},
                 {buffer:0,byteOffset:48,byteLength:36}],
    accessors:[
      {bufferView:0,componentType:5126,count:3,type:'VEC3',max:[1,1,0],min:[0,0,0]},
      {bufferView:1,componentType:5126,count:3,type:'SCALAR',min:[0],max:[2]},
      {bufferView:2,componentType:5126,count:3,type:'VEC3'},
    ],
    images:[{uri:'data:image/png;base64,AA=='}], textures:[{source:0}],
    materials:[{name:'Paint',pbrMetallicRoughness:{baseColorFactor:[1,0,0,0.3],baseColorTexture:{index:0}}},{}],
    meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
    nodes:[{mesh:0,skin:0},{name:'wrist',children:[2]},{name:'socket'}],
    skins:[{skeleton:1,joints:[1,2]}], scene:0, scenes:[{nodes:[0,1]}],
    animations:[{name:'Move',...clip},structuredClone(clip)],
    extras:{comment:'Keep this metadata.'},
  };
  change(doc,bin);
  const json = Buffer.from(JSON.stringify(doc));
  const size = Math.ceil(json.length / 4) * 4;
  const header = Buffer.alloc(28+size,32);
  header.write('glTF');
  header.writeUInt32LE(2,4);
  header.writeUInt32LE(header.length+bin.length,8);
  header.writeUInt32LE(size,12);
  header.write('JSON',16);
  json.copy(header,20);
  header.writeUInt32LE(bin.length,20+size);
  header.write('BIN\0',24+size);
  return Buffer.concat([header,bin]);
}

function decode(bytes) {
  const n = bytes.readUInt32LE(12);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  assert.equal(bytes.readUInt32LE(n+20),bytes.length-28-n);
  assert.equal(n % 4,0);
  return {doc:JSON.parse(bytes.toString('utf8',20,20+n)),bin:bytes.subarray(28+n)};
}

const edit = (kind, options={}) =>
  ({kind,target:-1,color:'',factor:1,roughness:-1,metallic:-1,...options});

test('description provides stable indexes and material edits keep texture, alpha, extras and bytes',()=>{
  const before = fixture();
  const copy = Buffer.from(before);
  assert.deepEqual(describeGLB(before), {materials:['Paint','Material 2'], clips:['Move','Clip 2'],bones:2,meshes:1});
  const result = editGLB(before,[edit('material',{target:0,color:'#800aFF',roughness:0.6,metallic:0})]);
  const {doc,bin} = decode(result);
  const pbr = doc.materials[0].pbrMetallicRoughness;
  assert.ok(Math.abs(pbr.baseColorFactor[0]-0.2158605)<1e-7);
  assert.equal(pbr.baseColorFactor[1],(10/255)/12.92);
  assert.deepEqual(pbr.baseColorFactor.slice(2),[1,0.3]);
  assert.deepEqual(pbr.baseColorTexture,{index:0});
  assert.equal(pbr.roughnessFactor,0.6);
  assert.equal(pbr.metallicFactor,0);
  assert.deepEqual(doc.materials[1],{});
  assert.deepEqual(doc.extras,decode(before).doc.extras);
  assert.deepEqual(bin,decode(before).bin);
  assert.deepEqual(before,copy);
});

test('all-material edits merge with targeted overrides and preserve untargeted factors',()=>{
  const {doc} = decode(editGLB(fixture(),[
    edit('material',{roughness:0.5}), edit('material',{target:1,metallic:0.25}),
  ]));
  assert.equal(doc.materials[0].pbrMetallicRoughness.roughnessFactor,0.5);
  assert.deepEqual(doc.materials[1].pbrMetallicRoughness,{roughnessFactor:0.5,metallicFactor:0.25});
});

test('scale wraps skinned mesh and skeleton together, retaining roots, clips and skin references',()=>{
  const input = fixture(d=>d.scenes.push({nodes:[0,1]}));
  const before = decode(input);
  const result = editGLB(input,[edit('scale',{factor:1.25})]);
  const {doc,bin} = decode(result);
  assert.deepEqual(doc.scenes,[{nodes:[3]},{nodes:[3]}]);
  assert.deepEqual(doc.nodes[3],{name:'Model scale',scale:[1.25,1.25,1.25],children:[0,1]});
  assert.deepEqual(doc.nodes.slice(0,3),before.doc.nodes);
  assert.deepEqual(doc.skins,before.doc.skins);
  assert.deepEqual(doc.animations,before.doc.animations);
  assert.deepEqual(bin,before.bin);
  assert.deepEqual(describeGLB(result),describeGLB(input));
  assert.throws(()=>editGLB(fixture(d=>d.scenes.push({nodes:[0]})),[edit('scale',{factor:1.2})]));
});

test('tempo reuses one copied clock across STEP and LINEAR without mutating a shared clip',()=>{
  const input = fixture();
  const before = decode(input);
  const result = editGLB(input,[edit('tempo',{target:0,factor:2})]);
  const {doc,bin} = decode(result);
  assert.deepEqual(doc.animations[1],before.doc.animations[1]);
  assert.deepEqual(doc.animations[0].samplers.map(s=>[s.input,s.output]),[[3,2],[3,2]]);
  assert.deepEqual(doc.accessors.slice(0,3),before.doc.accessors);
  assert.equal(doc.accessors.length,4);
  assert.deepEqual(doc.accessors[3].min,[0]);
  assert.deepEqual(doc.accessors[3].max,[1]);
  assert.deepEqual(doc.bufferViews[3],{buffer:0,byteOffset:108,byteLength:12});
  assert.deepEqual([108,112,116].map(i=>bin.readFloatLE(i)),[0,0.5,1]);
  assert.deepEqual(bin.subarray(0,108),before.bin);
  assert.equal(doc.buffers[0].byteLength,120);
  assert.deepEqual(describeGLB(result),describeGLB(input));
});

test('strided clocks with offsets produce dense times and preserve all previous binary bytes',()=>{
  const src = fixture((d,b)=>{
    d.bufferViews[1]={buffer:0,byteOffset:84,byteLength:24,byteStride:8};
    d.accessors[1].byteOffset=4;
    [88,96,104].forEach((offset,i)=>b.writeFloatLE(i+1,offset));
  });
  const {doc,bin}=decode(editGLB(src,[edit('tempo',{factor:0.5})]));
  assert.deepEqual([108,112,116].map(i=>bin.readFloatLE(i)),[2,4,6]);
  assert.deepEqual(doc.accessors[3].min,[2]);
  assert.equal(doc.animations[1].samplers[0].input,3);
  assert.deepEqual(bin.subarray(0,108),decode(src).bin);
});

test('invalid targets, types, factors and ineffective edits fail without mutating input',()=>{
  const model=fixture(), original=Buffer.from(model);
  for (const action of [
    edit('other'), edit('material',{color:'green'}), edit('material',{target:2,color:'#123456'}),
    edit('material',{factor:NaN,color:'#123456'}), edit('material',{metallic:Infinity}),
    edit('material',{roughness:-0.5}), edit('material',{roughness:1.1}),
    edit('material',{roughness:1,metallic:1}), edit('material',{target:0,color:'#ff0000'}),
    edit('scale',{target:0,factor:1.2}), edit('scale',{factor:0.64}), edit('scale',{factor:1.51}),
    edit('tempo',{target:-2,factor:2}), edit('tempo',{target:0.5,factor:2}), edit('tempo',{target:2,factor:2}),
    edit('tempo',{factor:0.49}), edit('tempo',{factor:2.01}), edit('tempo',{factor:'2'}),
    edit('scale'),edit('tempo'),edit('material'),null,
  ]) assert.throws(()=>editGLB(model,[action]));
  assert.throws(()=>editGLB(model,[]));
  assert.throws(()=>editGLB(model,[edit('tempo',{factor:2}),edit('tempo',{factor:0.5})]));
  assert.throws(()=>editGLB(model,[edit('tempo',{factor:1+Number.EPSILON})]));
  assert.throws(()=>editGLB(model,[edit('scale',{factor:1.5}),edit('scale',{factor:1.5})]));
  assert.deepEqual(model,original);
});

test('reject truncated chunks, bad references, external files, unknown extensions and cycles',()=>{
  assert.throws(()=>describeGLB(fixture().subarray(0,-1)));
  for(const corrupt of [
    d=>d.images[0].uri='https://example.invalid/file.png', d=>d.buffers[0].uri='../buffer.bin',
    d=>d.extensionsUsed=['VENDOR_loader'], d=>d.nodes[0].extensions={VENDOR_loader:{}},
    d=>d.scenes[0].nodes=[4],d=>d.skins[0].joints=[3], d=>d.nodes[1].children=[1],
    d=>d.meshes[0].primitives[0].material=-1, d=>d.animations[0].samplers[0].input=3,
    d=>d.animations[0].channels[0].sampler=30,d=>d.textures[0].source=9,
    d=>d.bufferViews[0].byteLength=200,d=>d.accessors[0].count=4,d=>d.accessors[0].type='VEC5',
    d=>{d.accessors[0].byteOffset=2;d.accessors[0].count=2;},
  ]) assert.throws(()=>describeGLB(fixture(corrupt)));
});

test('reject invalid, sparse or cubic timing edits; untouched cubic clips retain original data',()=>{
  const speed=edit('tempo',{factor:1.8});
  for (const corrupt of [
    d=>d.accessors[1].componentType=5123, d=>d.accessors[1].sparse={},
    d=>d.accessors[1].count=4, d=>d.animations[0].samplers[0].interpolation='CUBICSPLINE',
    d=>d.animations[0].samplers[0].interpolation=['LINEAR'],
    (_,b)=>b.writeFloatLE(NaN,40),(_,b)=>b.writeFloatLE(0,40),(_,b)=>b.writeFloatLE(-1,36),
  ]) assert.throws(()=>editGLB(fixture(corrupt),[speed]));
  const model=fixture(d=>d.animations[0].samplers[0].interpolation='CUBICSPLINE');
  const {doc}=decode(editGLB(model,[{...speed,target:1}]));
  assert.deepEqual(doc.animations[0],decode(model).doc.animations[0]);
});
