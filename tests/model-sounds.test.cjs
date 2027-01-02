const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const {readFileSync}=require('node:fs');
function load(name){
  const source=readFileSync('ui/'+name+'.ts','utf8');
  const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const api={};
  new Function('exports','require',js.outputText)(api,id=>{
    assert.equal(id,'./asset-privacy');
    return load('asset-privacy');
  });
  return api;
}
const api=load('model-sounds.data');
const {projectTakes,soundLink,linkExists,soundLinks,sharedReferences}=api;

const cue={title:'Footstep',cue:{id:'step',path:'fx/step.wav',version:'1',uses:['actor.tscn','other.gd'],
  credit:{warning:'Check source',sources:[{title:'Footstep',creator:'Example'}]}}};
const take={id:'step',title:'Edited take',kind:'sound',notes:'',updated:42,filename:'take.wav',blob:new Blob(),
  meta:{source:'Import',sha256:'test digest',duration:1.4,tags:['Import']}};

test('Studio lists private takes separately from links and other asset kinds',()=>{
  const [s,...other]=projectTakes([take,{...take,kind:'rig'},{...take,modelId:'actor'},{...take,blob:undefined}]);
  assert.deepEqual(other,[]);
  assert.equal(s.file.name,'take.wav');
  assert.equal(s.savedId,'step');
  assert.equal(s.storage,'This device only');
  assert.equal(s.origin,'Import');
  assert.equal(s.savedHash,take.meta.sha256);
  assert.equal(s.duration,1.4);
  assert.throws(()=>soundLink('actor',{title:'unsaved file'},''),/Save this sound/);
  assert.throws(()=>soundLink('',s,''),/Choose a model/);
});
test('A link keeps cue attribution and context without copying the recording',()=>{
  const linked={...soundLink('actor',cue,'  Walk · left foot '),id:'link'};
  assert.equal(linked.notes,'Walk · left foot');
  assert.equal(linked.meta.version,'1');
  assert.deepEqual(linked.meta.credit,cue.cue.credit);
  assert.equal('blob' in linked,false);
  assert.equal(linkExists([linked],'actor',cue,'walk · LEFT foot'),true);
  assert.equal(linkExists([linked],'actor',cue,linked.notes,linked.id),false);
  assert.equal(linkExists([linked],'actor',cue,'Walk · right foot'),false);
  assert.equal(linkExists([linked],'other',cue,linked.notes),false);
});
test('Saved references cannot resolve to same-ID game cues and replaced files are flagged',()=>{
  const [s]=projectTakes([take]);
  const a={...soundLink('actor',s,''),id:'a'},b={...soundLink('actor',cue,''),id:'b'};
  assert.equal(linkExists([a],'actor',cue,''),false);
  assert.equal(linkExists([b],'actor',s,''),false);
  const replaced={...cue,cue:{...cue.cue,version:'2'}};
  const items=[take,a,b,soundLink('other',cue,'')];
  const rows=soundLinks(items,'actor',[replaced,s]);
  assert.equal(rows.length,2);
  assert.equal(rows[0].sound,s);
  assert.equal(rows[0].changed,false);
  assert.equal(rows[1].sound,replaced);
  assert.equal(rows[1].changed,true);
  assert.equal(soundLinks(items,'actor',[cue])[0].sound,undefined);
});
test('Shared files suggest a relationship without fabricating a model attachment',()=>{
  const model={uses:['actor.tscn']};
  const [s]=projectTakes([take]);
  const sounds=[s,cue,{...cue,cue:{id:'other',uses:['only.gd']}}];
  assert.deepEqual(sharedReferences(model,sounds,[]),[{sound:cue,refs:['actor.tscn']}]);
  assert.deepEqual(sharedReferences(model,sounds,[soundLink('actor',cue,'')]),[]);
  assert.deepEqual(soundLinks([take],'actor',sounds),[]);
});
test('a project sound can have independent action, rig and timed links',()=>{
  const context={action:'step',joint:'root'};
  const link={...soundLink('actor',cue,'',context),id:'general'};
  assert.deepEqual(link.meta.context,context);
  assert.equal(linkExists([link],'actor',cue,'',undefined,context),true);
  assert.equal(linkExists([link],'actor',cue,'',undefined,{...context,joint:'foot'}),false);
  assert.equal(linkExists([link],'actor',cue,''),false);
  assert.equal(linkExists([{...link,meta:{...link.meta,point:{}}}],'actor',cue,'',undefined,context),false);
});

test('preview frames use an explicit source rate and count from zero',()=>{
  assert.equal(api.frameSeconds(6,24),.25);
  assert.equal(api.frameSeconds(0,30),0);
  assert.equal(api.frameSeconds(10,29.97),10/29.97);
  for(const args of [[6],[6,0],[null,24],[1,-1],[3,Infinity],[1.5,25],[-1,25]])
    assert(Number.isNaN(api.frameSeconds(...args)));
});
