const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const sources=require('../shared/heritage/sources.json');
const surfaces=require('../scripts/heritage-surfaces.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const payload=item=>gunzipSync(readFileSync(join(__dirname,'../shared/heritage',item.filename)));

test('the three bundled surface maps reproduce exactly from the recorded Prop Dragon generator',()=>{
  const generated=surfaces();
  const file='scripts/heritage-surfaces.cjs',script=sha(readFileSync(join(__dirname,'..',file)));
  assert.deepEqual(Object.keys(generated).sort(),['fir','plaster','slab']);
  for(const [name,rgb] of Object.entries(generated)){
    const item=sources.find(row=>row.filename===name+'.gz');
    assert.equal(item.source,'Prop Dragon');
    assert.equal(item.file,file);
    assert.equal(item.sha256,script);
    assert.equal(rgb.length,256*256*3);
    assert.equal(item.rgb,sha(rgb));
    assert.deepEqual(payload(item),rgb);
  }
});

test('bundled heritage excludes hosted originals as sources and as shipped data',()=>{
  const hosted=new Set([...require('../shared/field.json'),...require('../shared/wildlife.json')].map(row=>row.version));
  assert.equal(sources.length,20);
  for(const item of sources){
    const digest=sha(payload(item));
    assert.equal(digest,item.rgb||item.sha256,item.filename);
    assert(!hosted.has(item.sha256)&&!hosted.has(digest),item.filename);
  }
});
