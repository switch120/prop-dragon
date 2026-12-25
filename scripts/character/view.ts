import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
const el=(id:string)=>document.getElementById(id)!;
const canvas=el('model') as HTMLCanvasElement;
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(26,1,.02,50);
const pm=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
scene.environment=pm.fromScene(room,.04).texture;scene.environmentIntensity=.38;
pm.dispose();room.dispose();
const key=new T.DirectionalLight(0xffefda,2.15),rim=new T.DirectionalLight(0xffe5c4,1.8);
key.position.set(-2,5,4);rim.position.set(2,3,-3);key.castShadow=true;
key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.004;key.shadow.bias=-.00025;
Object.assign(key.shadow.camera,{left:-2,right:2,top:2,bottom:-2});
key.shadow.camera.updateProjectionMatrix();
scene.add(key,rim,new T.HemisphereLight(0xfff9f2,0xb1b7be,.8));
const ground=new T.Mesh(new T.PlaneGeometry(30,30),new T.ShadowMaterial({opacity:.19}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
const controls=new OrbitControls(camera,canvas);
controls.minDistance=.7;controls.maxDistance=12;
function angle(deg:number,zoom=false){
  const a=T.MathUtils.degToRad(deg);
  controls.target.set(zoom?-.42:0,zoom?1.52:.98,zoom?.14:0);
  camera.position.copy(controls.target).addScaledVector(new T.Vector3(Math.sin(a),.117,Math.cos(a)),zoom?2.9:5.36);
  controls.update();
}
angle(21);
function resize(){
  const {clientWidth:w,clientHeight:h}=el('stage');
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(el('stage'));resize();
async function load(){
 const data=Uint8Array.from(atob(el('data').textContent!),c=>c.charCodeAt(0));
 const model=await new GLTFLoader().parseAsync(data.buffer,'');
 scene.add(model.scene);
 const clay=new T.MeshStandardMaterial({color:0xc0a992,roughness:.86});
 let skin:T.SkinnedMesh|undefined;
 model.scene.traverse(o=>{
   if(o instanceof T.SkinnedMesh){
     skin=o;o.userData.paint=o.material;o.castShadow=true;o.frustumCulled=false;
   }
 });
 const skeleton=new T.SkeletonHelper(model.scene);
 skeleton.visible=false;skeleton.renderOrder=10;
 const lines=skeleton.material as T.LineBasicMaterial;
 lines.depthTest=false;lines.transparent=true;scene.add(skeleton);
 const mixer=new T.AnimationMixer(model.scene);
 let active:T.AnimationAction,seconds=0,frozen=false;
 const seek=el('seek') as HTMLInputElement;
 const select=(name:string)=>{
   mixer.stopAllAction();
   const clip=model.animations.find(a=>a.name===name)!;
   active=mixer.clipAction(clip).reset().play();seconds=clip.duration;
   for(const id of ['Walk','Idle'])el(id).setAttribute('aria-pressed',String(id===name));
   mixer.update(0);
 };
 const pause=(state:boolean)=>{frozen=state;el('play').textContent=state?'Play':'Pause'};
 const material=(state:boolean)=>{
   model.scene.traverse(o=>{if(o instanceof T.SkinnedMesh)o.material=state?clay:o.userData.paint});
   el('clay').setAttribute('aria-pressed',String(state));
 };
 const draw=()=>{renderer.render(scene,camera);seek.value=String(active.time/seconds)};
 const sample=(name:string,t:number,azimuth:number,close=false,plain=false)=>{
   pause(true);select(name);active.time=t*seconds;mixer.update(0);angle(azimuth,close);material(plain);draw();
 };
 el('clay').onclick=()=>material(el('clay').getAttribute('aria-pressed')!=='true');
 el('bones').onclick=()=>{skeleton.visible=!skeleton.visible;el('bones').setAttribute('aria-pressed',String(skeleton.visible))};
 el('play').onclick=()=>pause(!frozen);
 for(const name of ['Idle','Walk'])el(name).onclick=()=>{select(name);pause(false)};
 el('face').onclick=()=>angle(10,true);el('reset').onclick=()=>angle(21);
 seek.oninput=()=>{pause(true);active.time=Number(seek.value)*seconds;mixer.update(0)};
 select('Idle');
 const clock=new T.Timer();clock.connect(document);
 renderer.setAnimationLoop(now=>{
    clock.update(now);if(!frozen)mixer.update(Math.min(.08,clock.getDelta()));
    draw();
 });
 el('stats').textContent=skin!.skeleton.bones.length+' joints · '+model.animations.map(c=>c.name+' '+Number(c.duration.toFixed(2))+'s').join(' · ');
 Object.assign(window,{sample});
}
load().catch(e=>{el('stats').textContent='Could not load GLB';throw e});
