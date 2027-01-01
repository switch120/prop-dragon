const test = require('node:test');
const assert = require('node:assert/strict');
const {host,environment,completed,parseReport} = require('../host.cjs');

test('tool subprocesses only receive the explicit native environment',()=>{
  assert.deepEqual(Object.keys(environment('/home/example','/tmp')).sort(),['HOME','LANG','PATH','TMPDIR']);
});

test('Refuse unknown launch commands and comparison scripts',async()=>{
  const local=host('/tmp','/tmp','/tmp','/tmp');
  assert.equal(local.gam,undefined);
  await assert.rejects(local.compare('../render'),/Unknown tool/);
});

test('Only announce reviews seen in progress, not historical items or replies',()=>{
  const prior=new Set(['a']);
  const entry={id:'a',working:false,review:true};
  assert.equal(completed(undefined,[entry]),false);
  assert.equal(completed(prior,[{...entry,working:true}]),false);
  assert.equal(completed(prior,[{...entry,review:false}]),false);
  assert.equal(completed(prior,[{...entry,id:'b'}]),false);
  assert.equal(completed(prior,[entry]),true);
});

test('Copper only accepts fixed controls or a bounded image in unlocked Studio',()=>{
  const {permits}=require('../host.cjs');
  const accept=(cmd,arg,page='studio',online=true,active=true)=>permits(page,'boot','studio',online,cmd,arg,active);
  const image=Buffer.alloc(33);
  image.write('89504e470d0a1a0a0000000d49484452',0,'hex');
  image.writeUInt32BE(1920,16);image.writeUInt32BE(1080,20);
  for(const [cmd,arg] of [...['still','idle','float','pause','resume'].map(x=>['companion',x]),['readPaste',new Uint8Array(image)]]){
    assert(accept(cmd,arg));
    assert(!accept(cmd,arg,'boot'));
    assert(!accept(cmd,arg,'studio',false));
    assert(!accept(cmd,arg,'studio',true,false));
  }
  assert(accept('companion','dock','studio',false));
  for(const arg of [null,'capture','clipboard','../other.webp',{action:'float'}])assert(!accept('companion',arg));
  for(const arg of [null,{},'/tmp/p.png',Buffer.alloc(32),Buffer.alloc(7*1024*1024)])assert(!accept('readPaste',arg));
  image.writeUInt32BE(0,16);assert(!accept('readPaste',image));
  image.writeUInt32BE(8000,16);image.writeUInt32BE(8000,20);assert(!accept('readPaste',image));
});

test('Reject incomplete, mismatched or nonpositive timing data',()=>{
  const row={backend:'Native CPU',median:2,samples:[2,1,3]};
  const report={tool:'Godot',unit:'ms',runs:3,results:[row,{...row,backend:'Native GPU'}]};
  const read=value=>parseReport(JSON.stringify(value),'Godot');
  assert.deepEqual(read(report),report);
  assert.equal(read({...report,results:[row]}).results.length,1);
  for(const bad of [{tool:'Blender'},{runs:2},{unit:'s'},{results:[]},{results:[row,{...row,median:0}]},
      {results:[row,{...row,samples:[1,0,2]}]}]) assert.throws(()=>read({...report,...bad}));
});

test('desktop actions are bound to exact pages, service state and allowed arguments',()=>{
  const {permits}=require('../host.cjs');
  const boot='file:///app/index.html',studio='http://127.0.0.1:19150/';
  const allow=(page,action,arg,online=true)=>permits(page,boot,studio,online,action,arg,true);
  const id='7cc5cc64-a7ff-46fe-b2e3-295eab81d738';
  for(const [action,arg] of [['status'],['signOut'],['member'],['consent',true],['manage',{id,status:'active'}],
    ['members'],['members','page_03'],['manage',{id,plan:'Community'}],['compare','Godot'],['stop'],['add'],
    ['usage'],['testRefill',{pool:'agent',revision:'0',cents:350}],['generation'],['saveGeneration',{privateOnly:false,revision:id}]]){
    assert.ok(allow(studio,action,arg));
    assert.ok(!permits(studio,boot,studio,true,action,arg,false));
    assert.ok(!permits(studio,boot,studio,true,action,arg));
    assert.ok(!allow(boot,action,arg));
  }
  assert.ok(!permits(studio,boot,studio,false,'recover',undefined,false));
  assert.ok(!allow(studio,'manage',{id,role:'global-admin'}));
  assert.ok(!allow(studio,'manage',{id,plan:'Creator',role:'global-admin'}));
  assert.ok(!allow(studio,'manage',{id:'../me',plan:'Creator'}));
  assert.ok(!allow(studio,'members','?cursor='));
  assert.ok(!allow(studio,'consent','yes'));
  assert.ok(allow(boot,'cancel'));
  assert.ok(allow(boot,'start',true,false));
  assert.ok(allow(boot,'resume',undefined,false));
  assert.ok(!allow(studio,'resume'));
  assert.ok(!allow(boot,'start','yes'));
  assert.ok(!allow(studio,'remember','yes'));
  assert.ok(allow(studio,'remember',false));
  const profile={displayName:'Alex',studioName:'',notifyReviews:true};
  assert.ok(allow(studio,'saveProfile',profile));
  assert.ok(!allow(studio,'saveProfile',{...profile,role:'global-admin'}));
  assert.ok(!allow(boot,'saveProfile',profile));
  const setting={privateOnly:true,revision:'0'};
  assert.ok(allow(studio,'saveGeneration',setting,false));
  assert.ok(allow(studio,'generation',undefined,false));
  assert.ok(!allow(studio,'generation',setting));
  assert.ok(!allow(studio,'testRefill',{pool:'agent',revision:'0',cents:1,id}));
  assert.ok(!allow(studio,'usage',{id,plan:'Studio'}));
  assert.ok(!allow(studio,'usage',undefined,false));
  assert.ok(!allow(studio+'other','saveGeneration',setting));
  for(const bad of [undefined,null,[],false,{...setting,privateOnly:'true'},{...setting,revision:0},
      {...setting,revision:id.toUpperCase()},{...setting,revision:'../me'},{...setting,reuseEnabled:true},
      {...setting,asset:'file'},{...setting,marketingOptIn:true},Object.create(setting)])
    assert.ok(!allow(studio,'saveGeneration',bad));
  assert.ok(!allow(boot,'render'));
  assert.ok(!allow(studio,'start'));
  for(const action of ['status','render','export','stop','add']){
    assert.ok(allow(studio,action));
    assert.ok(!allow(studio,action,'/private/file'));
    assert.ok(!allow(studio+'api/',action));
    assert.ok(!allow('https://example.org/',action));
  }
  assert.ok(allow(studio,'compare','Blender') && allow(studio,'compare','Godot'));
  assert.ok(!allow(studio,'compare','../other'));
  assert.ok(!allow(studio,'compare','Blender',false));
  assert.ok(!allow(studio,'add',undefined,false));
  assert.ok(!allow(studio,'recover'));
  assert.ok(allow(studio,'recover',undefined,false));
});

test('sound references are allowlisted and approved media never forwards local credentials',()=>{
  const {sourceLink,previewHeaders}=require('../host.cjs');
  for(const panel of ['plans','plans-annual','cloud-metrics','beta-invites']){
    const link='https://propdragon.app/studio#'+panel;
    assert.ok(sourceLink(link));
    assert.ok(!sourceLink(link.replace('propdragon.app','propdragon.aethercode.com')));
    assert.ok(!sourceLink(link+'?next=other'));
    assert.ok(!sourceLink(link.replace('.app/', '.app.example/')));
  }
  assert.ok(sourceLink('https://docs.openverse.org/terms_of_service'));
  assert.ok(sourceLink('https://freesound.org/people/some%20author/sounds/795/'));
  for(const url of ['file:///tmp/x','https://freesound.org.evil.com/people/a/sounds/7/',
    'https://freesound.org/people/%2F/sounds/7/','https://freesound.org/people/../sounds/7/'])assert.ok(!sourceLink(url));
  const d={url:'https://cdn.freesound.org/previews/1/1234_321-hq.mp3',method:'GET',resourceType:'media',
    requestHeaders:{Range:'bytes=0-',Cookie:'test','X-Desktop-Session':'test',Authorization:'test'}};
  assert.deepEqual(previewHeaders(d),{Range:'bytes=0-'});
  for(const x of [{url:d.url+'?test'},{url:d.url.replace('/1/','/2/')},{method:'POST'},{resourceType:'script'}])
    assert.equal(previewHeaders({...d,...x}),undefined);
});

test('only allow the fixed Meshy public client with PKCE in the system browser',()=>{
  const {sourceLink}=require('../host.cjs');
  const {client_id,redirect_uris:[redirect_uri]}=require('../../preview/meshy-client.json');
  const url=new URL('https://www.meshy.ai/oauth/authorize');
  url.search=new URLSearchParams({client_id,redirect_uri,resource:'https://mcp.meshy.ai/mcp',state:'a'.repeat(43),code_challenge:'b'.repeat(43),code_challenge_method:'S256',response_type:'code'}).toString();
  assert.equal(sourceLink(url.href),true);
  assert.equal(sourceLink(url.href+'&state=x'),false);
  url.searchParams.set('redirect_uri','https://example.com');
  assert.equal(sourceLink(url.href),false);
});

test('new sign-ins are temporary by default and explain the shared Mac choice',()=>{
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
  const checkbox=html.match(/<input type="checkbox"[^>]*>/)[0];
  assert.doesNotMatch(checkbox,/\bchecked\b/);
  assert.match(checkbox,/aria-describedby="shared-mac"/);
  assert.match(html,/id="shared-mac".*anyone using this Mac login/);
});

test('only known work categories can reach a native sign-out confirmation',()=>{
  const {permits,exitPrompt}=require('../host.cjs');
  for(const command of ['signOut','stop']){
    const ok=(v,active=true,online=true)=>permits('studio','boot','studio',online,command,v,active);
    assert(ok([]));assert(ok(undefined));assert(ok(['message','sound','waiting']));
    assert.equal(ok(['model'],true,false),command==='signOut');
    assert(!ok(['model'],false));
    for(const v of [null,'model',{},['toString'],['__proto__'],['profile','profile'],['arbitrary text'],[null],Array(2)])assert(!ok(v));
    assert(!permits('boot','boot','studio',true,command,[],true));
    assert(!permits('studio','boot','studio',true,'member',[],true));
  }
  assert.match(exitPrompt().detail,/could not be checked/);
  assert.match(exitPrompt([]).detail,/No pending edits detected/);
  assert.equal(exitPrompt([]).back,'Cancel');
  const mixed=exitPrompt(['recording','message','profile']);
  assert.equal(mixed.back,'Review work');
  assert.match(mixed.detail,/recording is in progress.*unsent Copper message.*account changes.*review history will be preserved/s);
  assert.match(exitPrompt(['waiting']).detail,/saved on this Mac and waiting/);
  assert.match(exitPrompt(['model']).detail,/not safely saved/);
});
