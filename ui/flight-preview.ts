import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';

export async function flightPreview(canvas:HTMLCanvasElement,bytes:ArrayBuffer[],profile:{held:number;air:number;y:number}){
  const manager=new T.LoadingManager();
  manager.setURLModifier(url=>{
    if(!url.startsWith('blob:'))throw Error('Unexpected external reference');
    return url;
  });
  const loader=new GLTFLoader(manager);
  const [a,b]=await Promise.all(bytes.map(data=>loader.parseAsync(data,'')));
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(2,devicePixelRatio));
  renderer.setClearColor(0x1e252d);
  const scene=new T.Scene(),pivot=new T.Group();
  const light=new T.DirectionalLight(0xffeed8,2.8),rim=new T.DirectionalLight(0xaff0ff,2.2);
  light.position.set(1,2,2);rim.position.set(-1,1,-2);
  scene.add(pivot,light,rim,new T.HemisphereLight(0xffffff,0xaca5aa,1.8));
  const box=new T.Box3().setFromObject(a.scene);
  const radius=box.getSize(new T.Vector3()).length()*profile.air*.5;
  const drift=box.getCenter(new T.Vector3()).multiplyScalar(profile.air).add(new T.Vector3(0,profile.y,0)).length();
  const span=Math.max(radius+drift,radius*profile.held/profile.air,.001)*1.04;
  a.scene.scale.setScalar(profile.air);a.scene.position.y=profile.y;
  pivot.add(a.scene,b.scene);
  const camera=new T.OrthographicCamera(-1,1,1,-1,.001,100);
  camera.position.set(.38,.36,1.2).normalize().multiplyScalar(span*4);
  camera.near=span*.01;camera.far=span*12;
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.minZoom=.4;controls.maxZoom=4;
  const clip=b.animations[0],mixer=new T.AnimationMixer(b.scene);
  const action=mixer.clipAction(clip).setLoop(T.LoopOnce,1);
  action.clampWhenFinished=true;action.play();
  renderer.setScissorTest(true);
  let seconds=0;
  function draw(){
    const half=Math.floor(canvas.clientWidth/2),h=canvas.clientHeight;
    if(!half||!h)return;
    camera.right=span*Math.max(1,half/h);camera.left=-camera.right;
    camera.top=span*Math.max(1,h/half);camera.bottom=-camera.top;camera.updateProjectionMatrix();
    pivot.rotation.set(seconds*10,seconds*6,.37,'YXZ');
    action.paused=false;mixer.setTime(Math.min(seconds,clip.duration));
    for(let i=0;i<2;i++){
      a.scene.visible=i===0;b.scene.visible=i===1;
      renderer.setScissor(i*half,0,half,h);renderer.setViewport(i*half,0,half,h);
      renderer.render(scene,camera);
    }
  }
  controls.addEventListener('change',draw);
  const observer=new ResizeObserver(()=>{renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);draw();});
  observer.observe(canvas);
  draw();
  return {
    duration:Math.round(clip.duration*1000),
    drift:Math.round(drift*1000),
    reset(){controls.reset();draw();},
    seek(ms:number){seconds=ms/1000;draw();return b.scene.children[0].scale.x;},
    dispose(){
      observer.disconnect();controls.dispose();mixer.stopAllAction();
      pivot.traverse(o=>{
        if(o instanceof T.Mesh){
          o.geometry.dispose();
          for(const mat of [o.material].flat()){
            for(const val of Object.values(mat))if(val instanceof T.Texture){val.image?.close?.();val.dispose();}
            mat.dispose();
          }
        }
      });
      renderer.dispose();renderer.forceContextLoss();
    }
  };
}
