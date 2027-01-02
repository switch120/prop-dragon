import {clipEvents} from '../api/clip-events';
import {anchor,fieldBounds,fieldPose,rigidBounds,trialGlb,type Action} from './field-preview';
import type {FieldPreview} from '../api/field-links';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { flyCamera, frame, inspectModel, meshTriangles, playback, rigOverlay, poseStrip, resizePreview } from './model-preview';
import { reviewModel, type Review } from './model-review';
import { animatedGlb, type GuidedTrack } from './perform-export';
export type { ModelInfo } from './model-preview';
export type { Review } from './model-review';

async function loadScene(url:string,signal:AbortSignal){
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(resource => {
    if (resource.startsWith('blob:') || resource.startsWith('data:')) return resource;
    throw new Error('Only embedded resources are supported in the preview');
  });
  const response = await fetch(url,{signal});
  if (!response.ok) throw new Error('Asset unavailable');
  const data = await response.arrayBuffer();
  signal.throwIfAborted();
  // GLTFLoader can resolve with white materials after a failed bitmap
  // decode. Retry through the browser's image element with the same URL guard.
  let textureError=false;
  manager.onError=()=>{textureError=true;};
  let gltf = await new GLTFLoader(manager).parseAsync(data, '');
  let model = inspectModel(gltf.scene, gltf.animations);
  if(textureError && typeof createImageBitmap==='function'){
    model.dispose();
    signal.throwIfAborted();
    textureError=false;
    const retry=new GLTFLoader(manager).register(parser=>{
      parser.textureLoader=new THREE.TextureLoader(manager);
      return {name:'PreviewImageFallback'};
    });
    gltf=await retry.parseAsync(data,'');
    model=inspectModel(gltf.scene,gltf.animations);
  }
  if(signal.aborted){model.dispose();signal.throwIfAborted();}
  return {model,gltf,data,textureError};
}

// Folder checks share the viewer's facts and resource policy, without creating a WebGL context.
export async function measureAsset(url:string,signal:AbortSignal){
  const {model}=await loadScene(url,signal);
  try{
    if(!model.stats.meshes||model.bounds.isEmpty())throw Error('Empty model');
    return model.stats;
  }finally{model.dispose();}
}
export async function renderAsset(host:HTMLElement, url:string, signal:AbortSignal) {
  const {model,gltf,data,textureError}=await loadScene(url,signal);
  const {stats, parts, bounds} = model;
  // Fade the studio grid with distance without tinting the asset.
  parts.forEach(m=>{if ('fog' in m) m.fog=false;});
  if (signal.aborted || !stats.meshes || bounds.isEmpty()) { model.dispose(); throw new Error('Empty model'); }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32,1,0.01,250);
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({antialias:true,alpha:true}); }
  catch (error) { model.dispose(); throw error; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room,0.06);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.66;
  const fill = new THREE.HemisphereLight(0xfff5ea,0xb8c0cd,1.1);
  const rim = new THREE.DirectionalLight(0xb6e7ff,1.5);
  rim.position.set(2,3,-3);
  const key = new THREE.DirectionalLight(0xffdfc3,1.7);
  key.position.set(4,7,5);
  scene.add(fill,rim,key);

  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 3.3 / Math.max(size.x,size.y,size.z,0.0001);
  const group = new THREE.Group();
  group.add(gltf.scene);
  group.scale.setScalar(scale);
  group.position.copy(center).multiplyScalar(-scale);
  const pivot=new THREE.Group();
  const socket=new THREE.Object3D();
  pivot.add(group,socket);
  scene.add(pivot);
  let marker:ReturnType<typeof rigOverlay>|undefined;
  const floor = -size.y * scale * .5;
  const grid = new THREE.GridHelper(40,80,0x69737a,0x59616c);
  grid.material.transparent=true;
  grid.material.opacity=.32;
  grid.position.y=floor-.02;
  scene.add(grid);
  scene.fog = new THREE.FogExp2(0x20262e,.072);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5,4),
    new THREE.ShaderMaterial({transparent:true,depthWrite:false,
      vertexShader:'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:'varying vec2 v; void main(){float d=distance(v,vec2(0.5));gl_FragColor=vec4(0.0,0.0,0.0,0.56*exp(-24.0*d*d));}'}));
  shadow.rotation.x=-Math.PI/2;
  shadow.position.y=floor-.01;
  scene.add(shadow);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.enableDamping = false;
  controls.minDistance=.3;
  controls.maxDistance=45;
  const animation = playback(gltf.scene,gltf.animations);
  const rig = rigOverlay(model.joints,renderer.getPixelRatio());
  scene.add(rig.overlay);
  let dirty = true, alive = true;
  let pane = host;
  let following=false;
  let autoFrame = true, currentView = 'perspective';
  controls.addEventListener('start',()=>autoFrame=false);
  let actionBounds:THREE.Box3|undefined;
  const fit = () => {
    // Reuse the measured box while resizing. Explicit view changes refit
    // the current pose, including animated hands, weapons and root motion.
    const distance = frame(camera, controls.target, actionBounds??bounds, currentView);
    controls.maxDistance = Math.max(45, distance * 2);
    controls.update();
    dirty = true;
  };
  group.updateMatrixWorld(true);
  bounds.applyMatrix4(group.matrixWorld);
  const restBounds=bounds.clone();
  let rigidClip=-1;
  const frameClip=(index:number)=>{
    if(index===rigidClip)return;
    const clip=gltf.animations[index];
    const box=clip&&rigidBounds(clip,restBounds,center,scale);
    if(!box&&rigidClip===-1)return;
    rigidClip=box?index:-1;
    actionBounds=box;
    if(autoFrame&&!flying)fit();
  };
  const angle = (name:string) => {
    currentView = name;
    autoFrame = true;
    group.updateMatrixWorld(true);
    if(!actionBounds)bounds.setFromObject(gltf.scene,true);
    fit();
  };
  const resize = (initial=false) => {
    if(resizePreview(camera,renderer,pane,autoFrame?fit:undefined,initial))dirty=true;
  };
  const observer = new ResizeObserver(()=>resize());
  observer.observe(host);
  host.replaceChildren(renderer.domElement);
  resize(true);
  controls.addEventListener('change',()=>dirty=true);
  // Camera navigation runs on the same canvas as orbit. Only consume keys
  // while the user is actually focused on the flying camera.
  const canvas=renderer.domElement,keys=new Set<string>();
  canvas.tabIndex=0;
  let flying=false, drag=-1, gridOn=true;
  const move=new THREE.Vector3();
  const flight=(enabled:boolean)=>{
    flying=enabled;
    controls.enabled=!enabled;
    keys.clear();drag=-1;
    grid.visible=gridOn&&!enabled;
    shadow.visible=!enabled;
    camera.near=enabled?.001:.01;
    camera.fov=enabled?68:32;
    camera.updateProjectionMatrix();
    if(enabled){
      autoFrame=false;
      camera.rotation.reorder('YXZ');
      camera.position.set(0,.52,1.7);
      camera.lookAt(0,-.15,0);
      canvas.focus({preventScroll:true});
    }else angle('perspective');
    dirty=true;
  };
  canvas.onkeydown=e=>{
    if(!flying||!['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight'].includes(e.code))return;
    e.preventDefault();keys.add(e.code);
  };
  canvas.onkeyup=e=>keys.delete(e.code);
  canvas.onblur=()=>{keys.clear();drag=-1;};
  canvas.addEventListener('pointerdown',e=>{
    if(!flying)return;
    drag=e.pointerId;canvas.setPointerCapture(drag);canvas.focus();
  });
  canvas.onlostpointercapture=()=>drag=-1;
  canvas.addEventListener('pointermove',e=>{
    if(flying&&drag===e.pointerId&&e.buttons){
      camera.rotation.y-=e.movementX*.004;
      camera.rotation.x=THREE.MathUtils.clamp(camera.rotation.x+e.movementY*.004,-1.55,1.55);
      dirty=true;
    }
  });
  let trial:{start:number;frames:number;finish:(n:number)=>void}|undefined;
  let last = performance.now();
  const draw = () => {
    rig.update(group);
    marker?.update(pivot);
    renderer.render(scene,camera);
    dirty = false;
  };
  const listeners=new Set<()=>void>();
  renderer.setAnimationLoop(now => {
    if (!alive) return;
    const advanced = pane === host && animation.advance(Math.min(0.1,(now-last)/1000));
    if(advanced)for(const listener of listeners)listener();
    if(flying&&pane===host&&keys.size){
      flyCamera(camera,keys,(now-last)/1000,move);
      dirty=true;
    }
    if(trial){
      dirty=true;
      if(++trial.frames>=60||now-trial.start>=3000){
        trial.finish(Math.round(trial.frames*1000/Math.max(1,now-trial.start)));trial=undefined;
      }
    }
    last = now;
    if (dirty || advanced) draw();
  });
  const dispose = () => {
    if (!alive) return;
    alive = false;
    trial?.finish(0);trial=undefined;
    signal.removeEventListener('abort',dispose);
    renderer.setAnimationLoop(null);
    observer.disconnect();
    listeners.clear();animation.dispose();
    rig.dispose();marker?.dispose();
    controls.dispose();
    grid.dispose();
    shadow.geometry.dispose(); shadow.material.dispose();
    model.dispose(); env.dispose(); renderer.dispose();
    renderer.domElement.remove();
  };
  signal.addEventListener('abort',dispose,{once:true});
  return {
    stats, angle, dispose,flight,textureError,
    // Frame a region of A. Linked viewers follow its camera even when B
    // merged, renamed or removed that part. Never rely on matching node IDs.
    detailViews(){
      const views:{name:string;triangles:number;focus:()=>void}[]=[];
      if(stats.bones||stats.clips.length||stats.meshes<2)return views;
      gltf.scene.traverse(mesh=>{
        if(!(mesh instanceof THREE.Mesh))return;
        const triangles=meshTriangles(mesh);
        if(!triangles)return;
        views.push({name:mesh.name||'Part '+(views.length+1),triangles,focus:()=>{
          if(!alive)return;
          mesh.updateWorldMatrix(true,false);
          const geometry=mesh instanceof THREE.InstancedMesh?mesh:mesh.geometry;
          if(!geometry.boundingBox)geometry.computeBoundingBox();
          const box=geometry.boundingBox?.clone().applyMatrix4(mesh.matrixWorld);
          if(!box||box.isEmpty())return;
          autoFrame=false;
          frame(camera,controls.target,box,'perspective');
          controls.update();dirty=true;
        }});
      });
      return views.sort((a,b)=>b.triangles-a.triangles).slice(0,6);
    },
    imageSizes:()=>[...new Set(parts.flatMap(part=>Object.values(part).flatMap(t=>
      t instanceof THREE.Texture&&t.image?.width?[t.image.width+' × '+t.image.height]:[])))].slice(0,6),
    linkView(peer:{applyView:(eye:THREE.Vector3,target:THREE.Vector3)=>void}){
      const update=()=>{if(!following)peer.applyView(camera.position,controls.target);};
      controls.addEventListener('change',update);
      return ()=>controls.removeEventListener('change',update);
    },
    applyView(eye:THREE.Vector3,target:THREE.Vector3){
      following=true;autoFrame=false;
      try{camera.position.copy(eye);controls.target.copy(target);controls.update();dirty=true;}
      finally{following=false;}
    },
    clipFrameRates:gltf.animations.map((_,i)=>{
      const rate=gltf.parser.json.animations?.[i]?.extras?.fps;
      return typeof rate==='number'&&rate>0&&rate<=1000?rate:null;
    }),
    clipEvents:gltf.animations.map((clip,i)=>clipEvents(gltf.parser.json.animations?.[i]?.extras,clip.duration)),
    warmClips:animation.warm,
    onAdvance(fn:()=>void){listeners.add(fn);return ()=>listeners.delete(fn);},
    sourceBytes:()=>data.slice(0),
    frameField(f?:FieldPreview,action?:Action){
      if(!alive)return;
      actionBounds=f&&action?fieldBounds(f,action,restBounds):undefined;
      if(!f)bounds.copy(restBounds);
      if(autoFrame&&!flying)fit();
    },
    field(f?:FieldPreview,action?:Action,t=0,point=-1){
      if(!alive)return;
      pivot.position.set(0,0,0);pivot.quaternion.identity();
      if(f&&action){
        const pose=fieldPose(f,action,t);
        pivot.position.copy(pose.offset).multiplyScalar(3.3);
        pivot.quaternion.copy(pose.rotation);
      }
      if(f&&f.points[point]){
        if(!marker){
          marker=rigOverlay([socket],renderer.getPixelRatio());
          scene.add(marker.overlay);
        }
        socket.position.copy(anchor(f,point)).multiplyScalar(3.3);
        marker.highlightBone(0);
      }else marker?.highlightBone(-1);
      dirty=true;
    },
    trial(f:FieldPreview){return trialGlb(data,f,center,3.3/scale);},
    benchmark:()=>new Promise<number>(finish=>{
      if(!alive||trial)return finish(0);
      trial={start:performance.now(),frames:0,finish};
    }),
    textures:()=>{
      const seen=new Set<THREE.Texture>();
      const list:{src:string;label:string;size:string}[]=[];
      for(const part of parts)for(const [key,tex] of Object.entries(part)){
        if(!(tex instanceof THREE.Texture)||!tex.image||seen.has(tex)||list.length>=48)continue;
        seen.add(tex);
        const image=tex.image;
        if(!image.width||!image.height)continue;
        const c=document.createElement('canvas'),scale=Math.min(1,384/Math.max(image.width,image.height));
        c.width=Math.max(1,image.width*scale);c.height=Math.max(1,image.height*scale);
        try{
          c.getContext('2d')!.drawImage(image,0,0,c.width,c.height);
          list.push({src:c.toDataURL('image/png'),label:(part.name||'Material')+' · '+(key==='map'?'Base color':key.replace(/Map$/,'').replace(/^./,x=>x.toUpperCase())),size:image.width+' × '+image.height});
        }catch{/* Unsupported GPU-only texture. */}
      }
      return list;
    },
    // Temporarily move the existing canvas into the performance workspace.
    // Freeze the mixer at its current time and apply only reversible offsets.
    beginPerformance(slot: HTMLElement) {
      if (!alive || pane !== host) throw new Error('Preview unavailable');
      const originals = new Map<THREE.Object3D, THREE.Quaternion>();
      const visible = group.visible;
      const axes = {x:new THREE.Vector3(1,0,0), y:new THREE.Vector3(0,1,0), z:new THREE.Vector3(0,0,1)};
      const turn = new THREE.Quaternion();
      const move = (destination: HTMLElement) => {
        observer.disconnect();
        pane = destination;
        pane.appendChild(renderer.domElement);
        observer.observe(pane);
        resize();
      };
      group.visible = shadow.visible = true;
      move(slot);
      const restore = () => {
        originals.forEach((q,node) => node.quaternion.copy(q));
        dirty = true;
      };
      return {
        exportGlb(tracks:GuidedTrack[], duration:number) {
          if (!alive || pane !== slot) throw new Error('Preview unavailable');
          return animatedGlb(data, tracks.filter(t=>t.keys.length>=2).map(track=>{
            const joint=model.joints[track.index];
            const base=originals.get(joint);
            if(!base || track.index>=stats.bones)throw new Error('Missing joint');
            const name=joint.userData['name'];
            return {...track, node:gltf.parser.associations.get(joint)?.nodes,
              name:typeof name==='string'?name:joint.name, base:base.toArray()};
          }),duration);
        },
        pose(changes: {index:number; axis:'x'|'y'|'z'; degrees:number}[]) {
          if (!alive || pane !== slot) return;
          restore();
          for (const {index,axis,degrees} of changes) {
            const node = model.joints[index];
            if (!node || index >= stats.bones || !Number.isFinite(degrees)) continue;
            if (!originals.has(node)) originals.set(node,node.quaternion.clone());
            node.quaternion.multiply(turn.setFromAxisAngle(axes[axis],THREE.MathUtils.degToRad(degrees)));
          }
        },
        close() {
          if (!alive || pane !== slot) return;
          restore();
          group.visible=visible;shadow.visible=visible&&!flying;
          move(host);
        },
      };
    },
    review(): Review { return reviewModel(gltf.scene,gltf.animations); },
    motion(jointIndex:number,clipIndex:number) {
      return alive ? animation.motion(model.joints[jointIndex],clipIndex) : null;
    },
    sequence(index:number,posed:boolean,playing:boolean,maxSize=1600) {
      return poseStrip(this,index,stats.clipDurations[index],posed,playing,maxSize);
    },
    capture(maxSize=1600): string {
      if (!alive) throw new Error('Model preview closed');
      // Read pixels in this render pass, without retaining a drawing buffer
      // or advancing the clip during a posed comparison.
      draw();
      const canvas=renderer.domElement;
      const ratio=maxSize/Math.max(canvas.width,canvas.height);
      if(ratio>=1)return canvas.toDataURL('image/png');
      const thumb=document.createElement('canvas');
      thumb.width=Math.max(1,Math.round(canvas.width*ratio));
      thumb.height=Math.max(1,Math.round(canvas.height*ratio));
      const context=thumb.getContext('2d');
      if(!context)throw new Error('Capture unavailable');
      context.drawImage(canvas,0,0,thumb.width,thumb.height);
      return thumb.toDataURL('image/png');
    },
    reset() { angle('perspective'); },
    grid(value:boolean) { gridOn=value;grid.visible = value&&!flying; dirty = true; },
    rigTextures(enabled:boolean) { model.rigTextures(enabled); dirty=true; },
    wire(value:boolean) {
      model.shell.wireframe=value;
      parts.forEach(m => { if ('wireframe' in m) m.wireframe = value; });
      dirty = true;
    },
    editPart(index:number,part:import('./revisions').Part){
      const mesh=gltf.scene.children[index];
      if(!(mesh instanceof THREE.Mesh)||mesh.material!==parts[index])return;
      const [,hex,x,y,z,width,height,depth]=part;
      mesh.position.set(x,y,z);
      mesh.scale.set(width,height,depth);
      // Copper encodes its sRGB palette with a 2.2 exponent in the GLB.
      const material=parts[index];
      if('color' in material&&material.color instanceof THREE.Color){
        const channel=(offset:number)=>(parseInt(hex.slice(offset,offset+2),16)/255)**2.2;
        material.color.setRGB(channel(0),channel(2),channel(4));
      }
      dirty=true;
    },
    tint(index:number,color:string|null) { model.tint(index,color); dirty = true; },
    skeleton(visible:boolean) { rig.skeleton(visible); dirty = true; },
    highlightBone(index:number) { rig.highlightBone(index); dirty = true; },
    mesh(visible:boolean) { group.visible = shadow.visible = visible; dirty = true; },
    play(index:number,value:boolean) { frameClip(index);animation.play(index,value); dirty = true; },
    seek(index:number,seconds:number) { frameClip(index);animation.seek(index,seconds); dirty = true; },
    rest() { frameClip(-1);animation.rest(); dirty = true; },
    speed: animation.speed,
    time: animation.time,
  };
}
