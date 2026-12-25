const {test}=require('node:test');
const assert=require('node:assert/strict');
const field=require('../shared/field.json');
const {reviewSet}=require('../dist/api/review-set');

test('field resources are distinct from metered GLBs and keep exact file metadata',()=>{
 const models=field.filter(x=>x.kind==='model');
 const blocked=new Set([...models,...require('../shared/wildlife.json')].map(r=>r.version));
 assert.equal(new Set(field.map(x=>x.id)).size,103);
 assert.equal(models.length,8);
 assert.equal(field.filter(x=>x.kind==='texture').length,10);
 assert.equal(field.filter(x=>x.kind==='sound').length,85);
 assert.equal(models.reduce((n,x)=>n+x.clips.length,0),32);
 for(const r of field){
  assert.match(r.id,/^field-[a-z0-9-]+$/);
  assert.match(r.original,/^[\w-]+\.(?:wav|png|glb)$/);
  assert.ok(r.byline&&r.proof&&r.ref&&r.origin&&r.license);
  assert.doesNotMatch(JSON.stringify(r),/file:\/\/|\/Users\//);
  if(r.kind==='model'){assert.ok(!r.parts.length&&r.bytes<=4000000);continue;}
  if(r.kind==='sound')assert.equal(r.peaks.length,60);
  assert.equal(r.parts.reduce((sum,p)=>sum+p.bytes,0),r.bytes);
  for(const p of r.parts)assert.ok(!blocked.has(p.version)&&p.bytes<=3800000);
 }
});
test('review sets reject traversal, mixed digests, missing companion snapshots and over-limit files',()=>{
 const original={name:'Pine',file:'assets/forest/pine.glb',source:'1'.repeat(64),digest:'a'.repeat(64),
  dependencies:{},bytes:5234000,optimized:3600000,triangles:2151,originalTriangles:6158,caution:'Geometry reduced'};
 const parse=(...items)=>reviewSet(JSON.stringify({game:'Forest',items}));
 assert.deepEqual(parse(original).items,[original]);
 assert.throws(()=>parse(original,original));
 for(const bad of [{file:'assets/../secret.glb'},{file:'assets/malicious.wav'},{source:'x'.repeat(64)},
   {digest:'../a'},{dependencies:{'map.png':original.digest}},{packed:original.digest},{optimized:4000001}]){
  assert.throws(()=>parse({...original,...bad}));
 }
});
