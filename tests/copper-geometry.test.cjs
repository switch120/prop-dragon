'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {geometryEvidence}=require('../dist/api/copper-geometry');

function fixture(){
  // Two end caps and a stray unreferenced vertex in an interleaved stream.
  const points=[[-3,1,-1],[-2,1,1],[-1,1,-1],[1,1,-1],[2,1,1],[3,1,-1],[99,99,99]];
  const bin=Buffer.alloc(128);
  points.forEach((p,i)=>p.forEach((n,j)=>bin.writeFloatLE(n,8+i*16+j*4)));
  for(let i=0;i<6;i++)bin.writeUInt16LE(i,116+i*2);
  const doc={
    asset:{version:'2.0'},buffers:[{byteLength:128}],
    bufferViews:[{buffer:0,byteOffset:4,byteLength:112,byteStride:16},{buffer:0,byteOffset:116,byteLength:12}],
    accessors:[{type:'VEC3',count:7,componentType:5126,bufferView:0,byteOffset:4},
      {type:'SCALAR',count:6,componentType:5123,bufferView:1}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    nodes:[{matrix:[2,0,0,0,0,1,0,0,0,0,1,0,0,1,5,1],children:[1]},
      {name:'Ends',rotation:[Math.SQRT1_2,0,0,Math.SQRT1_2],mesh:0}],
    scene:0,scenes:[{nodes:[0]}]
  };
  return {doc,bin};
}

async function sample(t,mutate=()=>{}){
  const {doc,bin}=fixture();
  mutate(doc,bin);
  const raw=Buffer.from(JSON.stringify(doc));
  const n=Math.ceil(raw.length/4)*4;
  const bytes=Buffer.alloc(28+n+bin.length,32);
  [0x46546c67,2,bytes.length,n,0x4e4f534a].forEach((k,i)=>bytes.writeUInt32LE(k,i*4));
  raw.copy(bytes,20);
  bytes.writeUInt32LE(bin.length,20+n);
  bytes.writeUInt32LE(0x004e4942,24+n);
  bin.copy(bytes,28+n);
  const dir=await fs.mkdtemp(join(tmpdir(),'copper-shape-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=join(dir,'test.glb');
  await fs.writeFile(file,bytes);
  const fd=await fs.open(file,'r');
  try{
    const actual=await geometryEvidence(fd,bytes.length,doc);
    assert.deepEqual(await fd.readFile(),bytes,'positional reads preserve the caller’s cursor and bytes');
    return actual;
  }finally{await fd.close();}
}

test('geometry measures referenced positions in the selected scene after ancestor and local transforms',async t=>{
  const result=await sample(t,d=>{
    d.nodes.push({mesh:0,translation:[0,200,0]});
    d.scenes.push({nodes:[2]});
  });
  assert.deepEqual(result.bounds,{min:[-6,0,6],max:[6,2,6]});
  assert.deepEqual(result.facePairs,[{node:'Ends',face:'+Z',x:[-4,4],y:1,z:6}]);
  assert.match(result.limits,/candidate/i);
});

test('geometry distinguishes negative depth, asymmetry, and non-indexed triangles',async t=>{
  const other=await sample(t,(d,b)=>{
    delete d.meshes[0].primitives[0].indices;
    d.accessors[0].count=6;
    for(let i=0;i<6;i++)b.writeFloatLE(-1,12+i*16);
    d.nodes[0].matrix[14]=-5;
  });
  assert.deepEqual(other.facePairs,[{node:'Ends',face:'-Z',x:[-4,4],y:1,z:-6}]);
  assert.deepEqual((await sample(t,(d,b)=>b.writeFloatLE(-6,8))).facePairs,[]);
});

test('planar caps use the full scene midpoint even when translated together along Z',async t=>{
  for(const dz of [5,-12]){
    const result=await sample(t,d=>{
      d.nodes[0].matrix[14]=dz;
      d.nodes.push({...d.nodes[1],translation:[0,0,4]});
      d.nodes[0].children.push(2);
    });
    assert.deepEqual(result.facePairs.map(p=>[p.z,p.face]),[[dz+1,'-Z'],[dz+5,'+Z']]);
  }
});

test('geometry caps candidate detail but includes every placed mesh in the scene bounds',async t=>{
  const result=await sample(t,d=>{
    for(let i=1;i<=8;i++){
      const id=d.nodes.push({...d.nodes[1],translation:[0,0,i],name:'Part\n'+'x'.repeat(100)})-1;
      d.nodes[0].children.push(id);
    }
  });
  assert.deepEqual(result.bounds,{min:[-6,0,6],max:[6,2,14]});
  assert.equal(result.facePairs.length,6);
  assert.ok(result.facePairs.every(p=>p.node.length<=64&&!p.node.includes('\n')));
});

test('geometry skips unsupported and invalid models without returning partial measurements',async t=>{
  for(const mutate of [
    d=>{d.animations=[{}];},
    d=>{d.skins=[{joints:[1]}];},
    d=>{d.meshes[0].primitives[0].targets=[{POSITION:0}];},
    d=>{d.buffers[0].uri='file:///denied';},
    d=>{d.bufferViews[0].byteLength=16;},
    d=>{d.accessors[0].count=1e10;},
    d=>{d.nodes[1].children=[0];},
    d=>{d.meshes[0].primitives=Array(2050).fill(d.meshes[0].primitives[0]);},
    d=>{d.nodes[1].rotation=[0,0,0,0];},
    (d,b)=>b.writeFloatLE(NaN,8),
    (d,b)=>b.writeUInt16LE(100,116)
  ])assert.equal(await sample(t,mutate),undefined,String(mutate));
  assert.equal(await geometryEvidence(null,2**30,{}),undefined);
});
