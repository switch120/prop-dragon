'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {storedTriangles,checkModel,reviewStatus,handoff}=require('../ui/batch-review.ts');
const {readDecision}=require('../ui/comparison-decisions.ts');
const hash=data=>createHash('sha256').update(Buffer.from(data)).digest('hex');
function mesh(count=3){
  const doc=JSON.stringify({asset:{version:'2.0'},buffers:[{byteLength:36}],
    bufferViews:[{buffer:0,byteLength:36}],accessors:[{type:'VEC3',count,componentType:5126,bufferView:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}]});
  const json=Buffer.from(doc.padEnd(Math.ceil(doc.length/4)*4));
  const header=new Uint32Array([0x46546c67,2,28+json.length+36,json.length,0x4e4f534a]);
  return new Blob([header,json,new Uint32Array([36,0x004e4942]),new Float32Array([0,0,0,1,0,0,0,1,0])]);
}
test('both sides must match the indexed bytes, contents and stored geometry',async()=>{
  const file=mesh(),data=await file.arrayBuffer(),digest=hash(data);
  const row={digest,source:digest,bytes:file.size,optimized:file.size,triangles:1,originalTriangles:1};
  for(const side of ['a','b']){
    await checkModel(row,side,file,hash);
    await assert.rejects(checkModel({...row,bytes:1,optimized:1},side,file,hash),/size/);
    await assert.rejects(checkModel({...row,triangles:100,originalTriangles:100},side,file,hash),/triangle count/);
    const changed=data.slice();new Uint8Array(changed)[changed.byteLength-1]=1;
    await assert.rejects(checkModel(row,side,new Blob([changed]),hash),/contents/);
  }
  await checkModel({...row,source:'another',bytes:1,packed:digest},'a',file,hash);
  assert.throws(()=>storedTriangles(data.slice(0,35)));
  const broken=await mesh(4).arrayBuffer();
  assert.throws(()=>storedTriangles(broken));
});
test('flag survives reload and is separate from note-only and legacy pending states',()=>{
  assert.equal(reviewStatus(),'Unreviewed');
  assert.equal(reviewStatus(readDecision('{"choice":"Needs attention","note":"inspect"}')),'Unreviewed');
  assert.equal(reviewStatus(readDecision('{"choice":"Flagged","note":""}')),'Flagged');
});
test('filtered exports omit hidden entries, private notes and unexpected index fields',()=>{
  const a={name:'A',digest:'a',note:'injected',extra:'unexpected'},b={name:'B',digest:'b'};
  const choices={a:{note:'private',choice:'Prefer B'},b:{note:'other',choice:'Flagged'}};
  const checks={a:{ok:true,bytes:12,optimized:10},b:{ok:false,reason:'missing'}};
  const make=(selected,notes)=>handoff('Workshop','Station',[a,b],selected,checks,choices,notes);
  const result=make([a],false);
  assert.equal(result.workspace,'Workshop');
  assert.equal(result.scope,'Visible rows');
  assert.equal(result.notesIncluded,0);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].choice,'Prefer B');
  assert.equal('note' in result.items[0],false);
  assert.doesNotMatch(JSON.stringify(result),/injected|private|unexpected|other/);
  assert.equal(make([a],true).items[0].note,'private');
  assert.throws(()=>make([a,b],true));
  assert.throws(()=>make([],false));
  checks.b=checks.a;
  assert.equal(make([a,b],true).notesIncluded,2);
  assert.equal(make([a,b],false).items[1].choice,'Flagged');
});
