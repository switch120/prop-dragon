// Run only when intentionally refreshing the approved, original first-party sources.
// Explicit filenames avoid collecting game folders, paid assets or commercial packs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {gzipSync}=require('node:zlib');
const surfaces=require('./heritage-surfaces.cjs');
const out=path.resolve(__dirname,'../shared/heritage');
const entries={0:'vehicles/buggy',1:'vehicles/canoe',2:'vehicles/bike',3:'birds/azure_kingfisher',
 22:'birds/laughing_kookaburra',23:'critters/striped_marsh_frog',24:'vehicles/helicopter',
 48:'vehicles/truck',49:'birds/silver_gull',50:'fishing/lures/rattle',51:'fishing/lures/surface',
 52:'fishing/lures/sinking',53:'fishing/lures/bobber',54:'birds/pacific_black_duck',
 55:'birds/white_faced_heron',56:'critters/ghost_crab',57:'critters/eastern_water_skink'};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function collect(){
 const root=process.argv[2],surfacesOnly=root==='--surfaces';
 if(!root||process.argv.length!==3)throw Error('Usage: node scripts/collect-heritage.cjs <grove-root> | --surfaces');
 const manifest=surfacesOnly?require('../shared/heritage/sources.json').filter(item=>/^\d+\.gz$/.test(item.filename)):[];
 fs.mkdirSync(out,{recursive:true});
 if(!surfacesOnly)for(const [id,name] of Object.entries(entries)){
   const file='assets/models/'+name+'.glb';
   const bytes=fs.readFileSync(path.resolve(root,file));
   const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
   if(json.images||json.buffers.some(b=>b.uri)||/\/Users\/|https?:|[Mm]eshy|@/.test(JSON.stringify(json)))throw Error(file);
   const filename=id+'.gz';
   fs.writeFileSync(path.join(out,filename),gzipSync(bytes,{level:9}));
   manifest.push({filename,source:'Gumleaf Grove',file,sha256:sha(bytes),clips:json.animations?.length||0});
 }
 const file='scripts/heritage-surfaces.cjs',sha256=sha(fs.readFileSync(require.resolve('./heritage-surfaces.cjs')));
 for(const [name,rgb] of Object.entries(surfaces())){
   const filename=name+'.gz';
   fs.writeFileSync(path.join(out,filename),gzipSync(rgb,{level:9}));
   manifest.push({filename,source:'Prop Dragon',file,sha256,format:'256 x 256 sRGB',rgb:sha(rgb)});
 }
 fs.writeFileSync(path.join(out,'sources.json'),JSON.stringify(manifest,null,2)+'\n');
}
collect();
