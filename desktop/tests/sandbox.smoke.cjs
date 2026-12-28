const {chromium}=require('playwright'),{fork}=require('node:child_process'),fs=require('node:fs'),{once}=require('node:events'),assert=require('node:assert/strict');
// Run from the project root after the Desktop service and UI have been built.
// This smoke test needs the local Docker runner and a Playwright installation.
const {PW_CHROMIUM,SHOTS}=process.env;
const H=fs.mkdtempSync('/private/tmp/pd-rooms-test-');
fs.mkdirSync(H+'/desktop');fs.mkdirSync(H+'/robot');
fs.copyFileSync('preview/samples/rig.glb',H+'/robot/Beacon.glb');

const id='1234567890123456',base='http://127.0.0.1:43771',secret=require('node:crypto').randomUUID();
fs.writeFileSync(H+'/desktop/projects.json',JSON.stringify({[id]:H+'/robot'}));
fs.writeFileSync(H+'/robot/project.godot',`config_version=5
[application]
config/name="Sandbox Workshop"
run/main_scene="res://level.tscn"
[input]
move_left={"deadzone": 0.5,"events": []}
jump={"deadzone": 0.5,"events": []}
`);
fs.writeFileSync(H+'/robot/level.tscn',`[gd_scene format=3]
[ext_resource type="PackedScene" path="res://Beacon.glb" id="1"]
[ext_resource type="Script" path="res://test.gd" id="2"]
[sub_resource type="BoxMesh" id="stand"]
size=Vector3(3,0.2,3)
[node name="Room" type="Node3D"]
script = ExtResource("2")
[node name="Beacon" parent="." instance=ExtResource("1")]
[node name="Stand" type="MeshInstance3D" parent="."]
mesh=SubResource("stand")
position=Vector3(0,-0.10,0)
`);
fs.writeFileSync(H+'/robot/test.gd',`extends Node3D
func _physics_process(_dt):
	if Input.is_action_pressed("move_left"):
		$Beacon.position.x-=.045
	if Input.is_action_just_pressed("jump"):
		$Beacon.position.y+=.3
`);
const child=fork('desktop/service.cjs',[],{env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME,PD_NATIVE_HOME:H+'/desktop',PD_TEST_DIAGNOSTICS:'1',PD_SESSION:secret,PD_PORT:'43771'},stdio:['ignore','ignore','inherit','ipc']});
let browser,page;
const screenshot=name=>SHOTS&&page.screenshot({path:SHOTS+'/'+name+'.jpg',quality:91});
async function run(){
 await Promise.race([once(child,'message'),once(child,'exit').then(()=>{throw Error('API exited')})]);
 const headers={'x-desktop-session':secret};
 assert.equal((await fetch(base+'/api/projects')).status,403);
 for(let i=0;i<40;i++){
   const data=await (await fetch(base+'/api/projects/'+id,{headers})).json();
   if(data.assets?.length)break;
   await new Promise(r=>setTimeout(r,250));
 }
 browser=await chromium.launch({executablePath:PW_CHROMIUM,args:['--enable-unsafe-swiftshader']});
 page=await browser.newPage({viewport:{width:1480,height:980}});
 await page.addInitScript(id=>localStorage.setItem('project',id),id);
 page.on('pageerror',e=>console.error(e.message));
 page.on('response',r=>{if(!r.ok()&&r.url().includes('/sandbox/'))console.error(r.status(),r.url().split('/').pop())});
 await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue({headers:{...r.request().headers(),...headers}}):r.abort());
 await page.goto(base);
 page.setDefaultTimeout(20000);
 const card=page.locator('pd-playtest'),modal=card.locator('dialog[open]');
 const click=name=>card.getByRole('button',{name,exact:true}).click();
 for(const mode of ['Scene','Gameplay']){
   console.log('Opening',mode);await click(mode);
   await modal.getByText(/Godot 4\.7\.2 · offline Docker/).waitFor();
   await screenshot(mode+'Plan');
   await click('Run '+mode.toLowerCase()+' in a copy');
   await modal.locator('img').waitFor({timeout:100000});
   const capture=()=>modal.locator('img').getAttribute('src');
   const change=async previous=>page.waitForFunction(v=>document.querySelector('pd-playtest dialog img').src!==v,previous,{timeout:30000});
   const a=await capture();
   if(mode==='Scene'){
     await click('Isolate');await change(a);
     await click('Restore scene');await click('Orbit right');await click('Next clip');await click('Pause');
   }else{
     await modal.getByRole('button',{name:/move_left/}).first().click();
     await change(a);
     await modal.getByLabel('Input duration').selectOption('1');await click('Step');
   }
   await page.waitForFunction(()=>!document.querySelector('pd-playtest dialog fieldset').disabled);
   await screenshot(mode);
   await page.setViewportSize({width:440,height:840});
   assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await page.setViewportSize({width:1480,height:980});
   const download=page.waitForEvent('download');
   await click('Save run JSON');const data=JSON.parse(fs.readFileSync(await (await download).path()));
   console.log('RECEIPT',data.commands,data.visible,data.warnings);
   assert(data.commands.length>=1&&data.visible&&data.plan.runnerHash.length===64);
   if(data.plan.suite)assert.equal(data.plan.packageHash,require('../../dist/api/sandbox-copper').suiteDigest);
   if(mode==='Gameplay'){
     assert.equal(data.plan.actions.find(a=>a.name==='jump').via,'binding');
     assert.equal(data.commands[0].ticks,12);
   }
   if(SHOTS)fs.writeFileSync(SHOTS+'/'+mode+'-receipt.json',JSON.stringify(data,null,2));
   const stop=page.waitForResponse(r=>r.url().endsWith('/sandbox/stop'));
   await click('Stop & return to model');
   assert.ok((await stop).ok());
   assert.equal(fs.existsSync(H+'/robot/.godot'),false);
 }
}
run().catch(async e=>{console.error(e);if(page){console.error((await page.locator('body').innerText()).slice(-500));await screenshot('fail')}process.exitCode=1}).finally(async()=>{await browser?.close();if(child.exitCode===null&&child.signalCode===null){
    const exited=once(child,'exit');child.kill('SIGTERM');await exited;
  }
  fs.rmSync(H,{recursive:true,force:true});
});
