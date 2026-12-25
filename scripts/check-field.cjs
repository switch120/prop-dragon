// Assemble the same project sources used by the clients. Only use in a private temporary directory.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const result=require('esbuild').buildSync({entryPoints:[path.resolve(__dirname,'../ui/field-scenes.ts')],bundle:true,
 loader:{'.gd':'text'},platform:'node',format:'cjs',write:false});
const exportsForTests={};
new Function('module',result.outputFiles[0].text)(exportsForTests);
const {scenes,projectFiles}=exportsForTests.exports;
const [out,grove,zed]=process.argv.slice(2);
for(const scene of scenes){
 const base=path.join(out,scene.key);
 fs.mkdirSync(path.join(base,'assets'),{recursive:true});
 for(const [name,value] of Object.entries(projectFiles(scene)))fs.writeFileSync(path.join(base,name),value);
 for(const asset of scene.assets){
  const bytes=fs.readFileSync(path.join(asset.game==='Broadcast Zed'?zed:grove,asset.file));
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==asset.version)throw Error('Asset mismatch');
  fs.writeFileSync(path.join(base,'assets',asset.original),bytes);
 }
}
