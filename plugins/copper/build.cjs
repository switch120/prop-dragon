'use strict';
// Build private local marketplaces. Only legacy builds pin a game. An absolute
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
  const shared=argv[1]==='--workspace';
  const reviews=argv.at(-1)==='--reviews';
  if(reviews)argv=argv.slice(0,-1);
  const reviewOnly=shared||argv.at(-1)==='--review-only';
  if(argv.at(-1)==='--review-only')argv=argv.slice(0,-1);
  const checks=argv.at(-2)==='--checks'?argv.at(-1):undefined;
  if(reviews&&(!shared||!checks||!fs.existsSync(join(__dirname,'../../dist/api/copper-viewer.txt'))))throw Error('Build the API and choose a Desktop profile.');
  const [out,key,project,receipt,...rest]=checks?argv.slice(0,-2):argv;
  const dest=resolve(out),args=[];
  if(shared){
    if(project||receipt||rest.length)throw Error('No project or receipt in workspace mode');
  }else{
    if(!project||rest.length||!/^[a-z][a-z0-9-]{0,23}$/.test(key))throw Error('Usage: build.cjs NEW_OUTPUT LABEL PROJECT [RECEIPT]');
    const root=fs.realpathSync(project),actualParent=fs.realpathSync(resolve(dest,'..'));
    if(actualParent===root||actualParent.startsWith(root+sep))throw Error('Choose output outside the game.');
    args.push('--project',root);
    if(receipt)args.push('--receipt',fs.realpathSync(receipt));
  }
  if(checks)args.push('--checks',fs.realpathSync(checks));
  if(reviewOnly)args.push(reviews?'--reviews':'--review-only');
  const launch=host=>shared?['--workspace',host,...args]:args;
  await configure(launch('codex'));
  const name=shared?'copper':'copper-'+key,market=shared?'prop-dragon':'prop-dragon-'+key;
  const manifest={name,author:{name:'Prop Dragon'},version:pluginVersion,description:reviews?
    'Review Desktop playthroughs, checks and model comparisons in the active game. Local decision updates require confirmation. No game edits.':shared?
    'Review Prop Dragon checks, saved comparisons and Godot asset dependencies in the active game. Read-only.':
    reviewOnly?'Read-only Godot asset and integration review for '+key+'.':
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
    const command={type:'stdio',command:process.execPath,args:[require.resolve('../../dist/api/copper-mcp.js'),...launch(host)]};
    write(plugin,'.mcp.json',{mcpServers:{[name]:command}});
    const skill=join(plugin,'skills','copper-review');
    fs.mkdirSync(skill,{recursive:true,mode:0o700});
    fs.writeFileSync(join(skill,'SKILL.md'),reviewSkill(host)+(reviews?
      '\nUse the selected finding and Desktop history. Preserve prior decisions. Offer a named open next check unless none remain. For an explicit comparison request use copper_compare_optimization and link the private viewer without reading it. After the maker requests a decision use copper_decide_check with the exact token. Only the host can confirm. Never edit files or run a game.\n':''),{mode:0o600,flag:'wx'});
    if(reviews){
      const play=join(plugin,'skills','copper-playthrough');
      fs.mkdirSync(play,{recursive:true,mode:0o700});
      fs.writeFileSync(join(play,'SKILL.md'),fs.readFileSync(join(__dirname,'PLAYTHROUGH.md')),{mode:0o600,flag:'wx'});
    }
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
}).catch(()=>{console.error('Use NEW_OUTPUT --workspace [--checks PROFILE [--reviews]] or a new directory outside the game with an existing parent, a lowercase label, a Godot project and optionally a Desktop receipt, --checks PROFILE and --review-only.');process.exitCode=1;});
