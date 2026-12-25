// NODE_PATH=<playwright modules> PW_CHROMIUM=<executable> node scripts/sculpture-proof.cjs source.json outputBase
const {chromium}=require('playwright'),{buildSync}=require('esbuild');
const fs=require('node:fs'),assert=require('node:assert/strict');
const [src,out,parent]=process.argv.slice(2);
// COPPER_FINISH=original exercises the generated materials without the optional metal override.
const weathered=process.env.COPPER_FINISH!=='original';
const spec=JSON.parse(fs.readFileSync(src,'utf8'));
const bundle=buildSync({entryPoints:['ui/sculpture.ts'],globalName:'copper',bundle:true,write:false}).outputFiles[0].text;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM});
  try{
    const page=await browser.newPage();
    await page.route('**/*',r=>r.abort());
    page.on('pageerror',e=>console.error(e));
    await page.addScriptTag({content:bundle});
    const result=await page.evaluate(async ([spec,parent,weathered])=>{
      const encode=blob=>new Promise(resolve=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob);
      });
      const start=performance.now();
      const canvas=document.createElement('canvas');
      document.body.append(canvas);
      const dispose=copper.display(canvas,spec,weathered);
      const preview=canvas.toDataURL().split(',')[1];
      dispose();
      const build=performance.now();
      const asset=await encode(await copper.exportMesh(spec,weathered));
      const render=copper.evidence([spec],weathered);
      const pair=parent&&copper.evidence([parent,spec],weathered);
      return {preview,asset,render,pair,previewMs:build-start,exportMs:performance.now()-build};
    },[spec,parent?JSON.parse(fs.readFileSync(parent,'utf8')):null,weathered]);
    fs.writeFileSync(out+'.jpg',Buffer.from(result.render.split(',')[1],'base64'));
    if(result.pair)fs.writeFileSync(out+'-pair.jpg',Buffer.from(result.pair.split(',')[1],'base64'));
    const bytes=Buffer.from(result.asset,'base64');
    assert.equal(bytes.readUInt32LE(8),bytes.length);
    const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
    assert(!json.buffers.some(b=>b.uri));
    assert((json.images??[]).every(im=>im.bufferView!==undefined&&!im.uri));
    if(weathered)assert(json.materials.some(m=>m.normalTexture&&m.pbrMetallicRoughness.metallicRoughnessTexture&&m.pbrMetallicRoughness.baseColorTexture));
    const joined=json.nodes.find(n=>n.name==='Joined body');
    if(joined){
      const ids=joined.extras.sources;
      assert(ids.length>1);
      const body=json.meshes[joined.mesh];
      assert.equal(body.primitives.length,ids.length);
      assert.equal(json.meshes.length,spec.surfaces.reduce((n,s)=>n+1+(s.eyes?.length??0)+(s.lines?.length??0),0)-ids.length+1);
      console.log('Joined',ids);
    }
    if(!weathered&&!joined){
      assert.equal(json.meshes.length,spec.surfaces.reduce((n,s)=>n+1+(s.eyes?.length??0)+(s.lines?.length??0),0));
      let cursor=0;
      for(const s of spec.surfaces){
        const m=json.materials[json.meshes[cursor++].primitives[0].material];
        for(const eye of s.eyes??[]){
          const mesh=json.meshes[cursor++];
          assert.equal(mesh.primitives.length,2);
          assert(json.materials[mesh.primitives[0].material].pbrMetallicRoughness.baseColorTexture);
        }
        cursor+=s.lines?.length??0;
        if(s.finish==='fur'||s.marks?.length)assert(m.pbrMetallicRoughness.baseColorTexture);
        if(s.finish==='fur')assert(m.normalTexture);
      }
    }
    fs.writeFileSync(out+'.glb',bytes);
    fs.writeFileSync(out+'-preview.png',Buffer.from(result.preview,'base64'));
    console.log({meshes:json.meshes.length,images:json.images?.length||0,bytes:bytes.length,previewMs:result.previewMs,exportMs:result.exportMs});
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
