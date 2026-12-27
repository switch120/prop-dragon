'use strict';
// Offline release inventory. The only inputs are the named Studio modules
// below. Never walk the workspace, inspect user folders or accept an upload.
const {buildSync}=require('esbuild');
const {join}=require('node:path');
const fs=require('node:fs');
const {createHash}=require('node:crypto');

// Only reviewed in-house presets belong here. The hosted renderer uses
// these shapes too, but neither its prompts nor its outputs enter this build.
function props(){
  const {glb,fitted}=require('../infra/starter/model.cjs');
  return [
    ['lantern','Camp lantern','C96B3C','104D4F','F6B936'],
    ['tree','Snow pine','135337','EAF3FF','F4B451'],
    ['potion','Potion bottle','9040BC','F4B451','25C6C1']
  ].map(([key,title,body,trim,accent])=>{
    const design=fitted(key,JSON.stringify({body,trim,accent,height:1}));
    return {id:'pd-v1-prop-'+key,key,title,bytes:glb(design)};
  });
}
function studio(){
  const data=props().map(({bytes,...info})=>({...info,base64:bytes.toString('base64')}));
  fs.writeFileSync(join(__dirname,'../ui/stock.generated.ts'),'export const stock='+JSON.stringify(data)+';\n');
}
function generators(){
  const bundle=buildSync({stdin:{contents:`
    export {palettes,starterAssets} from './ui/foundation';
    export {starterFile} from './ui/foundation-art';
    export {effects} from './ui/foundation-world';
    export {cueId,cues} from './ui/reuse';
    export {bodies,skeleton,motions,motionTrack} from './ui/motion-library';
    export {planData} from './ui/contribution';
  `,resolveDir:join(__dirname,'..')},loader:{'.gd':'text','.gz':'binary','.wav':'binary'},target:'node22',bundle:true,platform:'node',format:'cjs',write:false});
  const mod={};
  // GLTFExporter reads its own binary output via this browser API.
  class Reader{
    readAsArrayBuffer(blob){blob.arrayBuffer().then(bytes=>{this.result=bytes;this.onloadend();});}
  }
  new Function('module','FileReader',bundle.outputFiles[0].text)(mod,Reader);
  return mod.exports;
}
async function inventory(){
  const lib=generators(),objects=new Map(),assets=[];
  function add(kind,id,title,ext,bytes,details={}){
    if(!/^pd-v\d+-[a-z0-9-]+$/.test(id)||!bytes.length||assets.some(a=>a.id===id))throw Error('Invalid starter '+id);
    const sha256=createHash('sha256').update(bytes).digest('hex');
    const file='objects/'+sha256+'.'+ext;
    objects.set(file,bytes);
    assets.push({id,kind,title,...details,sha256,bytes:bytes.length,file});
  }
  for(const prop of props())add('model',prop.id,prop.title,'glb',prop.bytes);
  for(const version of [1,2])for(const theme of Object.keys(lib.palettes)){
    for(const {id,model,path,role,fit,recipe} of lib.starterAssets(theme,version)){
      add(path.endsWith('.svg')?'sprite':'model',id,model,path.slice(-3),
        await lib.starterFile(recipe,path),{theme,role,fit});
    }
  }
  for(const [key,title] of Object.entries(lib.cues))
    add('sound',lib.cueId(key),title,'wav',lib.effects[key]);
  const json=(kind,meta)=>Buffer.from(JSON.stringify(lib.planData({kind,meta})));
  for(const body of lib.bodies.filter(b=>b!=='Custom'))
    add('rig','pd-v1-rig-'+body.toLowerCase(),body,'json',json('rig',{joints:lib.skeleton(body)}));
  for(const motion of lib.motions)
    add('animation','pd-v1-animation-'+motion.title.toLowerCase().replaceAll(' ','-'),motion.title,
      'json',json('animation',{duration:motion.seconds,tracks:[lib.motionTrack(motion)]}));
  return {objects,manifest:{format:'pd-community/1',origin:'prop-dragon',credit:'Prop Dragon',assets}};
}

async function build(){
  const {objects,manifest}=await inventory();
  const root=join(__dirname,'../dist/community');
  fs.mkdirSync(join(root,'objects'),{recursive:true});
  for(const [file,data] of objects)fs.writeFileSync(join(root,file),data);
  const index=JSON.stringify(manifest,null,2)+'\n';
  fs.writeFileSync(join(root,'catalog.json'),index);
  // Only include the current inventory, even after an older build in this directory.
  const {zipSync}=require('three/examples/jsm/libs/fflate.module.js');
  const credits=['Prop Dragon · First-party starter inventory','For local review. No new redistribution rights are granted.',
    'See catalog.json for version identifiers and file digests.','',
    ...manifest.assets.map(a=>a.id+' · '+a.title+' · '+a.kind)].join('\n');
  const entries={'CREDITS.txt':Buffer.from(credits)};
  // Give downloaded files friendly names and keep their manifest paths relative.
  const assets=manifest.assets.map(a=>{
    const file='assets/'+a.id+'.'+a.file.split('.').pop();
    entries[file]=objects.get(a.file);
    return {...a,file};
  });
  entries['catalog.json']=Buffer.from(JSON.stringify({...manifest,assets},null,2)+'\n');
  fs.writeFileSync(join(root,'Prop-Dragon-Starters.zip'),zipSync(entries,{level:6,mtime:new Date(2000,0,1)}));
  console.log(manifest.assets.length+' starters, '+objects.size+' distinct files. Local manifest at dist/community/catalog.json');
}
if(require.main===module&&process.argv[2]==='--studio')studio();
else if(require.main===module)build().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={inventory};
