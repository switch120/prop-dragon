const {test}=require('node:test');
const assert=require('node:assert/strict');
const {render,operation,flight}=require('../dist/api/feedback-render');
const {serialize,parse}=require('../dist/api/glb');

function cue(){
  const b=Buffer.alloc(44+2*700);
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(1000,24);b.writeUInt32LE(2000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
  b.write('data',36);b.writeUInt32LE(b.length-44,40);
  for(let i=0;i<700;i++)b.writeInt16LE(i===110?20000:1000,44+2*i);
  return b;
}
test('cue copies protect source ranges, preserve format and do not mutate PCM',()=>{
  const source=cue(),sample=(b,i)=>b.readInt16LE(44+2*i);
  const copy=op=>{
    const b=render(source,op).candidate;
    assert.deepEqual(b.subarray(0,44),source.subarray(0,44));assert.equal(b.length,source.length);
    return b;
  };
  const fade=copy(['fade',430,610]);
  assert.deepEqual(fade.subarray(0,44+2*430),source.subarray(0,44+2*430));
  assert.ok(fade.subarray(44+2*610).every(n=>!n));
  const rush=copy(['advance',80]);
  assert.equal(sample(rush,30),20000);assert.equal(sample(rush,0),0);assert.equal(sample(rush,620),0);
  const tail=copy(['tail',5,55,150]);
  assert.equal(sample(tail,55),1000);assert.equal(sample(tail,150),562);
  const step=copy(['attack',3,5,18]);
  assert.equal(sample(step,5),708);assert.equal(sample(step,18),1122);assert.equal(sample(step,50),1000);
  assert.deepEqual(source,cue());
});

test('AI can only request bounded operations, never decisions, writes or clipped samples',()=>{
  for(const op of [['approve'],['run','x'],['advance',-22],['release',3],['tail',55,1,2],['attack',2,5,15,'write']])
    assert.equal(operation.safeParse(op).success,false);
  assert.throws(()=>flight.parse({held:1,air:-1,y:0}));
  for(const op of [['release',90],['advance',705],['fade',430,390]])assert.throws(()=>render(cue(),op));
  const loud=cue();loud.writeInt16LE(32767,44+36);
  assert.throws(()=>render(loud,['attack',3,5,18]));
});

test('release GLB preserves original bytes, centers spin through the blend and keeps the bind pose',()=>{
  const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.write('JSON',16);
  const doc={asset:{version:'2.0'},buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',max:[1,1,0],min:[0,0,0]}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}]};
  const bin=Buffer.alloc(36);bin.writeFloatLE(1,12);bin.writeFloatLE(1,28);
  const source=serialize(header,doc,[bin]),setup={held:.42,air:.85,y:-.073};
  for(const time of [90,110,120]){
    const b=render(source,['release',time],setup).candidate,m=parse(b);
    assert.deepEqual(m.bin.subarray(0,36),bin);
    assert.deepEqual(m.nodes,doc.nodes);
    assert.equal(m.clips.length,1);
    const read=(field,i)=>m.bin.readFloatLE(m.views[field].byteOffset+i*4);
    const last=m.accessors[1].count-1;
    assert.equal(read(1,last),Math.fround(time/1000));
    assert.equal(read(2,0),Math.fround(setup.held));assert.equal(read(2,3*last),Math.fround(setup.air));
    for(let i=0;i<=last;i++)assert.equal(read(2,i*3)*.5+read(3,i*3),0);
    assert.throws(()=>render(b,['release',time],setup));
  }
  assert.deepEqual(parse(source).clips,[]);
})

test('verified throw settings distinguish airborne profiles from ordinary model previews',()=>{
  const {throwProfile,matchesThrow}=require('../dist/api/feedback-profiles');
  for(const [name,air] of [['snare',.85],['vortex',.57],['shockwave',.57]]){
    const path='assets/supplies/'+name+'.glb',profile={held:.42,air,y:-.073};
    assert.deepEqual(throwProfile(path),profile);
    assert.equal(matchesThrow(path,profile),true);
    for(const change of [{air:1},{held:1},{y:0}])assert.equal(matchesThrow(path,{...profile,...change}),false);
    assert.equal(matchesThrow('folder/'+path,profile),false);
  }
  assert.equal(throwProfile('assets/supplies/unknown.glb'),undefined);
});
