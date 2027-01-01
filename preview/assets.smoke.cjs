// Offline signed-in web fixture. All provider, identity and cloud traffic is intercepted.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {buildSync}=require('esbuild');
const output=buildSync({entryPoints:['ui/asset-transfer.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
const mod={exports:{}};
new Function('module','exports',output)(mod,mod.exports);
const {packStudio,unpackStudio}=mod.exports;
const hash=b=>createHash('sha256').update(b).digest('base64url');
async function run(){
  const origin='https://propdragon.app',html=readFileSync('dist/pilot/index.html','utf8');
  const {pilot}=JSON.parse(html.match(/id="pd-workshop">(.+?)<\/script>/)[1]);
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1340,height:850}});
  page.setDefaultTimeout(9000);
  const errors=[],ops=[],google=[],files=[],store=new Map();
  let version=1,writing;
  const catalog=()=>({version:String(version),projects:[{id:'test',name:'Workshop',files}],usage:{stored:0,download:0},limits:{storage:268435456,download:1073741824}});
  async function add(file){
    const bytes=Buffer.from(await file.arrayBuffer());
    const id=String(++version);
    store.set(id,bytes);files.push({id,name:file.name,created:Date.now(),done:true,sha:hash(bytes),size:bytes.length});
  }
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=page.locator('dialog.cloud-panel[open]');
  const row=name=>panel.locator('.cloud-entry').filter({hasText:name});
  const joint={name:'Shoulder',parent:-1,x:.4,y:.4};
  const rig=packStudio({kind:'rig',title:'Fox',notes:'Check the elbow',meta:{body:'Biped',joints:[joint]}});
  const animation=packStudio({kind:'animation',title:'Stretch',notes:'Raise arm',meta:{duration:1,tracks:[
    {index:0,bone:'Arm',axis:'x',gain:1,poses:[{time:0,pivot:joint,tip:{x:.5,y:.4}},{time:1,pivot:joint,tip:{x:.4,y:.5}}]}]}});
  // Standard silent PCM fixture, no microphone or live Drive data.
  const silence=Buffer.from('524946462400000057415645666d74201000000001000100401f0000803e0000020010006461746100000000','hex');
  const wav=Buffer.concat([silence,Buffer.alloc(1600)]);
  wav.writeUInt32LE(wav.length-8,4);wav.writeUInt32LE(1600,40);
  const sound=new File([wav],'Silence.wav',{type:'audio/wav'});
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.addInitScript(()=>{
      sessionStorage.setItem('pilot',JSON.stringify({state:'test',verifier:'verifier',studio:true}));
      window.open=()=>({location:{replace(){}},close(){}});
    });
    const driveFiles=[{id:'silent',name:sound.name,mimeType:sound.type,size:String(sound.size),modifiedTime:new Date().toISOString()}];
    await page.route('**/*',async route=>{
      const r=route.request(),url=new URL(r.url());
      const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'Authorization,Content-Type','access-control-allow-methods':'GET,POST,OPTIONS'};
      const send=json=>route.fulfill({json,headers});
      if(url.origin===origin)return route.fulfill({body:html,contentType:'text/html'});
      if(r.method()==='OPTIONS')return send({});
      if(url.href===pilot.domain+'/oauth2/token')return send({id_token:'fixture',expires_in:3600});
      if(url.href===pilot.starter+'/starter')return send({memberId:'owner',folders:true,hasModel:true,plan:'Community',usage:{agent:{},render:{},bonus:{}}});
      if(url.href===pilot.api+'/sync'){
        const d=r.postDataJSON();ops.push(d);
        switch(d.op){
          case 'list':return send(d.version===String(version)?{unchanged:true}:catalog());
          case 'read':return send({bytes:store.get(d.file).toString('base64')});
          case 'begin':writing=d;return send({id:'upload'});
          case 'write':await add(new File([Buffer.from(d.bytes,'base64')],writing.name));return send(catalog());
          case 'driveStart':return send({url:'https://accounts.google.com/',state:'test'});
          case 'driveFinish':return send({access:'sample-only',seconds:3600});
        }
      }
      if(url.origin==='https://www.googleapis.com'){
        google.push([r.method(),url.pathname]);
        if(url.pathname.endsWith('/files'))return send({files:driveFiles});
        if(url.pathname.endsWith('/silent'))return route.fulfill({body:wav,headers});
      }
      errors.push(url.pathname);return route.abort();
    });
    await page.goto(origin+'/studio?code=fixture&state=test');
    await button('Open model tools').click();
    await button('Cloud folder').click();
    await panel.getByText(/This cloud folder is empty/).waitFor();
    await add(rig);await add(animation);
    await row('Fox.pdrig').waitFor({timeout:19500});
    assert.ok(ops.some(o=>o.op==='list'&&o.version==='1'));
    assert.ok(ops.every(o=>o.op==='list'));
    await row('Fox.pdrig').click();
    await button('Import to Studio').click();
    await page.getByLabel('Joint name').waitFor();
    assert.equal(await page.getByLabel('Joint name').inputValue(),'Shoulder');
    assert.equal(await page.getByLabel('Direction',{exact:true}).inputValue(),'Check the elbow');
    await button('Cloud folder').click();
    await row('Stretch.pdanimation').click();
    await button('Import to Studio').click();
    await button('Play motion').waitFor();
    assert.equal(await page.getByLabel('Direction',{exact:true}).inputValue(),'Raise arm');
    await button('Google Drive').click();
    await button('Connect Google Drive').click();
    await row('Silence.wav').waitFor();
    driveFiles.push({id:'newRig',name:'New rig.pdrig',mimeType:'application/octet-stream',size:String(rig.size),modifiedTime:new Date().toISOString()});
    // Advance only the wall clock. Leave timers, polling and network logic untouched.
    await page.clock.setFixedTime(new Date(Date.now()+35000));
    await row('New rig.pdrig').waitFor();
    assert.ok(google.every(([,path])=>path.endsWith('/files')));
    await row('Silence.wav').click();
    await panel.locator('audio').waitFor();
    assert.ok(!ops.some(o=>o.op==='begin'));
    await button('Import to Studio').click();
    await page.locator('sound-studio .result').filter({hasText:'Silence'}).waitFor();
    await button('Cloud folder').click();
    await button('From Studio').click();
    await row('Silence').click();
    await row('Silence.pdsound').waitFor();
    const bytes=store.get(files.at(-1).id);
    const saved=await unpackStudio(new File([bytes],'Silence.pdsound'));
    assert.equal(hash(Buffer.from(await saved.blob.arrayBuffer())),hash(wav));
    assert.equal(ops.filter(o=>o.op==='begin').length,1);
    files.splice(files.findIndex(f=>f.name==='Fox.pdrig'),1);version++;
    await page.clock.setFixedTime(new Date(Date.now()+90000));
    await row('Fox.pdrig').waitFor({state:'detached'});
    await row('Silence.pdsound').waitFor();
    assert.equal(ops.filter(o=>o.op==='read').length,2);
    assert.ok(google.every(([method])=>method==='GET'));
    assert.deepEqual(errors,[]);
    console.log('Automatic catalog updates, editable rig and animation, Drive sound and explicit Studio upload passed.');
  }catch(e){
    console.error(errors,ops.map(o=>o.op),(await panel.count())?await panel.innerText():'No active panel');
    throw e;
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
