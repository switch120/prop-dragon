// Run only when intentionally refreshing the approved, original first-party sources.
// Explicit filenames avoid collecting game folders, paid assets or commercial packs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {gzipSync}=require('node:zlib'),sharp=require('sharp');
const out=path.resolve(__dirname,'../shared/heritage');
const entries={0:'vehicles/buggy',1:'vehicles/canoe',2:'vehicles/bike',3:'birds/azure_kingfisher',
 22:'birds/laughing_kookaburra',23:'critters/striped_marsh_frog',24:'vehicles/helicopter',
 48:'vehicles/truck',49:'birds/silver_gull',50:'fishing/lures/rattle',51:'fishing/lures/surface',
 52:'fishing/lures/sinking',53:'fishing/lures/bobber',54:'birds/pacific_black_duck',
 55:'birds/white_faced_heron',56:'critters/ghost_crab',57:'critters/eastern_water_skink'};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function collect(){
 const manifest=[];
 fs.mkdirSync(out,{recursive:true});
 for(const [id,name] of Object.entries(entries)){
   const file='assets/models/'+name+'.glb';
   const bytes=fs.readFileSync(path.resolve(process.argv[2],file));
   const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
   if(json.images||json.buffers.some(b=>b.uri)||/\/Users\/|https?:|[Mm]eshy|@/.test(JSON.stringify(json)))throw Error(file);
   const filename=id+'.gz';
   fs.writeFileSync(path.join(out,filename),gzipSync(bytes,{level:9}));
   manifest.push({filename,source:'Gumleaf Grove',file,sha256:sha(bytes),clips:json.animations?.length||0});
 }
 for(const surface of ['fir','plaster','slab']){
   const file='assets/station/'+surface+'.png',filename=surface+'.gz';
   const bytes=fs.readFileSync(path.resolve(process.argv[3],file));
   const rgb=await sharp(bytes).resize(256,256).toColourspace('srgb').removeAlpha().raw().toBuffer();
   if(rgb.length!==256*256*3)throw Error(file);
   fs.writeFileSync(path.join(out,filename),gzipSync(rgb,{level:9}));
   manifest.push({filename,source:'Broadcast Zed',file,sha256:sha(bytes),derivative:'256 x 256 sRGB',rgb:sha(rgb)});
 }
 fs.writeFileSync(path.join(out,'sources.json'),JSON.stringify(manifest,null,2)+'\n');
}
collect().catch(e=>{console.error(e);process.exitCode=1;});
