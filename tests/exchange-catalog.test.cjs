'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const bundle=buildSync({stdin:{contents:`
  export * from './ui/exchange-catalog';
  export {games} from './ui/community-games';
  export {titles} from './ui/collection';
  export {kitAssets,valid,initial} from './ui/foundation';
  export {generate} from './ui/foundation-godot';
  export {starterFile} from './ui/foundation-art';
`,resolveDir:process.cwd()},loader:{'.webp':'binary','.gd':'text','.gz':'binary','.wav':'binary'},
  bundle:true,platform:'node',target:'node22',write:false,format:'cjs'});
const lib={};
const Reader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(bytes=>{this.result=bytes;this.onloadend();});}};
new Function('module','FileReader',bundle.outputFiles[0].text)(lib,Reader);
const {modelFoundation,matchingGameAssets,games,titles,kitAssets,valid,initial,generate,starterFile}=lib.exports;
const starters=['adventure','rpg','shooter','platform','sim'];

test('each model selects its advertised genre and supports every starter override',()=>{
  assert.equal(titles.length,60);
  for(const [pack,title] of titles.entries()){
    const {options,selected}=modelFoundation(pack);
    assert.deepEqual(options.map(r=>r.mode),starters);
    assert.equal(selected,options[Math.floor(pack/12)],title);
    for(const mode of starters){
      assert.deepEqual(modelFoundation(pack,undefined,mode).selected,{...initial,mode},title);
    }
  }
});

test('project copies keep the exact recipe, including illustrated scenarios, after switching away and back',()=>{
  for(const original of [...games.map(g=>g.recipe),{...initial,v:1}]){
    const project=Object.freeze({...original,seed:782,count:7});
    const {options,selected}=modelFoundation(24,project);
    assert.equal(selected,project);
    assert.equal(options.filter(r=>r.mode===project.mode).length,1);
    assert.ok(options.every(valid));
    assert.deepEqual(options.map(r=>r.mode),[...new Set([...starters,project.mode])]);
    for(const mode of starters){
      const choice=modelFoundation(24,project,mode);
      assert.deepEqual(choice.selected,mode===project.mode?project:{...initial,mode});
    }
    assert.equal(modelFoundation(24,project,project.mode).selected,project);
  }
});

test('catalog searches link each playable game to its own parts and respect the genre filter',()=>{
  assert.deepEqual(matchingGameAssets('  ',''),[]);
  assert.deepEqual(matchingGameAssets('Sentry','adventure'),[]);
  for(const game of games){
    const hits=matchingGameAssets(game.title,'');
    assert.deepEqual(hits.map(hit=>hit.part),kitAssets(game.recipe));
    for(const {part} of hits){
      const byName=matchingGameAssets(part.model,game.recipe.mode);
      assert.ok(byName.some(hit=>hit.game===game&&hit.part===part),part.model);
    }
  }
});

test('game search downloads have the same bytes and credit IDs as the Godot files',async()=>{
  for(const [term,title,path] of [[' SENTRY ','Umbra Station','assets/objective.glb'],['jellyfish','Midnight Trench','assets/scenery.png']]){
    const hits=matchingGameAssets(term,'');
    assert.equal(hits.length,1);
    const [{game,part,format}]=hits;
    assert.equal(game.title,title);
    assert.equal(part.path,path);
    assert.equal(format,path.slice(-3).toUpperCase());
    const files=await generate(game.recipe,title);
    assert.deepEqual(await starterFile(part.recipe,part.path),files[path]);
    assert.ok(Buffer.from(files['CREDITS.txt']).toString().includes('Prop Dragon · '+part.id));
    if(format==='PNG'){
      const readme=Buffer.from(files['README.txt']).toString();
      assert.match(readme,/original PNG.*pixel dimensions/);
      assert.match(readme,/centered pivot.*scenery\.png/);
    }
  }
});

test('illustrated second-stage props are distinct and reusable in Community and in Godot',async()=>{
  const ids=new Set(),illustrations=new Set();
  for(const {title,recipe} of games){
    const slots=kitAssets(recipe);
    if(recipe.mode==='depth'){
      const files=await generate(recipe,title);
      assert.equal(slots.length,6);
      const controller=Buffer.from(files['controller.gd']).toString();
      for(const part of slots){
        assert(matchingGameAssets(part.model,'depth').some(hit=>hit.part.id===part.id));
        assert.deepEqual(await starterFile(recipe,part.path),files[part.path]);
        assert(controller.includes('res://'+part.path));
      }
      continue;
    }
    if(!slots.some(s=>s.path==='assets/pilot.png'))continue;
    const part=slots.find(s=>s.path==='assets/detail.svg');
    assert(part,title);
    assert.match(part.id,/^pd-v3-[a-z]+-detail$/);
    assert(matchingGameAssets(part.model,recipe.mode).some(hit=>hit.part.id===part.id));
    const bytes=await starterFile(recipe,part.path),svg=Buffer.from(bytes).toString();
    assert.match(svg,/<svg [^>]*width="256" height="256" viewBox="0 0 256 256"/);
    assert.doesNotMatch(svg,/href=|<image|<script|<foreignObject|on\w+=/i);
    const zip=await generate(recipe,title);
    assert.deepEqual(zip[part.path],bytes);
    const manifest=JSON.parse(Buffer.from(zip['foundation.json']));
    assert.equal(manifest.assets.find(a=>a.path===part.path)?.source.id,part.id);
    assert.match(Buffer.from(zip['controller.gd']).toString(),/preload\("res:\/\/assets\/detail\.svg"\)/);
    assert(!kitAssets({...recipe,v:2}).some(s=>s.path===part.path));
    assert(!Object.hasOwn(await generate({...recipe,v:2},title),part.path));
    ids.add(part.id);illustrations.add(svg);
  }
  assert.equal(ids.size,7);assert.equal(illustrations.size,7);
});
