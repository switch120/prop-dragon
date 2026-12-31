'use strict';
// Build private, project-bound marketplaces outside the game. An absolute
// launch command survives host caching and never resolves code from the game.
const fs=require('node:fs');
const {join,resolve,sep}=require('node:path');
const {configure,pluginVersion}=require('../../dist/api/copper-mcp.js');

const hostGuidance={
  codex:'Use one grouped read-only shell call for file locations and relevant scene and controller lines. Stop once answered. Avoid a second inventory or a separate tool search.',
  claude:'Aim for seven tool operations. For an unresolved dependency, call copper_review_assets directly if visible. Use verification.files to Read by offset and limit. Skip Glob on known paths and combine remaining lookups into one Grep with context.'
};
function reviewSkill(host){
  const template=fs.readFileSync(join(__dirname,'SKILL.md'),'utf8');
  return template.replace('<!-- host-guidance -->',hostGuidance[host]);
}

async function build(argv){
  const reviewOnly=argv.at(-1)==='--review-only';
  const [out,key,project,receipt,...rest]=reviewOnly?argv.slice(0,-1):argv;
  if(!project||rest.length||!/^[a-z][a-z0-9-]{0,23}$/.test(key))throw Error('Usage: build.cjs NEW_OUTPUT LABEL PROJECT [RECEIPT]');
  const root=fs.realpathSync(project),dest=resolve(out);
  const actualParent=fs.realpathSync(resolve(dest,'..'));
  if(actualParent===root||actualParent.startsWith(root+sep))throw Error('Choose output outside the game.');
  const args=['--project',root];
  if(receipt)args.push('--receipt',fs.realpathSync(receipt));
  if(reviewOnly)args.push('--review-only');
  await configure(args);
  const name='copper-'+key,market='prop-dragon-'+key;
  const command={type:'stdio',command:process.execPath,args:[require.resolve('../../dist/api/copper-mcp.js'),...args]};
  const manifest={name,author:{name:'Prop Dragon'},version:pluginVersion,description:reviewOnly?
    'Read-only Godot asset and integration review for '+key+'.':
    'Review Godot assets and request an import from My Creations for '+key+' in Prop Dragon Desktop.'};
  fs.mkdirSync(dest,{mode:0o700});
  for(const host of ['codex','claude']){
    const folder=join(dest,host),plugin=join(folder,'plugins',name);
    const write=(dir,path,value)=>{
      const file=join(dir,path);
      fs.mkdirSync(resolve(file,'..'),{recursive:true,mode:0o700});
      fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});
    };
    const source='./plugins/'+name;
    const codex=host==='codex';
    if(codex){
      write(folder,'.agents/plugins/marketplace.json',{name:market,plugins:[{name,source:{source:'local',path:source},
        policy:{installation:'AVAILABLE',authentication:'ON_INSTALL'},category:'Developer Tools'}]});
      write(plugin,'.codex-plugin/plugin.json',{...manifest,skills:'./skills/',mcpServers:'./.mcp.json'});
    }else{
      write(folder,'.claude-plugin/marketplace.json',{name:market,metadata:{description:manifest.description},owner:{name:'Prop Dragon'},plugins:[{name,source}]});
      write(plugin,'.claude-plugin/plugin.json',{...manifest,network:{hosts:[]}});
    }
    write(plugin,'.mcp.json',{mcpServers:{[name]:command}});
    const skill=join(plugin,'skills','copper-review');
    fs.mkdirSync(skill,{recursive:true,mode:0o700});
    fs.writeFileSync(join(skill,'SKILL.md'),reviewSkill(host),{mode:0o600,flag:'wx'});
    if(reviewOnly)continue;
    const importSkill=join(plugin,'skills','copper-import');
    fs.mkdirSync(importSkill,{recursive:true,mode:0o700});
    fs.writeFileSync(join(importSkill,'SKILL.md'),fs.readFileSync(join(__dirname,'IMPORT.md')),{mode:0o600,flag:'wx'});
  }
  return {dest,name,market};
}
module.exports=build;
if(require.main===module)build(process.argv.slice(2)).then(({dest,name,market})=>{
  console.log('Private local marketplaces built in',dest,'for',name+'@'+market);
}).catch(()=>{console.error('Use a new directory outside the game with an existing parent, a lowercase label, a Godot project and optionally a Desktop receipt.');process.exitCode=1;});
