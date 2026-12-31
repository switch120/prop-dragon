const test=require('node:test');
const assert=require('node:assert/strict');
const {serialize}=require('../dist/api/glb');
const {compareUV}=require('../dist/api/uv-regression');

// One interleaved primitive, with a nonzero accessor offset for TEXCOORD_0.
function mesh({positions=[[0,0],[1,0],[0,1]],uv=positions,indices=[0,1,2],
  indexType=5123,uvType=5126,edit=()=>{}}={}){
  const bytes=Buffer.alloc(positions.length*20);
  positions.forEach(([x,y],i)=>{
    const offset=i*20;
    bytes.writeFloatLE(x,offset);
    bytes.writeFloatLE(y,offset+4);
    uv[i].forEach((v,j)=>{
      if(uvType===5126)bytes.writeFloatLE(v,offset+12+4*j);
      else if(uvType===5123)bytes.writeUInt16LE(Math.round(v*65535),offset+12+2*j);
      else bytes.writeUInt8(Math.round(v*255),offset+12+j);
    });
  });
  const type={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array}[indexType];
  const list=Buffer.from(type.from(indices).buffer);
  const chunks=[bytes,list,Buffer.alloc((4-list.length%4)%4)];
  const doc={
    asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2}]}],
    buffers:[{byteLength:bytes.length+list.length}],
    bufferViews:[{buffer:0,byteLength:bytes.length,byteStride:20},
      {buffer:0,byteOffset:bytes.length,byteLength:list.length}],
    accessors:[{bufferView:0,componentType:5126,count:positions.length,type:'VEC3'},
      {bufferView:0,byteOffset:12,componentType:uvType,normalized:uvType!==5126,count:positions.length,type:'VEC2'},
      {bufferView:1,componentType:indexType,count:indices.length,type:'SCALAR'}]
  };
  edit(doc);
  const header=Buffer.alloc(20);
  header.write('glTF');header.writeUInt32LE(2,4);header.write('JSON',16);
  return serialize(header,doc,chunks);
}

test('interleaved GLB UVs compare consistently with unsigned indices, normalized UVs and non-indexed triangles',()=>{
  const source=mesh(),original=Buffer.from(source);
  for(const indexType of [5121,5123,5125])for(const uvType of [5121,5123,5126]){
    const copy=mesh({indexType,uvType});
    const r=compareUV(source,copy);
    assert.equal(r.applicable,true);
    assert.equal(r.status,'pass');
    assert.equal(r.stretchRatio,1);
    assert.deepEqual(r.candidate,r.original);
    assert.equal(r.original.longEdgeAreaShare,1);
    assert.equal(r.original.stretchedAreaShare,0);
  }
  assert.equal(compareUV(source,mesh({edit:d=>delete d.meshes[0].primitives[0].indices})).status,'pass');
  assert.deepEqual(source,original);
});

test('large triangles and tiled UVs are legitimate when the density stays the same',()=>{
  const tiles=[[0,0],[8,0],[0,8]];
  const r=compareUV(mesh({uv:tiles}),mesh({uv:tiles}));
  assert.equal(r.status,'pass');
  assert.equal(r.stretchRatio,1);
  const smaller=[[0,0],[.1,0],[0,.1]];
  const coarse=compareUV(mesh({positions:smaller}),mesh());
  assert.equal(coarse.original.longEdgeTriangles,0);
  assert.equal(coarse.candidate.longEdgeTriangles,1);
  assert.equal(coarse.status,'pass');
});

test('an edge crossing a UV island triggers a hold even if all vertex attributes are retained',()=>{
  const positions=[[0,0],[.1,0],[0,.1],[0,.1]];
  const uv=[[0,0],[.1,0],[0,.1],[.9,.9]];
  const before=mesh({positions,uv}),after=mesh({positions,uv,indices:[0,1,3]});
  const r=compareUV(before,after);
  assert.equal(r.status,'hold');
  assert.match(r.reason,/stretch/);
  assert.equal(r.original.longEdgeTriangles,0);
  assert.equal(r.candidate.longEdgeTriangles,1);
  assert.equal(r.candidate.longEdgeAreaShare,1);
  assert.equal(r.candidate.stretchedAreaShare,1);
  assert.ok(r.stretchRatio>10);
});

test('area weighting distinguishes a tiny outlier from a newly damaged region',()=>{
  function damage(size) {
    const positions=[[0,0],[1,0],[0,1],[0,0],[size,0],[0,size]],indices=[0,1,2,3,4,5];
    const uv=positions.slice();
    uv[5]=[2,2];
    return compareUV(mesh({positions,indices}),mesh({positions,indices,uv}));
  }
  const tiny=damage(.1),large=damage(.2);
  assert.equal(tiny.status,'pass');
  assert.ok(Math.abs(tiny.candidate.stretchedAreaShare-1/101)<1e-6);
  assert.equal(large.status,'hold');
  assert.ok(Math.abs(large.candidate.stretchedAreaShare-1/26)<1e-6);
});

test('a new UV collapse holds the candidate while an authored collapse is preserved',()=>{
  const collapsed=mesh({uv:[[.5,.5],[.5,.5],[.5,.5]]});
  const r=compareUV(mesh(),collapsed);
  assert.equal(r.status,'hold');
  assert.match(r.reason,/collapsed/);
  assert.equal(r.candidate.collapsedAreaShare,1);
  const original=compareUV(collapsed,collapsed);
  assert.equal(original.status,'pass');
  assert.equal(original.stretchRatio,null);
});

test('only pairs with no UVs and no mapped materials are exempt',()=>{
  const noUV=d=>delete d.meshes[0].primitives[0].attributes.TEXCOORD_0;
  const bare=mesh({edit:noUV});
  assert.equal(compareUV(bare,bare).applicable,false);
  const mapped=mesh({edit:d=>{
    noUV(d);
    d.meshes[0].primitives[0].material=0;
    d.materials=[{normalTexture:{index:0}}];
    d.images=[{bufferView:0}];
    d.textures=[{source:0}];
  }});
  for(const pair of [[mapped,mapped],[bare,mesh()],[mesh(),bare]]){
    const r=compareUV(...pair);
    assert.equal(r.status,'unavailable');
    assert.equal(r.applicable,true);
  }
});

test('invalid geometry, unsupported inputs and excessive repeated work fail closed',()=>{
  const source=mesh();
  for(const bad of [source.subarray(1),mesh({indices:[0,1,3]}),mesh({indices:[0,1]}),
    mesh({indices:[0,0,1]}),mesh({positions:[[0,0],[NaN,0],[0,1]]}),
    mesh({edit:d=>d.bufferViews[0].byteStride=8}),
    mesh({edit:d=>d.meshes[0].primitives[0].mode=5}),
    mesh({edit:d=>d.accessors[1].count=2}),
    mesh({edit:d=>d.meshes[0].primitives=Array(16_385).fill(d.meshes[0].primitives[0])}),
    mesh({indices:Array(4503).fill(0),edit:d=>d.meshes[0].primitives=Array(1000).fill(d.meshes[0].primitives[0])})]){
    const r=compareUV(source,bad);
    assert.equal(r.applicable,true);
    assert.equal(r.status,'unavailable');
    assert.equal(r.candidate,null);
  }
});
