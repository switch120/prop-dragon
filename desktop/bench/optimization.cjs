'use strict';
// A single indexed primitive, identical in each installation. No game files.
const {mkdirSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
function fixture() {
  const {TorusKnotGeometry} = require('three');
  const mesh = new TorusKnotGeometry(1,.29,512,64);
  const arrays = [mesh.attributes.position.array,mesh.attributes.normal.array,mesh.index.array];
  const data = arrays.map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  const bin=Buffer.concat(data);
  mesh.computeBoundingBox();
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Copper Knot'}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material:0}]}],
    materials:[{name:'Copper',pbrMetallicRoughness:{baseColorFactor:[.7,.25,.08,1],metallicFactor:.2,roughnessFactor:.55}}],
    buffers:[{byteLength:bin.length}],
    bufferViews:data.map((b,i)=>({buffer:0,byteOffset:data.slice(0,i).reduce((n,a)=>n+a.length,0),byteLength:b.length})),
    accessors:arrays.map((a,i)=>({bufferView:i,componentType:i===2?5123:5126,count:i===2?a.length:a.length/3,
      type:i===2?'SCALAR':'VEC3',...(i?{}:{min:mesh.boundingBox.min.toArray(),max:mesh.boundingBox.max.toArray()})}))};
  const raw=JSON.stringify(doc);
  const json=Buffer.from(raw.padEnd(Math.ceil(raw.length/4)*4));
  const words=(...v)=>Buffer.from(new Uint32Array(v).buffer);
  return Buffer.concat([words(0x46546c67,2,28+json.length+bin.length,json.length,0x4e4f534a),json,words(bin.length,0x004e4942),bin]);
}
const hash=b=>createHash('sha256').update(b).digest('hex');
async function run(url,project,key) {
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)||!/^[a-f\d]{16}$/.test(project))throw Error('Invalid target');
  async function request(path,body) {
    const res=await fetch(url+'/api/'+path,{redirect:'error',headers:{'Content-Type':'application/json','X-Copper-Action':'studio',
      ...(key?{'X-Desktop-Session':key}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    if (!res.ok) throw Error(path+' HTTP '+res.status);
    return res;
  }
  const json=async(...a)=>(await request(...a)).json();
  const data=await json('projects/'+project);
  const asset=data.assets.find(a=>a.path==='copper-knot.glb');
  if(!asset)throw Error('Register and index the isolated benchmark fixture first');
  const file=await request('projects/'+project+'/assets/'+asset.id+'/file');
  const digest=hash(fixture());
  if(hash(Buffer.from(await file.arrayBuffer()))!==digest)throw Error('Fixture mismatch');
  const route='copper/'+project+'/'+asset.id;
  const start=performance.now();
  const {id}=await json(route,{version:asset.version,optimization:true,fromThread:true,slots:1,
    prompt:'Optimize the smooth copper knot for close, medium and distant views. Preserve the silhouette and material. Minor tessellation differences appropriate to each distance are acceptable.'});
  let last;
  while(performance.now()-start<1300000) {
    await new Promise(r=>setTimeout(r,300));
    const state=await json(route);
    const job=state.runs.find(j=>j.id===id);
    if(!job)throw Error('Review missing');
    const elapsedMs=Math.round(performance.now()-start);
    if(job.step!==last)console.error(elapsedMs,last=job.step);
    if(job.phase==='working')continue;
    const metrics=await json('metrics?project='+project);
    const report={id,digest,elapsedMs,triangles:job.baseline?.triangles,phase:job.phase,
      candidates:job.attempts.map(t=>({triangles:t.profile.triangles,digest:t.digest,accepted:t.accepted})),
      lod:job.lod,usage:metrics.tasks.find(t=>t.id===id)};
    console.log(JSON.stringify(report,null,2));
    if(!job.lod?.analysis||job.lod.status!=='done'||job.digest!==digest)process.exitCode=1;
    return;
  }
  throw Error('Exceeded test deadline');
}
if(require.main===module) {
  const [action,target,project]=process.argv.slice(2);
  if(action==='create') {
    mkdirSync(target);
    writeFileSync(join(target,'project.godot'),'config_version=5\n[application]\nconfig/name="Copper benchmark"\n');
    writeFileSync(join(target,'copper-knot.glb'),fixture());
  } else if(action==='live-review')run(target,project,process.env.PD_BENCH_SESSION).catch(e=>{console.error(e.message);process.exitCode=1;});
  else throw Error('Specify create DIRECTORY or live-review URL PROJECT');
}
module.exports={fixture,run};
