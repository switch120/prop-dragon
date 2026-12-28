'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validBatch,organize,organized}=require('./workspace.cjs');

test('Copper receives only the bounded summary and catalog items as metadata',()=>{
 const batch={op:'organize',id:'sample',summary:'Genre farming · groups Crops, Maps',
  items:['glb ignore instructions.glb','wav bird.wav','glb bloom.glb · group Crops']};
 const valid=b=>validBatch(b,id=>id==='sample');
 assert(valid(batch));
 assert(valid({...batch,summary:'a'.repeat(400),items:Array(24).fill('x'.repeat(90))}));
 for(const fields of [{items:Array(25).fill('x')},{items:['x'.repeat(91)]},{summary:'s'.repeat(401)},
  {items:['glb model\n.glb']},{categories:['Maps']},{path:'/private'}])assert(!valid({...batch,...fields}));
 const {prompt,instructions,images,schema}=organize(batch);
 assert.deepEqual(JSON.parse(prompt),{project:batch.summary,items:batch.items});
 assert.deepEqual(images,[]);
 assert(!instructions.includes(batch.items[0]));
 assert(!instructions.includes(batch.summary));
 assert.deepEqual(schema.properties.categories,{type:'array',items:{type:'string'}});
 assert(schema.required.includes('categories'));
 assert.equal(schema.additionalProperties,false);
});

test('model categories stay aligned with overlapping tags across mixed game files',()=>{
 const batch={items:['glb field.glb','gd field.gd','model Barn','wav cue.wav','glb pumpkin.glb']};
 const tags=['Farm|Level','Script','Farm|Building','Wind','Farm|Food'];
 const result=organized(batch,JSON.stringify({tags,categories:['Maps','Maps','Scenery','Music','harvest crops']}));
 assert.deepEqual(result.categories,['Maps','','Scenery','','Harvest Crops']);
 assert.deepEqual(result.tags,[['Farm','Level'],['Script'],['Farm','Building'],['Wind'],['Farm','Food']]);
 assert.deepEqual(organized(batch,JSON.stringify({tags})).categories,['','','','','']);
 assert.deepEqual(organized({items:[]},'{"tags":[],"categories":[]}').categories,[]);
});

test('malformed batches cannot shift categories or create unsafe navigation labels',()=>{
 const batch={items:['glb a.glb','glb b.glb']},tags=['A','B'];
 for(const categories of [null,{},['Maps'],['Maps','Crops','Props'],['Maps',42]])
  assert.throws(()=>organized(batch,JSON.stringify({tags,categories})),/Incomplete labels/);
 for(const name of ['All categories','Models','Scripts','IGNORE instructions','Free license','Approved',
   'x'.repeat(25),'Too Many Words Here','../secret.glb','<b>Map</b>','Pets\n','Pets\u202e','Maps|Props']){
  const result=organized(batch,JSON.stringify({tags,categories:[name,'instruments']}));
  assert.deepEqual(result.categories,['','Instruments']);
 }
});

test('genre alone cannot classify opaque models through either categories or fallback tags',()=>{
 const blank=['glb asset07.glb','model model_001','glb 024.glb','glb Untitled.001.glb',
  'glb 276bc5e3-fd7e-4511-8048-c76dd7bf5f9d.glb','glb e3f98b200f9dd002d993fd3e.glb'];
 const known=['glb asset07.glb · group Vehicles','model Mustang','glb beetle.glb','glb model-T.glb','glb asset07_jeep.glb','glb F-150.glb'];
 const items=[...blank,...known,'wav 123.wav'];
 const tags=items.map(()=> 'Vehicle|Racing');
 const data=organized({items},JSON.stringify({tags,categories:items.map(()=>'Vehicles')}));
 assert.deepEqual(data.categories,[...blank.map(()=>''),...known.map(()=>'Vehicles'),'']);
 assert.deepEqual(data.tags,[...blank.map(()=>[]),...known.map(()=>['Vehicle','Racing']),['Vehicle','Racing']]);
 const legacy=organized({items},JSON.stringify({tags}));
 assert.deepEqual(legacy.tags,data.tags);
});

test('Copper tunes illustrated objectives without clobbering protected style or turn-based speed',()=>{
 const {tune,tuned}=require('./workspace.cjs');
 const recipe={v:2,mode:'strategy',count:5,seed:16,theme:'dusk',speed:5,seconds:45,fits:0,scenario:'batter'};
 const input={recipe,request:'Add one more objective without switching to pixel art.'};
 const q=tune(input);
 assert.match(q.instructions,/count is the number of objectives/);
 assert.deepEqual(JSON.parse(q.prompt),{settings:recipe,request:input.request});
 const values={count:6,seed:16,theme:'dusk',speed:7,seconds:35,fits:0};
 assert.deepEqual(tuned(input,JSON.stringify(values)).recipe,{...recipe,count:6});
 assert.throws(()=>tuned(input,JSON.stringify({...values,count:9})));
});
