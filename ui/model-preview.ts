import * as THREE from 'three';

// Every preview is normalized to 3.3 units across its longest side.
// A normal flight crosses that distance in about 1.5 seconds.
export function flyCamera(camera:THREE.Camera,keys:ReadonlySet<string>,elapsed:number,move:THREE.Vector3){
  const k=(code:string)=>Number(keys.has('Key'+code));
  move.set(k('D')-k('A'),0,k('S')-k('W')).applyQuaternion(camera.quaternion);
  move.y+=k('E')-k('Q');
  const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?9.5:2.25;
  camera.position.addScaledVector(move.normalize(),speed*Math.min(.08,Math.max(0,elapsed)));
}

export function meshTriangles(mesh:THREE.Mesh){
  return Math.floor((mesh.geometry.index?.count??mesh.geometry.attributes.position?.count??0)/3)*
    (mesh instanceof THREE.InstancedMesh?mesh.count:1);
}

export interface ModelInfo {
  triangles: number;
  meshes: number;
  bones: number;
  materials: number;
  clips: string[];
  clipDurations: number[]; // seconds
  materialNames: string[];
  boneNames: string[]; // real joints first, followed by named socket nodes
  textured: number; // distinct textures, including normal and other non-color maps
  uvMeshes: number;
  skinned: number;
  dimensions: [number, number, number]; // original scene units, before display scaling
}

export function inspectModel(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
  const surfaces = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const materials = new Set<THREE.Material>();
  const geometry = new Set<THREE.BufferGeometry>();
  const textures = new Set<THREE.Texture>();
  const skins = new Set<THREE.Skeleton>();
  const bones: THREE.Object3D[] = [], sockets: THREE.Object3D[] = [];
  let meshes = 0, triangles = 0, uvMeshes = 0, skinned = 0;
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      surfaces.set(obj,obj.material);
      geometry.add(obj.geometry);
      const parts = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const part of parts) materials.add(part);
      meshes++;
      triangles += meshTriangles(obj);
      if (obj.geometry.hasAttribute('uv')) uvMeshes++;
      if (obj instanceof THREE.SkinnedMesh) {
        skinned++;
        skins.add(obj.skeleton);
        // Its rest bounding sphere might not contain the animated geometry.
        obj.frustumCulled = false;
      }
    } else if (obj instanceof THREE.Bone) {
      bones.push(obj);
    } else if (obj !== root && obj.name && (obj.parent instanceof THREE.Bone ||
               /socket|attach|mount|grip|muzzle|hardpoint/i.test(obj.name))) {
      sockets.push(obj);
    }
  });
  const parts = [...materials];
  const originals = parts.map(part => {
    for (const value of Object.values(part)) if (value instanceof THREE.Texture) textures.add(value);
    return 'color' in part && part.color instanceof THREE.Color ? part.color.clone() : null;
  });
  // Skinned bounds require every joint's world matrix, including siblings
  // visited after the meshes in the glTF scene.
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root, true);
  const joints = [...bones, ...sockets];
  const stats: ModelInfo = {
    triangles, meshes, uvMeshes, skinned, bones: bones.length,
    materials: parts.length, textured: textures.size,
    materialNames: parts.map((part, i) => part.name || 'Material ' + (i + 1)),
    // Three.js sanitizes track targets (Socket.Tool becomes SocketTool).
    // Keep original names in review evidence without disrupting bindings.
    boneNames: joints.map((joint, i) => {
      const original = joint.userData['name'];
      return typeof original === 'string' && original ? original : joint.name || 'Bone ' + (i + 1);
    }),
    clips: clips.map((clip, i) => clip.name || 'Clip ' + (i + 1)),
    clipDurations: clips.map(clip => Math.max(0, clip.duration)),
    dimensions: bounds.getSize(new THREE.Vector3()).toArray(),
  };
  function tint(index: number, color: string | null) {
    const part = parts[index], original = originals[index];
    if (!original || !('color' in part) || !(part.color instanceof THREE.Color)) return;
    if (color === null) part.color.copy(original);
    else part.color.setStyle(color);
  }
  // Swap the whole surface so normal, emissive and vertex colors disappear too.
  // Keep material arrays intact for grouped geometry and restore exact references.
  const shell=new THREE.MeshStandardMaterial({color:0x758799,roughness:.92,transparent:true,opacity:.45});
  let textured=true;
  function rigTextures(enabled:boolean){
    if(textured===enabled)return;
    textured=enabled;
    surfaces.forEach((original,mesh)=>{
      mesh.material=enabled?original:Array.isArray(original)?original.map(()=>shell):shell;
    });
  }
  function dispose() {
    rigTextures(true);
    surfaces.clear();
    shell.dispose();
    geometry.forEach(g => g.dispose());
    skins.forEach(s => s.dispose());
    // Texture.dispose releases the GPU object, but not decoded ImageBitmaps.
    const images=new Set([...textures].map(t=>t.image));
    textures.forEach(t => t.dispose());
    if(typeof ImageBitmap!=='undefined')for(const image of images){
      if(image instanceof ImageBitmap)image.close();
    }
    materials.forEach(m => m.dispose());
  }
  return { stats, parts, joints, bounds, tint, shell, rigTextures, dispose };
}

/** Keep the mixer's local clip time as the sole timeline, including during scrubs. */
export function playback(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
  const mixer = new THREE.AnimationMixer(root);
  let action: THREE.AnimationAction | undefined;
  let playing = false;
  function select(index: number) {
    const clip = clips[index];
    if (!clip) return;
    if (action?.getClip() !== clip) {
      action?.stop();
      action = mixer.clipAction(clip).reset().play();
    }
    return action;
  }
  function play(index: number, enabled: boolean) {
    const next = select(index);
    if (!next) return;
    playing = enabled && next.getClip().duration > 0;
    mixer.update(0);
  }
  function seek(index: number, seconds: number) {
    const next = select(index);
    if (!next) return;
    playing = false;
    next.time = THREE.MathUtils.clamp(Number.isFinite(seconds) ? seconds : 0, 0, next.getClip().duration);
    // An update with zero delta evaluates the last key exactly instead of
    // wrapping a repeating clip to zero on a seek to its final frame.
    mixer.update(0);
  }
  function rest() {
    playing = false;
    action?.stop(); // restores original node transforms and morph weights
    action = undefined;
  }
  function advance(seconds: number) {
    if (!playing || !mixer.timeScale || !(seconds > 0)) return false;
    mixer.update(seconds);
    return true;
  }
  function motion(joint: THREE.Object3D | undefined, clipIndex: number) {
    const clip = clips[clipIndex];
    if (!joint || !clip || !Number.isFinite(clip.duration) || clip.duration <= 0 ||
        !clip.tracks.length || clip.tracks.length > 1024) return null;
    let values = 0;
    for (const track of clip.tracks) {
      values += track.values.length;
      if (!track.times.length || values > 1_000_000 || track.values.length > track.times.length * 256) return null;
    }
    // Include the imported scene root but exclude its display-only parent.
    // Evaluating just this chain avoids reskinning the mesh at each sample.
    const chain: THREE.Object3D[] = [];
    for (let node: THREE.Object3D | null = joint; node; node = node.parent) {
      if (chain.length >= 256) return null;
      chain.push(node);
      if (node === root) break;
    }
    if (chain.at(-1) !== root) return null;
    const samples = 25, duration = clip.duration;
    const matrix = new THREE.Matrix4();
    const point = new THREE.Vector3(), start = new THREE.Vector3(), last = new THREE.Vector3();
    const saved = action, elapsed = saved?.time ?? 0;
    const probe = mixer.clipAction(clip);
    let distance = 0;
    try {
      if (probe !== saved) {
        saved?.stop();
        probe.reset().play();
      }
      for (let i = 0; i < samples; i++) {
        probe.time = duration * (i / (samples - 1));
        mixer.update(0);
        point.set(0,0,0);
        for (const node of chain) {
          point.applyMatrix4(node.matrixAutoUpdate
            ? matrix.compose(node.position,node.quaternion,node.scale) : node.matrix);
        }
        if (!i) start.copy(point);
        else distance += point.distanceTo(last);
        last.copy(point);
      }
      const displacement = point.distanceTo(start);
      return Number.isFinite(distance + displacement) ? { distance, displacement, samples, duration } : null;
    } finally {
      if (probe !== saved) {
        probe.stop();
        saved?.play();
      }
      if (saved) {
        saved.time = elapsed;
        mixer.update(0);
      }
    }
  }
  return {
    play, seek, rest, advance, motion,
    // Prime mixer bindings without playing any action or changing the current pose.
    warm(){
      if(clips.length>512||clips.reduce((sum,c)=>sum+c.tracks.length,0)>32000)
        throw Error('Large animation library. Preview one clip at a time.');
      for(const clip of clips)mixer.clipAction(clip);
      return clips.length;
    },
    time: () => action?.time ?? 0,
    speed(scale: number) { mixer.timeScale = Number.isFinite(scale) ? scale : 1; },
    dispose() { rest(); mixer.uncacheRoot(root); },
  };
}

// Render three matched poses without changing the active clip, speed or play state.
export function poseStrip(viewer: {
  time(): number; seek(index: number,time: number): void; play(index: number,playing: boolean): void;
  rest(): void; capture(maxSize?:number): string;
}, clip: number, duration: number, posed: boolean, playing: boolean, maxSize=1600) {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const saved = viewer.time();
  try {
    return [0.25, 0.5, 0.75].map(ratio => {
      const time = ratio * duration;
      viewer.seek(clip, time);
      const image = viewer.capture(maxSize);
      if (!image.startsWith('data:image/png')) throw new Error('Could not capture frame');
      return { image, time };
    });
  } finally {
    if (!posed) viewer.rest();
    else {
      viewer.seek(clip, saved);
      if (playing) viewer.play(clip, true);
    }
  }
}

export function resizePreview(camera:THREE.PerspectiveCamera, renderer:Pick<THREE.WebGLRenderer,'setSize'>,
  pane:Pick<HTMLElement,'clientWidth'|'clientHeight'>, fit?:()=>void, initial=false){
  let w=pane.clientWidth, h=pane.clientHeight;
  if(!w||!h){
    // The project dialog can hide the viewer when the first local thumbnail
    // is captured. Frame it once, then keep the last size while hidden.
    if(!initial)return false;
    w=h=144;
  }
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  renderer.setSize(w,h);
  fit?.();
  return true;
}

/** Fit all eight corners after projection, with a margin in both pane dimensions. */
export function frame(camera: THREE.PerspectiveCamera, target: THREE.Vector3, bounds: THREE.Box3, name: string) {
  const view = new THREE.Vector3();
  switch (name) {
    case 'front': view.set(0, 0, 1); break;
    case 'back': view.set(0, 0, -1); break;
    case 'left': view.set(-1, 0, 0); break;
    case 'right': view.set(1, 0, 0); break;
    // Stay just off the OrbitControls pole, with -Z at the top.
    case 'top': view.set(0, 1, 0.00001); break;
    default: view.set(3.9, 2.2, 7.1);
  }
  view.normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, view).normalize();
  const up = new THREE.Vector3().crossVectors(view, right);
  const halfSize = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  bounds.getCenter(target);
  const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let distance = 0.3;
  for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) {
    const corner = new THREE.Vector3(x,y,z).multiply(halfSize);
    const extent = Math.max(Math.abs(corner.dot(right)) / camera.aspect, Math.abs(corner.dot(up)));
    distance = Math.max(distance, corner.dot(view) + Math.max(camera.near * 2, extent / (0.79 * tangent)));
  }
  camera.far = Math.max(250, distance * 3);
  camera.updateProjectionMatrix();
  camera.position.copy(view).multiplyScalar(distance).add(target);
  camera.lookAt(target);
  return distance;
}

/** Render a separate world-space overlay so hiding the mesh never hides the rig. */
export function rigOverlay(joints: THREE.Object3D[], pixelRatio: number) {
  const overlay = new THREE.Group();
  const positions = new THREE.Float32BufferAttribute(new Float32Array(3 * joints.length), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  const indices = new Map(joints.map((joint, i) => [joint, i]));
  const edges: number[] = [];
  joints.forEach((joint, i) => {
    let parent = joint.parent;
    while (parent && !indices.has(parent)) parent = parent.parent;
    if (parent) edges.push(indices.get(parent)!, i);
  });
  const style = { depthTest: false, depthWrite: false, transparent: true, toneMapped: false, fog: false };
  const lines = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', positions).setIndex(edges),
    new THREE.LineBasicMaterial({ ...style, color: 0x64e9ff }),
  );
  const dots = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', positions),
    new THREE.PointsMaterial({ ...style, color: 0xe6fbff, size: 4, sizeAttenuation: false }),
  );
  const marker = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0,0,0], 3)),
    new THREE.ShaderMaterial({
      ...style,
      uniforms: { diameter: { value: 22 * pixelRatio } },
      vertexShader: 'uniform float diameter; void main(){ gl_PointSize=diameter; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'void main(){ float r=length(gl_PointCoord*2.0-1.0); if(r>1.0) discard; vec3 ink=vec3(0.08,0.12,0.15); vec3 gold=vec3(1.0,0.72,0.18); gl_FragColor=vec4((r<0.31||(r>0.62&&r<0.88))?gold:ink,1.0); }',
    }),
  );
  overlay.renderOrder = 100;
  for (const [i, item] of [lines, dots, marker].entries()) {
    item.visible = false;
    item.frustumCulled = false;
    item.renderOrder = 100 + i;
    overlay.add(item);
  }
  let selected: THREE.Object3D | undefined;
  const tmp = new THREE.Vector3();
  function update(model: THREE.Object3D) {
    if (!lines.visible && !selected) return;
    model.updateMatrixWorld(true);
    if (lines.visible) {
      for (let i = 0; i < joints.length; i++) {
        tmp.setFromMatrixPosition(joints[i].matrixWorld);
        positions.setXYZ(i, tmp.x, tmp.y, tmp.z);
      }
      positions.needsUpdate = true;
    }
    if (selected) marker.position.setFromMatrixPosition(selected.matrixWorld);
  }
  return {
    overlay, update,
    skeleton(visible: boolean) { lines.visible = dots.visible = visible; },
    highlightBone(index: number) {
      selected = joints[index];
      marker.visible = !!selected;
    },
    dispose() {
      overlay.removeFromParent();
      for (const item of [lines, dots, marker]) {
        item.geometry.dispose();
        item.material.dispose();
      }
    },
  };
}
