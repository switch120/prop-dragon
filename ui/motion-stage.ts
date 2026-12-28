import {clipEvents} from '../api/clip-events';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {inspectModel} from './model-preview';
import type {Bake,Bound,importChecks} from './motion-bake';
import type {Capture,MotionEvent} from '../api/motion-data';

export type Comparison={bytes:ArrayBuffer;source:ArrayBuffer;capture?:Capture;bake?:Bake;checks?:Awaited<ReturnType<typeof importChecks>>};
export type Choice={name:string;duration:number;events:MotionEvent[];times:number[];reference:string};
function apply(n:T.Object3D,track:Bound,t:number){
  const {times,values:v,path}=track;
  let lo=0,hi=times.length;
  while(lo<hi){const m=(lo+hi)>>1;if(times[m]<=t+1e-7)lo=m+1;else hi=m;}
  const a=Math.max(0,lo-1),b=Math.min(lo,times.length-1);
  const f=a===b||track.step?0:Math.max(0,(t-times[a])/(times[b]-times[a]));
  if(path==='rotation')n.quaternion.fromArray(v,a*4).slerp(new T.Quaternion().fromArray(v,b*4),f);
  else (path==='scale'?n.scale:n.position).fromArray(v,a*3).lerp(new T.Vector3().fromArray(v,b*3),f);
}
function mixer(root:T.Object3D){
  const mixer=new T.AnimationMixer(root);
  let active:T.AnimationAction|undefined;
  return (clip?:T.AnimationClip,t=0)=>{
    if(active?.getClip()!==clip){
      mixer.stopAllAction();active=undefined;
      if(clip){
        active=mixer.clipAction(clip);active.setLoop(T.LoopOnce,1);active.clampWhenFinished=true;
        active.reset().play();active.paused=true;
      }
    }
    if(active&&clip){active.time=Math.min(clip.duration,t+1e-7);mixer.update(0);}
  };
}
export async function motionStage(canvas:HTMLCanvasElement,comparison:Comparison,signal:AbortSignal){
  const {bake,bytes,source,capture}=comparison;
  const clean:(()=>void)[]=[];
  function dispose(){while(clean.length)clean.pop()!();}
  async function load(data:ArrayBuffer){
    const manager=new T.LoadingManager();
    manager.setURLModifier(url=>{
      if(url.startsWith('blob:')||url.startsWith('data:'))return url;
      throw Error('The comparison needs embedded resources.');
    });
    let failed=false;manager.onError=()=>{failed=true;};
    const gltf=await new GLTFLoader(manager).parseAsync(data,'');
    const model=inspectModel(gltf.scene,gltf.animations);
    clean.push(model.dispose);
    signal.throwIfAborted();
    if(failed||!model.stats.meshes||model.bounds.isEmpty())throw Error('The mesh or one of its textures could not be decoded.');
    return {gltf,model};
  }
  try{
    const {gltf,model}=await load(bytes);
    const original=bake?undefined:await load(source);
    const right=gltf.scene,left=original?.gltf.scene??clone(right);
    const refs=new Map<number,T.Object3D>(),nodes=new Map<number,T.Object3D>();
    // Preserve signed scales verbatim. Decomposing a reflected matrix can
    // redistribute signs between its rotation and the unanimated axes.
    const rest=new Map<T.Object3D,()=>void>();
    if(bake){
      const map=(a:T.Object3D,b:T.Object3D)=>{
        const id=gltf.parser.associations.get(a)?.nodes;
        if(id!==undefined){refs.set(id,b);nodes.set(id,a);}
        a.children.forEach((child,i)=>map(child,b.children[i]));
      };
      map(right,left);
      left.traverse(n=>{if(n instanceof T.SkinnedMesh)clean.push(()=>n.skeleton.dispose());});
      for(const take of bake.takes)for(const track of take.tracks){
        const ref=refs.get(track.target);
        if(!ref)throw Error('A captured target is missing from the scene.');
        if(!rest.has(ref)){
          const p=ref.position.clone(),q=ref.quaternion.clone(),s=ref.scale.clone();
          rest.set(ref,()=>{ref.position.copy(p);ref.quaternion.copy(q);ref.scale.copy(s);});
        }
      }
    }
    const find=(g:GLTF,name:string)=>g.animations.find(c=>c.name===name);
    const actions=bake?.takes.map(t=>find(gltf,t.name))??(gltf.animations.length?gltf.animations:[undefined]);
    if(bake&&actions.some(a=>!a))throw Error('An exported action is missing.');
    const sourceActions=actions.map(a=>original&&a?find(original.gltf,a.name):undefined);
    const choices:Choice[]=actions.map((clip,i)=>{
      const take=bake?.takes[i],prior=sourceActions[i];
      const duration=Math.max(clip?.duration??0,prior?.duration??0);
      return {name:clip?.name||'Rest pose',duration,events:take?.events??clipEvents(gltf.parser.json.animations?.[i]?.extras,clip?.duration??0),
        times:take?Array.from(new Set([...take.times,...take.tracks.flatMap(t=>t.times)])).sort((x,y)=>x-y):[],
        reference:bake?(capture?'Godot capture':'Godot keys'):prior?'Original GLB':'Original rest pose'};
    });
    const gl=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
    clean.push(()=>{gl.clear();gl.dispose();});
    gl.setPixelRatio(Math.min(devicePixelRatio,1.5));
    gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=.88;
    const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(gl);
    const env=pmrem.fromScene(room,.04);pmrem.dispose();room.dispose();clean.push(()=>env.dispose());
    const helpers:T.SkeletonHelper[]=[];
    const worlds=[left,right].map(root=>{
      const s=new T.Scene();s.environment=env.texture;s.environmentIntensity=.52;
      s.add(root,new T.HemisphereLight(0xfff8f2,0xbbd4f2,.65));
      for(const [x,y,z,col,power] of [[2,3,1,0xffe1c7,1.8],[-3,2,-1,0xb2e4ff,3.6],[0,1,3,0xffffff,1.15]]){
        const light=new T.DirectionalLight(col,power);light.position.set(x,y,z);s.add(light);
      }
      const h=new T.SkeletonHelper(root);helpers.push(h);h.visible=false;h.renderOrder=99;
      (h.material as T.LineBasicMaterial).depthTest=false;s.add(h);clean.push(()=>h.dispose());
      return s;
    });
    const camera=new T.PerspectiveCamera(capture?.view?.fov??32,1,.001,1000);
    const controls=new OrbitControls(camera,canvas);clean.push(()=>controls.dispose());
    const bounds=model.bounds.clone();
    if(original)bounds.union(original.model.bounds);
    if(bake&&capture?.mount&&bake.takes.every(t=>t.tracks.length===2&&t.tracks.every(r=>r.node==='MotionRoot'))){
      const box=bounds.clone(),matrix=new T.Matrix4(),unit=new T.Vector3(1,1,1);
      for(const take of bake.takes){
        const root=refs.get(take.tracks[0].target)!;
        for(const t of take.times){
          for(const track of take.tracks)apply(root,track,t);
          const pose=box.clone().applyMatrix4(matrix.compose(root.position,root.quaternion,unit));
          if(t===0&&take===bake.takes[0])bounds.copy(pose);else bounds.union(pose);
        }
      }
      rest.forEach(reset=>reset());
    }
    const size=Math.max(.0001,bounds.getSize(new T.Vector3()).length());
    camera.near=size*.001;camera.far=size*200;
    const draw=()=>{
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      camera.aspect=w/2/h;camera.updateProjectionMatrix();
      gl.setScissorTest(true);
      for(let i=0;i<2;i++){
        gl.setViewport(i*w/2,0,w/2,h);gl.setScissor(i*w/2,0,w/2,h);
        gl.render(worlds[i],camera);
      }
    };
    function frame(){
      const view=capture?.view;
      if(view){
        controls.target.fromArray(view.target);camera.position.fromArray(view.eye);
        camera.position.sub(controls.target).multiplyScalar(Math.max(1,canvas.clientHeight*2/canvas.clientWidth)).add(controls.target);
      }else{
        bounds.getCenter(controls.target);
        camera.position.set(.65,.28,1).normalize().multiplyScalar(size*1.65*Math.max(1,canvas.clientHeight*2/canvas.clientWidth)).add(controls.target);
      }
      controls.update();draw();
    }
    const updateSize=()=>{gl.setSize(canvas.clientWidth,canvas.clientHeight,false);draw();};
    gl.setSize(canvas.clientWidth,canvas.clientHeight,false);frame();
    controls.addEventListener('change',draw);
    const observer=new ResizeObserver(updateSize);observer.observe(canvas);clean.push(()=>observer.disconnect());
    const main=mixer(right),other=mixer(left);
    let prior=-1;
    function seek(i:number,t:number){
      const take=bake?.takes[i];
      if(take){
        if(prior!==i)rest.forEach(reset=>reset());
        for(const track of take.tracks)apply(refs.get(track.target)!,track,t);
      }else other(sourceActions[i],t);
      main(actions[i],t);prior=i;
      draw();
      if(!take)return '';
      let distance=0;
      for(const {target} of take.tracks){
        const a=refs.get(target)!,b=nodes.get(target)!;
        distance=Math.max(distance,a.getWorldPosition(new T.Vector3()).distanceTo(b.getWorldPosition(new T.Vector3())));
      }
      return 'Max node offset · '+(distance*1000).toFixed(3)+' mm';
    }
    return {choices,frame,seek,joints:model.stats.bones,dispose,
      skeleton(on:boolean){for(const h of helpers)h.visible=on;draw();}};
  }catch(e){dispose();throw e;}
}
