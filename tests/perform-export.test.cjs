const {before,test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const source=readFileSync(join(__dirname,'../ui/perform-export.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
const writer={};
let THREE,Loader;
before(async()=>{
  THREE=await import('three');
  ({GLTFLoader:Loader}=await import('three/addons/loaders/GLTFLoader.js'));
  new Function('exports','require',js.outputText)(writer,name=>{
    if(name==='../api/motion-data')return require('../dist/api/motion-data');
    assert.equal(name,'three');return THREE;
  });
});
test('marker reader accepts the inspection size limit and rejects larger models',()=>{
  const {maxPacket}=require('../dist/api/motion-data');
  const {readEmbedded}=writer;
  function model(size){
    const data=new ArrayBuffer(size),header=new DataView(data);
    const length=size-28-256;
    const json=JSON.stringify({asset:{version:'2.0'},nodes:[],accessors:[],bufferViews:[],buffers:[{byteLength:length}]});
    new Uint8Array(data,20,256).set(Buffer.from(json.padEnd(256)));
    [0x46546c67,2,size,256,0x4e4f534a].forEach((v,i)=>header.setUint32(4*i,v,true));
    header.setUint32(276,length,true);header.setUint32(280,0x004e4942,true);
    return data;
  }
  assert.equal(readEmbedded(model(maxPacket)).binaryLength,maxPacket-284);
  assert.throws(()=>readEmbedded(model(maxPacket+4)));
});

function fixture(edit=()=>{}) {
  const doc={
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Shoulder',children:[1]},{name:'Elbow'}],
    skins:[{joints:[0,1]}],buffers:[{byteLength:20}],
    bufferViews:[{buffer:0,byteLength:4},{buffer:0,byteOffset:4,byteLength:16}],
    accessors:[{bufferView:0,type:'SCALAR',componentType:5126,count:1,min:[0],max:[0]},
      {bufferView:1,type:'VEC4',componentType:5126,count:1}],
    animations:[{name:'Idle',channels:[{sampler:0,target:{node:0,path:'rotation'}}],
      samplers:[{input:0,output:1,interpolation:'LINEAR'}]}],
  };
  edit(doc);
  const json=Buffer.from(JSON.stringify(doc));
  const size=Math.ceil(json.length/4)*4;
  const bin=Buffer.alloc(28+size+20);
  [0x46546c67,2,bin.length,size,0x4e4f534a].forEach((v,i)=>bin.writeUInt32LE(v,4*i));
  bin.fill(32,20,20+size);
  json.copy(bin,20);
  bin.writeUInt32LE(20,20+size);
  bin.writeUInt32LE(0x004e4942,24+size);
  bin.writeFloatLE(1,bin.length-4);
  return bin.buffer;
}
function unpack(data){
  const bytes=Buffer.from(data);
  const end=20+bytes.readUInt32LE(12);
  const doc=JSON.parse(bytes.subarray(20,end));
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  assert.equal(bytes.readUInt32LE(end),bytes.length-end-8);
  assert.equal(doc.buffers[0].byteLength,bytes.length-end-8);
  return {doc,binary:bytes.subarray(end+8)};
}
const arm={index:0,node:1,name:'Elbow',base:[Math.SQRT1_2,0,0,Math.SQRT1_2],axis:'z',
  keys:[{time:0.5,degrees:0},{time:1.5,degrees:270}]};

test('new GLB keeps original payload, appends a local-space action and loads in Three.js',async()=>{
  const original=fixture(), before=original.slice(0);
  const track={...arm,notes:'PRIVATE_NOTE',video:'PRIVATE_TAKE'};
  const out=writer.animatedGlb(original,[track],2);
  assert.deepEqual(original,before);
  const {doc,binary}=unpack(out);
  assert.deepEqual(binary.subarray(0,20),unpack(before).binary);
  assert.deepEqual(doc.animations[0],unpack(before).doc.animations[0]);
  assert.equal(Buffer.from(out).includes('PRIVATE'),false);
  assert.deepEqual(doc.animations[1].channels,[{sampler:0,target:{node:1,path:'rotation'}}]);
  const model=await new Loader().parseAsync(out,'');
  assert.deepEqual(model.animations.map(a=>a.name),['Idle','Perform']);
  const elbow=model.scene.getObjectByName('Elbow');
  assert.equal(model.parser.associations.get(elbow).nodes,1);
  const clip=model.animations[1];
  assert.equal(clip.duration,2);
  const mixer=new THREE.AnimationMixer(model.scene);
  mixer.clipAction(clip).play();
  for(const [t,angle] of [[0,0],[0.2,0],[1,135],[1.9,270]]){
    mixer.setTime(t);
    const expected=new THREE.Quaternion().fromArray(arm.base)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),angle*Math.PI/180));
    assert.ok(elbow.quaternion.clone().normalize().angleTo(expected)<1e-5);
  }
});
test('unique-name fallback, multiple targets, one-pose omission and action names',()=>{
  const shoulder={...arm,index:1,node:undefined,name:'Shoulder',axis:'y'};
  const one={...arm,keys:arm.keys.slice(0,1)};
  const first=writer.animatedGlb(fixture(),[shoulder,arm,one],2);
  const second=writer.animatedGlb(first,[arm],2);
  const {doc}=unpack(second);
  assert.deepEqual(doc.animations.map(a=>a.name),['Idle','Perform','Perform 2']);
  assert.deepEqual(doc.animations[1].channels.map(c=>c.target.node),[0,1]);
});
test('duplicate names require authoritative indices, unsupported bindings fail closed',()=>{
  const dup=fixture(d=>d.nodes[0].name='Elbow');
  assert.equal(unpack(writer.animatedGlb(dup,[arm],2)).doc.animations[1].channels[0].target.node,1);
  assert.throws(()=>writer.animatedGlb(dup,[{...arm,node:undefined}],2));
  for(const model of [fixture(d=>d.nodes[1].matrix=[]),fixture(d=>d.skins=[]),
    fixture(d=>d.buffers[0].uri='external.bin'),fixture(d=>d.images=[{uri:'photo.png'}]),fixture().slice(0,-1)]){
    assert.throws(()=>writer.animatedGlb(model,[arm],2));
  }
});
test('no duplicate targets, invalid time, empty motion, or nonfinite keys',()=>{
  const model=fixture();
  for(const tracks of [[],[arm,arm],[{...arm,node:99}],[{...arm,base:[0,0,0,0]}],[{...arm,keys:arm.keys.slice(1)}],
    [{...arm,keys:[...arm.keys].reverse()}],[{...arm,keys:[arm.keys[0],{time:1,degrees:NaN}]}]]){
    assert.throws(()=>writer.animatedGlb(model,tracks,2));
  }
  assert.throws(()=>writer.animatedGlb(model,[arm],1));
});
