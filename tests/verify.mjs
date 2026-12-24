import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
const {PD_NATIVE_HOME:home,PD_SESSION:session,PD_PORT:port,PGHOST:socket}=process.env;
if (process.env.GAM_DISPOSABLE_TEST!=='yes'||!/^\/private\/tmp\/pd-test-[\w-]+\/native$/.test(home)||
    !/^\/private\/tmp\/pd-db-[\w-]+$/.test(socket)||readFileSync(home+'/socket','utf8')!==socket||
    !session||!/^\d+$/.test(port)) throw Error('Use the disposable ten-game profile.');
const base = 'http://127.0.0.1:'+port;
const fetch = (url,options={})=>globalThis.fetch(url,{...options,redirect:'error',
  headers:{...options.headers,'X-Desktop-Session':session}});
assert.equal((await globalThis.fetch(base+'/api/projects')).status,403);
const get = async path => {
  const response = await fetch(base+path);
  assert.ok(response.ok, path+' returned '+response.status);
  return response.json();
};
const health=await get('/api/health');
assert.equal(health.database,'online');
assert.equal(health.access,'read-only');
const library=await get('/api/sounds/starter');
assert.ok([0,30].includes(library.length));
assert.equal(new Set(library.map(s=>s.id)).size,library.length);
const {createHash}=await import('node:crypto');
for(const s of library){
  assert.equal(s.waveform.length,48);
  assert.equal(Math.max(...s.waveform),1);
  const r=await fetch(base+'/api/sounds/starter/'+s.id);
  assert.equal(r.status,200);
  assert.equal(createHash('sha256').update(new Uint8Array(await r.arrayBuffer())).digest('hex'),s.sha256);
}
assert.equal((await fetch(base+'/api/sounds/starter/missing')).status,404);
assert.equal((await fetch(base+'/api/sounds/openverse?q=test')).status,404);
assert.equal((await fetch(base+'/api/sounds/openverse?q=',{headers:{'X-Sound-Search':'manual'}})).status,400);
console.log('Verified available starter recordings and manual search guard');
const prefix='/api/projects/workshop';
let doc,report;
for(let n=0;n<120;n++) {
  doc=await get(prefix);
  report=await get(prefix+'/report');
  if(doc.assets.length>=2 && report.blender?.verified && report.godot?.adapter) break;
  await wait(2000);
}
assert.deepEqual(doc.assets.map(x=>x.id), report.audio?['rig','scene','power']:['rig','scene']);
assert.ok(report.blender.verified && (!report.audio||report.audio.verified) && report.godot.adapter);
const timeline=await get('/api/copper/library/workshop/thread');
assert.ok(Array.isArray(timeline.turns));
assert.equal(typeof timeline.more,'boolean');
assert.ok(Array.isArray(await get('/api/copper/library/activity/inbox')));
assert.equal((await fetch(base+'/api/copper/library/workshop/thread?before=invalid')).status,400);
const grouping=await get('/api/copper/library/workshop/tags');
assert.deepEqual(Object.keys(grouping.byId).sort(),doc.assets.map(a=>a.id).sort());
for(const topic of ['Optimize','Discuss','Add%20rigging','Add%20animation','Add%20sound']){
  const history=await get('/api/copper/library/workshop/rig/conversation/'+topic);
  assert.ok(Array.isArray(history.turns));
}
assert.equal((await fetch(base+'/api/copper/library/workshop/rig/conversation/unrecognized')).status,404);
console.log('Verified project tags and all five scoped Copper conversation routes');
const review=await get('/api/copper/workshop/rig');
assert.ok(Array.isArray(review.runs) && typeof review.usage.configured==='boolean');
assert.equal((await fetch(base+'/api/copper/workshop/rig',{method:'POST'})).status,403);
const safeHeaders={'Content-Type':'application/json','X-Copper-Action':'studio'};
assert.equal((await fetch(base+'/api/copper/library/workshop/thread',{method:'POST',headers:safeHeaders,body:JSON.stringify({question:'Why?',target:'nonexistent'})})).status,404);
assert.equal((await fetch(base+'/api/copper/workshop/rig',{method:'POST',headers:safeHeaders,body:'{}'})).status,400);
assert.equal((await fetch(base+'/api/copper/workshop/rig',{method:'POST',headers:{...safeHeaders,Origin:'https://unrelated.example'},body:'{}'})).status,403);
assert.equal((await fetch(base+'/api/copper/workshop/power')).status,404);
for(const item of [{question:'How do I optimize Beacon?',intent:'optimize'}, {question:'Optimize Beacon',intent:'optimize',target:'rig',version:'stale'}]){
  assert.equal((await fetch(base+'/api/copper/library/workshop/thread',{method:'POST',headers:safeHeaders,body:JSON.stringify(item)})).status,409);
}
const metrics=await get('/api/metrics?project=workshop');
assert.equal(metrics.scope,'workshop');
assert.ok(metrics.tasks.every(row=>row.project==='workshop'&&!('prompt' in row)&&!('job' in row)));
assert.ok(metrics.daily.length>=28&&metrics.daily.length<=31);
assert.ok(metrics.budget.remaining>=0);
for(const query of ['month=2100-01','month=2026-00','offset=-1','offset=0&offset=1','project=../bad','owner=another'])
  assert.equal((await fetch(base+'/api/metrics?'+query)).status,400);
assert.equal((await fetch(base+'/api/metrics?project=0000000000000000')).status,404);
assert.equal((await fetch(base+'/api/metrics',{headers:{Origin:'https://unrelated.example'}})).status,403);
console.log('Verified monthly metrics, project filters and access boundaries');
console.log('Verified Copper scope and request guards without submitting a model');
const {blender}=report;
assert.ok(blender.native_verified && blender.action_verified && blender.rig_verified && blender.packed_images>0);
assert.deepEqual(blender.angles,['front','side','back']);
assert.deepEqual(blender.sample_frames,[1,7,13,19,25]);
const thumbUrl=base+prefix+'/assets/rig/thumbnail?v='+doc.assets[0].mtime;
const thumbnail=await fetch(thumbUrl);
assert.equal(thumbnail.status,200);
assert.equal(thumbnail.headers.get('Content-Type'),'image/png');
assert.match(thumbnail.headers.get('Cache-Control'),/private/);
const thumb=Buffer.from(await thumbnail.arrayBuffer());
assert.equal(thumb.toString('hex',0,8),'89504e470d0a1a0a');
assert.deepEqual([thumb.readUInt32BE(16),thumb.readUInt32BE(20)],[144,144]);
assert.equal((await fetch(thumbUrl+'old')).status,404);
assert.equal((await fetch(thumbUrl,{headers:{'If-None-Match':thumbnail.headers.get('ETag'),'Cache-Control':'max-age=0'}})).status,304);
console.log('Verified a versioned model thumbnail, size, and conditional revalidation');
const renders=new Set();
for(const mode of ['preview',...blender.angles]){
  const png=await fetch(base+prefix+'/assets/rig/'+mode);
  assert.equal(png.headers.get('Content-Type'),'image/png');
  const bytes=Buffer.from(await png.arrayBuffer());
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16),400);
  assert.equal(bytes.readUInt32BE(20),400);
  renders.add(createHash('sha256').update(bytes).digest('hex'));
}
assert.equal(renders.size,4);
const native=await fetch(base+prefix+'/assets/rig/source');
assert.equal(native.headers.get('Content-Type'),'application/octet-stream');
assert.ok(['attachment; filename="Beacon.blend"','attachment; filename=Beacon.blend'].includes(native.headers.get('Content-Disposition')));
const blend=Buffer.from(await native.arrayBuffer());
assert.equal(blend.toString('ascii',0,7),'BLENDER');
assert.equal(createHash('sha256').update(blend).digest('hex'),blender.native_sha256);
for(const path of ['rig/top','scene/source','power/front','rig/rig.blend'])
  assert.equal((await fetch(base+prefix+'/assets/'+path)).status,404);
console.log('Verified original Blender source and four distinct rendered views');
assert.ok((await get(prefix+'?since='+doc.revision)).assets===undefined);
assert.equal((await fetch(base+prefix,{method:'POST'})).status,405);
assert.equal((await fetch(base+prefix,{headers:{Origin:'https://unrelated.example'}})).status,403);
assert.equal((await fetch(base+prefix+'/assets/missing/file')).status,404);
const range=await fetch(base+prefix+'/assets/rig/file',{headers:{range:'bytes=0-3'}});
assert.equal(range.status,206); assert.equal(await range.text(),'glTF');
assert.ok((await (await fetch(base)).text()).includes('gam-root'));
// A cached workshop may be ready before the initial scan queue finishes.
let projects;
for (let n = 0; n < 120; n++) {
  projects = await get('/api/projects');
  if (projects.every(p => p.revision || p.failed)) break;
  await wait(2000);
}
for(const project of projects){
  assert.ok(!project.failed && project.revision,'Failed to index '+project.id);
  const contents=await get('/api/projects/'+project.id);
  assert.equal(contents.id,project.id);
  assert.ok(new Set(contents.assets.map(a=>a.id)).size===contents.assets.length);
  if (project.id !== 'workshop') {
    assert.ok(contents.assets.every(a => a.version));
    const model=contents.assets.find(a=>a.kind==='model');
    if(model) assert.equal((await fetch(base+'/api/projects/'+project.id+'/assets/'+model.id+'/source')).status,404);
  }
}
console.log(JSON.stringify({health,projects:projects.length,report},null,2));
