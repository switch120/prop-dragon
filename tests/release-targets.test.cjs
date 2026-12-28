const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {buildSync}=require('esbuild');
const {scan}=require('../dist/api/scan');
const {destinations,releaseContext,releaseHint,releaseWarnings,parsePlatforms,suggestedTargets,releaseFileLimit}=require('../dist/api/release-targets');
const {validWorkspace}=require('../infra/starter/workspace.cjs');

test('old briefs, new choices and custom destinations fit the existing project format',()=>{
  assert.deepEqual(parsePlatforms('PC and iPad').targets,['Desktop','iPad']);
  assert.deepEqual(parsePlatforms('web, Steam, tvOS, Web, Quest 3'),{targets:['Web','Steam','Apple TV'],other:'Quest 3',tbd:false});
  const valid=platform=>validWorkspace({op:'saveProject',key:'workshop',rev:'',data:{name:'Test',platform,description:'',genre:'',directions:''}});
  assert.ok(valid([...destinations,'x'.repeat(60)].join(', ')));
  assert.ok(!valid('x'.repeat(161)));
  assert.ok(!valid('Web\nSteam'));
  assert.ok(valid('PC and iPad'));
});

test('Godot Linux/X11 is one platform in old briefs and local hints',()=>{
  assert.deepEqual(parsePlatforms('Linux/X11, Quest Legacy'),{targets:['Linux'],other:'Quest Legacy',tbd:false});
  assert.deepEqual(parsePlatforms('Windows/Linux/X11 and macOS').targets,['Windows','Linux','macOS']);
  assert.deepEqual(suggestedTargets(releaseHint('README.md','Targets: Linux/X11 and Web')),['Web','Linux']);
  assert.equal(parsePlatforms('Custom X11/Experimental').other,'Custom X11/Experimental');
});

test('explicit and undecided targets take precedence over local suggestions',()=>{
  const hints=releaseHint('AGENTS.md','**Target platforms:** iPad and Apple TV');
  assert.match(releaseContext('',hints).summary,/unconfirmed.*iPad, Apple TV/);
  assert.equal(releaseContext('Web, Steam',hints).summary,'Release targets · Web, Steam');
  assert.deepEqual(releaseContext('TBD',hints),{summary:'Release targets · TBD',organization:''});
  assert.equal(releaseContext('Quest, Web',hints).organization,'Release targets · Web');
  assert.equal(releaseContext('Quest',hints).summary,'Release targets · Quest');
  assert.equal(releaseContext('').summary,'Release targets · TBD');
  assert.match(releaseWarnings(['Web','Steam'])[0],/Steam services/);
  assert.match(releaseWarnings(['iPad','Apple TV'])[0],/controller/);
  assert.match(releaseWarnings(['Android','Windows'])[0],/touch/);
  assert.deepEqual(releaseWarnings(['Steam','Windows','Linux']),[]);
});

test('only explicit statements and actual export sections yield suggestions',()=>{
  assert.deepEqual(releaseHint('README.md','Test with Steam.\nDo not release on Web.\nBuild tools for Windows.\nPlatform: Android is unsupported.'),[]);
  assert.deepEqual(releaseHint('docs/README.md','Targets: Steam'),[]);
  assert.deepEqual(releaseHint('export_presets.cfg','[preset.0.options]\nplatform="Web"\n[preset.1]\nplatform="iOS"')[0].targets,['iOS']);
  assert.deepEqual(releaseHint('README.md','We plan to release on Steam, Web and iPadOS.')[0].targets,['Steam','Web','iPad']);
});

test('native, selected folders and watched Web roots agree without collecting note bodies',async t=>{
  const root=await fs.realpath(await fs.mkdtemp(join(tmpdir(),'pd-release-')));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const files={
    'project.godot':'[application]\nconfig/name="Grain"\nconfig/description="A game for Android"\nconfig/features=PackedStringArray("4.7", "Mobile")',
    'export_presets.cfg':'[preset.0]\nname="Steam release"\nplatform="Windows Desktop"\n[preset.0.options]\nprivate="PRIVATE CANARY"\n[preset.1]\nplatform="iOS"\nname="iPad"',
    'AGENTS.md':'Launch on Apple TV.\nPRIVATE CANARY',
    'README.md':'Release targets: Web, Steam\nPRIVATE CANARY',
    'README.txt':'Platforms: macOS\n'+'x'.repeat(releaseFileLimit),
    'private.md':'Platforms: Linux',
    'docs/README.md':'Targets: Console'
  };
  await fs.mkdir(join(root,'docs'));
  for(const [path,text] of Object.entries(files))await fs.writeFile(join(root,path),text);
  await fs.symlink('private.md',join(root,'AGENT.md'));
  const native=await scan(root);
  const expected=['Web','Steam','Windows','iPad','Android','Apple TV'];
  assert.deepEqual(suggestedTargets(native.game.releaseHints),expected);
  assert.deepEqual(native.catalog,[]);
  assert.doesNotMatch(JSON.stringify(native),/PRIVATE CANARY/);
  const mod={exports:{}};
  const js=buildSync({entryPoints:['ui/browser-library.ts'],bundle:true,platform:'node',format:'cjs',write:false});
  new Function('module','document',js.outputFiles[0].text)(mod,{getElementById:()=>null});
  const {inspectGame,gameFiles}=mod.exports;
  const dir={name:'Grain',async *values(){
    for(const [name,body] of Object.entries(files))yield {name,kind:'file',getFile:async()=>new File([body],name)};
  }};
  const folder=await gameFiles(dir);
  assert.ok(!folder.some(f=>f.name.includes('/')||f.name==='private.md'));
  const web=await inspectGame(folder);
  assert.deepEqual(suggestedTargets(web.game.releaseHints),expected);
  assert.deepEqual(web.catalog,[]);
  assert.doesNotMatch(JSON.stringify(web),/PRIVATE CANARY/);
  await fs.writeFile(join(root,'AGENTS.md'),'Use an Apple TV for testing.');
  assert.ok(!suggestedTargets((await scan(root)).game.releaseHints).includes('Apple TV'));
});
