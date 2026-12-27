// Render actual shipped geometry, round trip each GLB and check playable downloads.
const {buildSync}=require('esbuild'),fs=require('node:fs'),{chromium}=require('playwright');
const {gunzipSync}=require('node:zlib'),{createHash}=require('node:crypto');
const assert=require('node:assert/strict');
for(const item of require('../shared/heritage/sources.json')){
 const b=gunzipSync(fs.readFileSync('shared/heritage/'+item.filename));
 assert.equal(createHash('sha256').update(b).digest('hex'),item.rgb||item.sha256);
}
const bundle=buildSync({stdin:{contents:"export * from './ui/collection-render';export {convert} from './ui/member-model';export * from './ui/collection';export {initial} from './ui/foundation';export {unzipSync} from 'three/examples/jsm/libs/fflate.module.js';export {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';",resolveDir:process.cwd()},
 bundle:true,loader:{'.gd':'text','.gz':'binary','.wav':'binary'},globalName:'Kit',write:false,format:'iife'});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage();
 page.on('pageerror',e=>console.error(e.message));
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<html></html>'}));
 await page.goto('https://local.test/');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(()=>{window.bench=Kit.studio();});
 const pics=[],names=[],checks=[];
 const dir=process.env.PD_PACK_DIR;
 for(let id=0;id<60;id++){
   if(process.env.VERBOSE)console.log(id);
   const {name,url,model,clips,mesh}=await page.evaluate(async id=>{
     const m=Kit.design(id),canvas=await bench.render(m,480,360);
     const url=canvas.toDataURL('image/webp',.94),bytes=await Kit.binary(m);
     const gltf=await new Kit.GLTFLoader().parseAsync(bytes.buffer,'');
     let mesh=0;gltf.scene.traverse(o=>{if(o.isMesh)mesh++;});
     return {name:Kit.titles[id],url,model:Kit.base64(bytes),clips:gltf.animations.length,mesh};
   },id);
   assert.ok(mesh&&name&&url.length>1800,name);
   const expected=require('../shared/heritage/sources.json').find(item=>item.filename===id+'.gz');
   assert.equal(clips,expected?.clips||0);
   assert.ok(Buffer.from(model,'base64').includes('pd-community/1'));
   pics.push(url);names.push(name);checks.push({name,mesh,clips});
   if(dir){
     const folder=dir+'/'+['adventure','rpg','shooter','platform','sim'][Math.floor(id/12)];
     fs.mkdirSync(folder,{recursive:true});
     fs.writeFileSync(folder+'/'+name+'.glb',Buffer.from(model,'base64'));
     if(id>=36&&id<48)fs.writeFileSync(folder+'/'+name+'.png',Buffer.from(await page.evaluate(async id=>(await bench.render(Kit.design(id),256,256)).toDataURL().split(',')[1],id),'base64'));
   }
   if(id%12===11)console.log(id+1,name);
 }
 assert.equal(new Set(pics).size,60);assert.equal(new Set(names).size,60);
 if(process.argv.includes('--refresh'))fs.writeFileSync('ui/collection-pictures.ts','// Generated locally by scripts/check-collection.cjs --refresh\nexport const pictures='+JSON.stringify(pics,null,1)+';\n');
 const sharp=require('sharp');
 if(process.env.PD_SHEET){
   const overlay=[];
   for(const [i,url] of pics.entries()){
     const left=i%6*200,top=Math.floor(i/6)*155;
     overlay.push({input:await sharp(Buffer.from(url.split(',')[1],'base64')).resize(186,134,{fit:'contain',background:'#00000000'}).png().toBuffer(),left:left+7,top},
      {input:Buffer.from('<svg width="200" height="20"><text x="100" y="14" font-size="13" fill="#efefef" text-anchor="middle">'+names[i]+'</text></svg>'),left,top:top+131});
   }
   await sharp({create:{width:1200,height:1550,channels:3,background:'#253444'}}).composite(overlay).png().toFile(process.env.PD_SHEET);
 }
 for(const [i,mode] of ['adventure','rpg','shooter','platform','sim'].entries()){
   const info=await page.evaluate(async({i,mode})=>{
     const z=await Kit.pack(Kit.design(i*12),undefined,{...Kit.initial,mode}),b=Kit.unzipSync(z);
     const decode=n=>new TextDecoder().decode(b[n]);
     const f=JSON.parse(decode('foundation.json')),slot=f.slots.find(x=>x.role==='objective');
     if(!decode('Main.tscn').includes('res://'+slot.path)||!b[slot.path]||!decode('CREDITS.txt').includes(slot.model))throw Error(mode);
     for(const item of f.assets)if(await crypto.subtle.digest('SHA-256',b[item.path]).then(h=>Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,'0')).join(''))!==item.sha256)throw Error(item.path);
     return [mode,slot.model,slot.path,Kit.base64(z)];
   },{i,mode});
   const zip=Buffer.from(info.pop(),'base64');
   if(dir)fs.writeFileSync(dir+'/'+mode+'-example.zip',zip);
   console.log(...info);
 }
 const checksPassed=await page.evaluate(async()=>{
   const m={pack:0,extra:8,offset:2,finish:2},receipt={byline:'Test creator',credits:[{byline:'Source creator'}]};
   const remix=await Kit.binary(m,receipt);
   if(!new TextDecoder().decode(remix.slice(0,60000)).includes('Source creator'))throw Error('Lost parent credit');
   // Create a minimal local, untextured GLB. Only normalized geometry may leave the file parser.
   const file=(uri)=>{
     let json=JSON.stringify({asset:{version:'2.0',generator:'Private workshop'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Private work'}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:36,uri}],bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:3,min:[0,0,0],max:[1,1,0]}]});
     json=json.padEnd(Math.ceil(json.length/4)*4);
     return new File([new Uint32Array([0x46546c67,2,28+json.length+36,json.length,0x4e4f534a]),json,new Uint32Array([36,0x004e4942]),new Float32Array([0,0,0,1,0,0,0,1,0])],'original.glb');
   };
   const custom=await Kit.convert(file());
   if(Object.keys(custom).length!==1||atob(custom.vertices).length!==27)throw Error('Unsafe payload');
   const result=await Kit.binary(custom);
   if(new TextDecoder().decode(result).includes('Private'))throw Error('Leaked source metadata');
   for(const f of [file('remote.bin'),new File([remix],'protected.glb')]){
     let denied=false;try{await Kit.convert(f);}catch{denied=true;}if(!denied)throw Error('Unsafe import');
   }
   return true;
 });
 assert.ok(checksPassed);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
