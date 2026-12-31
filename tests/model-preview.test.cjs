const {before, test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const ts = require('typescript');
let THREE, flyCamera, inspectModel, frame, playback, rigOverlay, poseStrip, resizePreview;

// Exercise the same Three.js scene, mixer and camera math without WebGL.
const source = readFileSync(join(__dirname, '../ui/model-preview.ts'), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
before(async () => {
  THREE = await import('three');
  const preview = {};
  new Function('exports', 'require', js.outputText)(preview, name => {
    assert.equal(name, 'three');
    return THREE;
  });
  ({flyCamera, inspectModel, frame, playback, rigOverlay, poseStrip, resizePreview} = preview);
});
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected);
}

test('free fly covers 2.25 preview units per second and 9.5 boosted with bounded, normalized steps',()=>{
  function flight(keys,hz){
    const camera=new THREE.PerspectiveCamera(),move=new THREE.Vector3();
    for(let i=0;i<hz;i++)flyCamera(camera,new Set(keys),1/hz,move);
    return camera.position;
  }
  near(flight(['KeyW'],60).z,-2.25);
  near(flight(['KeyD','KeyQ'],30).length(),2.25);
  near(flight(['KeyW','KeyA','ShiftLeft'],120).length(),9.5);
  near(flight(['KeyE','ShiftRight'],60).y,9.5);
  near(flight(['KeyS'],1).z,2.25*.08);
});

function fixture() {
  const root = new THREE.Group();
  const base = new THREE.Bone();
  base.name = 'Base';
  const hand = new THREE.Bone();
  hand.name = 'Hand';
  hand.position.set(0, 1, 0);
  const socket = new THREE.Object3D();
  socket.name = 'ToolSocket';
  socket.position.set(0.25, 0, 0);
  hand.add(socket);
  base.add(hand);
  const map = new THREE.Texture();
  const first = new THREE.MeshStandardMaterial({name:'Copper', color:0xc07a21, map});
  const second = new THREE.MeshStandardMaterial({name:'Steel', map, normalMap:new THREE.Texture()});
  const box = new THREE.BoxGeometry(2, 3, 4);
  const count = box.getAttribute('position').count;
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i*4] = 1;
  box.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  box.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const body = new THREE.SkinnedMesh(box, first);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), second);
  plate.geometry.deleteAttribute('uv');
  root.add(body, plate, base);
  root.updateMatrixWorld(true);
  body.bind(new THREE.Skeleton([base,hand]));
  const clips = [
    new THREE.AnimationClip('Lift', 1, [
      new THREE.VectorKeyframeTrack('Hand.position', [0,1], [0,2,0, 0,4,0]),
    ]),
    new THREE.AnimationClip('Slide', 2, [
      new THREE.VectorKeyframeTrack('Base.position', [0,2], [0,0,0, 2,0,0]),
    ]),
  ];
  return {root, hand, base, socket, clips, first, second, map};
}

test('original joint display names do not replace the mixer binding',()=>{
  const {root,clips,socket}=fixture();
  socket.userData.name='Tool.Socket';
  const model=inspectModel(root,clips);
  assert.equal(model.stats.boneNames.at(-1),'Tool.Socket');
  assert.equal(socket.name,'ToolSocket');
  model.dispose();
});
test('three matched poses restore the playing clip and the rest pose even if capture fails',()=>{
  const {root,clips,hand}=fixture();
  const mixer=playback(root,clips);
  const viewer={...mixer,capture:()=> 'data:image/png,'+hand.position.y};
  mixer.seek(0,.17);mixer.play(0,true);
  const frames=poseStrip(viewer,0,1,true,true);
  assert.deepEqual(frames.map(f=>f.time),[.25,.5,.75]);
  assert.deepEqual(frames.map(f=>f.image),['data:image/png,2.5','data:image/png,3','data:image/png,3.5']);
  near(mixer.time(),.17);mixer.advance(.3);near(mixer.time(),.47);
  mixer.rest();
  assert.throws(()=>poseStrip({...viewer,capture:()=>''},0,1,false,false));
  near(hand.position.y,1);near(mixer.time(),0);
  mixer.dispose();
});
test('statistics preserve scene units, count unique textures and separate sockets from bones', () => {
  const {root, clips, first, second, map} = fixture();
  const model = inspectModel(root, clips);
  assert.deepEqual(model.stats, {
    triangles:24, meshes:2, bones:2, skinned:1, materials:2, uvMeshes:1, textured:2,
    dimensions:[2,3,4], boneNames:['Base','Hand','ToolSocket'], materialNames:['Copper','Steel'],
    clips:['Lift','Slide'], clipDurations:[1,2],
  });
  const original = first.color.clone();
  const other = second.color.clone();
  model.tint(0,'#cf3456');
  assert.equal(first.color.getHex(),0xcf3456);
  model.tint(0,'#114fc0');
  model.tint(0,null);
  assert.ok(original.equals(first.color));
  assert.ok(other.equals(second.color));
  assert.equal(first.map,map);
  let disposals = 0;
  map.addEventListener('dispose',()=>disposals++);
  model.dispose();
  assert.equal(disposals,1);
});

test('scrubbing displays the actual end pose, playback resumes and loops, rest restores transforms', () => {
  const {root,hand,base,clips} = fixture();
  const player = playback(root,clips);
  player.seek(0,2);
  assert.equal(player.time(),1);
  assert.equal(hand.position.y,4);
  assert.equal(player.advance(0.2),false);
  player.play(0,true);
  player.speed(2);
  player.advance(0.125);
  near(player.time(),0.25);
  near(hand.position.y,2.5);
  player.play(0,false);
  player.advance(0.5);
  near(player.time(),0.25);
  player.seek(1,1.5);
  near(hand.position.y,1);
  near(base.position.x,1.5);
  player.rest();
  near(base.position.x,0);
  near(player.time(),0);
  player.dispose();
});

test('selected socket follows animation in world space with the mesh and skeleton hidden', () => {
  const {root,clips} = fixture();
  const model = inspectModel(root,clips);
  const player = playback(root,clips);
  const rig = rigOverlay(model.joints,1);
  const [lines,dots,marker] = rig.overlay.children;
  assert.ok(rig.overlay.children.every(obj => !obj.material.depthTest && !obj.material.depthWrite));
  root.position.set(2,1,0);
  root.scale.setScalar(0.5);
  root.visible = false;
  rig.highlightBone(2);
  player.seek(0,1);
  rig.update(root);
  assert.equal(marker.visible,true);
  assert.equal(lines.visible,false);
  assert.deepEqual(marker.position.toArray(),[2.125,3,0]);
  rig.skeleton(true);
  player.seek(0,0);
  rig.update(root);
  assert.equal(dots.visible,true);
  assert.equal(lines.geometry.index.count,4);
  assert.deepEqual(marker.position.toArray(),[2.125,2,0]);
  rig.highlightBone(-1);
  assert.equal(marker.visible,false);
  rig.dispose();
  player.dispose();
  model.dispose();
});

test('joint travel measures a return path in source units and restores the imported rest pose', () => {
  const {root,hand,socket,clips} = fixture();
  const display = new THREE.Group();
  display.scale.setScalar(0.25);
  display.position.set(7,4,-6);
  display.add(root);
  root.scale.set(1,2,1);
  clips.push(new THREE.AnimationClip('Return', 1, [
    new THREE.VectorKeyframeTrack('Hand.position', [0,0.5,1], [0,1,0, 0,4,0, 0,1,0]),
  ]));
  const player = playback(root,clips);
  const result = player.motion(socket,2);
  assert.equal(result.samples,25);
  assert.equal(result.duration,1);
  near(result.distance,12);
  near(result.displacement,0);
  assert.deepEqual(hand.position.toArray(),[0,1,0]);
  assert.equal(player.advance(0.2),false);
  assert.equal(player.time(),0);
  player.dispose();
});

test('measuring current and alternate clips preserves elapsed pose, playback speed and paused endpoint', () => {
  const {root,hand,base,socket,clips} = fixture();
  const player = playback(root,clips);
  player.speed(1.5);
  player.play(0,true);
  player.advance(0.25);
  const elapsed = player.time();
  const pose = hand.position.clone();
  near(elapsed,0.375);
  for (const clip of [0,1]) {
    const result = player.motion(socket,clip);
    near(result.distance,2);
    near(result.displacement,2);
    assert.equal(player.time(),elapsed);
    assert.ok(hand.position.equals(pose));
    near(base.position.x,0);
  }
  assert.equal(player.advance(0.125),true);
  near(player.time(),elapsed + 0.125 * 1.5);
  player.seek(1,2);
  player.motion(hand,0);
  assert.equal(player.advance(1),false);
  near(player.time(),2);
  near(base.position.x,2);
  near(hand.position.y,1);
  player.dispose();
});

test('unavailable and oversized motion probes preserve the paused action', () => {
  const {root,hand,clips} = fixture();
  clips.push(new THREE.AnimationClip('Too many tracks',1,Array(1025).fill(clips[0].tracks[0])));
  const player = playback(root,clips);
  player.seek(0,0.5);
  assert.equal(player.motion(undefined,0),null);
  assert.equal(player.motion(hand,-1),null);
  assert.equal(player.motion(new THREE.Bone(),0),null);
  assert.equal(player.motion(hand,2),null);
  near(player.time(),0.5);
  near(hand.position.y,3);
  assert.equal(player.advance(0.25),false);
  player.dispose();
});

test('first model has a framed thumbnail even when the viewer is hidden during connection', () => {
  const camera = new THREE.PerspectiveCamera(32,1,0.01,250);
  const bounds = new THREE.Box3(new THREE.Vector3(-.6,-1.65,-.6),new THREE.Vector3(.6,1.65,.6));
  const sizes = [], renderer = {setSize:(w,h)=>sizes.push([w,h])};
  const pane = {clientWidth:0,clientHeight:0};
  const fit = ()=>frame(camera,new THREE.Vector3(),bounds,'perspective');
  resizePreview(camera,renderer,pane,fit,true);
  assert.deepEqual(sizes,[[144,144]]);
  camera.updateMatrixWorld(true);
  for(const corner of [bounds.min,bounds.max]){
    const point = corner.clone().project(camera);
    assert.ok(Math.abs(point.x)<1 && Math.abs(point.y)<1 && Math.abs(point.z)<1);
  }
  pane.clientWidth=340;pane.clientHeight=510;
  resizePreview(camera,renderer,pane,fit);
  near(camera.aspect,340/510);
  pane.clientHeight=0;
  resizePreview(camera,renderer,pane,fit);
  assert.deepEqual(sizes,[[144,144],[340,510]]);
  near(camera.aspect,340/510);
});

test('every preset frames all corners of an offset model in portrait and landscape panes', () => {
  const bounds = new THREE.Box3(new THREE.Vector3(4,-3,0),new THREE.Vector3(7,1,0.5));
  const target = new THREE.Vector3();
  for (const aspect of [0.42,1.9]) {
    const camera = new THREE.PerspectiveCamera(32,aspect,0.01,250);
    const views = { front:[0,0,1], back:[0,0,-1], left:[-1,0,0], right:[1,0,0], top:[0,1,0], perspective:null };
    for (const [angle,axis] of Object.entries(views)) {
      frame(camera,target,bounds,angle);
      camera.updateMatrixWorld(true);
      if (axis) near(camera.position.clone().sub(target).normalize().dot(new THREE.Vector3(...axis)),1);
      for (const x of [4,7]) for (const y of [-3,1]) for (const z of [0,0.5]) {
        const corner = new THREE.Vector3(x,y,z).project(camera);
        assert.ok(Math.abs(corner.x)<=0.8 && Math.abs(corner.y)<=0.8 && Math.abs(corner.z)<=1,angle);
      }
    }
  }
});

test('rig inspection preserves shared materials, groups, textures and preview tints',()=>{
  const map=new THREE.Texture(), part=new THREE.MeshStandardMaterial({map});
  const group=[part,new THREE.MeshStandardMaterial()];
  const a=new THREE.Mesh(new THREE.BoxGeometry(),part),b=new THREE.Mesh(a.geometry,group);
  const model=inspectModel(new THREE.Group().add(a,b),[]);
  model.tint(0,'#123456');
  model.rigTextures(false);
  assert.equal(a.material.map,null);
  assert.ok(a.material.transparent&&a.material.opacity<1);
  assert.deepEqual(b.material,[a.material,a.material]);
  model.rigTextures(false);
  model.rigTextures(true);
  assert.equal(a.material,part);
  assert.equal(b.material,group);
  assert.equal(part.map,map);
  assert.equal(part.color.getHexString(),'123456');
  let disposed=0;
  model.shell.addEventListener('dispose',()=>disposed++);
  model.rigTextures(false);
  model.dispose();
  assert.equal(a.material,part);
  assert.equal(disposed,1);
});
