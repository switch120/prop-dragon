const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const ts=require('typescript');
const {cleanTags,labelInput}=require('../dist/api/library');
const {localTags}=require('../dist/api/discovery');
const logic={};
new Function('exports','require',ts.transpileModule(readFileSync(join(__dirname,'../ui/findings.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(logic,path=>require(path.endsWith('/finding-queue')?'../dist/api/finding-queue':'../dist/api/asset-checks'));
const a={kind:'model',path:'worlds/valley.glb',id:'a',name:'Valley',version:'1',uses:[],aliases:[],bytes:20,
  facts:{triangles:501000,instances:2,bones:0,textures:1,clips:[]}};
test('model metadata drives tags and AI cannot claim technical or licensing status',()=>{
  assert.deepEqual(localTags(a),['Map','No rig','Static','Textured','Unlinked']);
  assert.deepEqual(cleanTags('Map|Free|Rigged|Linked|prop|Prop','model'),['Map','Prop']);
  assert.deepEqual(cleanTags('Map|ambient|<script>','sound'),['Ambient']);
  assert.equal(labelInput({...a,path:'private/parent/studies/assets/source.glb'}),'model studies/assets/source.glb');
});
test('review order, manual priority, reopened changes and sample exclusion',()=>{
  const list=logic.findings([a],{});
  assert.equal(list.length,2);
  const high=list[0];
  assert.equal(high.priority,'High');assert.equal(high.hits,2);
  const choices={[high.key]:{priority:'Low',ack:high.stamp}};
  const next=logic.findings([a],choices);
  assert.equal(next[1].priority,'Low');assert.equal(next[1].ack,true);
  assert.equal(logic.findings([{...a,version:'2'}],choices)[1].ack,false);
  assert.deepEqual(logic.findings([a],{},true),[]);
});
test('possible procedural overlaps need both a similar name and shared use',()=>{
  const gen={...a,id:'b',kind:'procedural',uses:['world.gd'],name:'Valley Terrain'};
  assert.ok(!logic.findings([a,gen],{}).some(f=>f.key==='a-paths'));
  assert.ok(logic.findings([{...a,uses:['world.gd']},gen],{}).some(f=>f.key==='a-paths'));
});
test('the Checks badge counts open Critical and High findings including manual changes and reopened files',()=>{
  const empty={...a,id:'empty',bytes:0,facts:undefined};
  const items=logic.findings([a,empty],{});
  assert.deepEqual(items.map(i=>i.priority),['Critical','High','Medium']);
  assert.equal(logic.urgentCount(items),2);
  const choices={
    [items[0].key]:{ack:items[0].stamp},
    [items[1].key]:{priority:'Low'},
    [items[2].key]:{priority:'Critical'}
  };
  assert.equal(logic.urgentCount(logic.findings([a,empty],choices)),1);
  assert.equal(logic.urgentCount(logic.findings([a,{...empty,version:'2'}],choices)),2);
  assert.equal(logic.urgentCount(logic.findings([a,empty],{},true)),0);
  for(const kind of ['sound','scene'])assert.equal(logic.findings([{...empty,kind}],{})[0].priority,'Critical');
});
