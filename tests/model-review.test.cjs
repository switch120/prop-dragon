const { before, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
let THREE, reviewModel;

// Run only the browser's pure scene inspector, with no renderer, DOM or provider.
const mod = ts.transpileModule(readFileSync(join(__dirname, '../ui/model-review.ts'), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
before(async () => {
  THREE = await import('three');
  const review = {};
  new Function('exports', 'require', mod.outputText)(review, name => {
    assert.equal(name, 'three');
    return THREE;
  });
  reviewModel = review.reviewModel;
});
const triangle = () => new THREE.BufferGeometry().setAttribute('position',
  new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
const titles = result => result.findings.map(f => f.title);
const clip = (...tracks) => new THREE.AnimationClip('Wave', 1, tracks);
const move = (target, times = [0, 1]) =>
  new THREE.VectorKeyframeTrack(target + '.position', times, [0, 0, 0, 1, 2, 3]);

function puppet() {
  const mesh = new THREE.SkinnedMesh(triangle(), new THREE.MeshStandardMaterial());
  mesh.name = 'Shell';
  const bone = new THREE.Bone();
  bone.name = 'Wrist';
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  mesh.geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(12).fill(0), 4));
  mesh.geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
  return mesh;
}

test('valid scene is deterministic, preserves state and describes the scope of the review', () => {
  const mesh = puppet();
  const clips = [clip(move('Wrist'), move(mesh.uuid), move(''))];
  const model = new THREE.Group().add(mesh);
  const before = JSON.stringify([model, clips]);
  const result = reviewModel(model, clips);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(reviewModel(model, clips), result);
  assert.equal(JSON.stringify([model, clips]), before);
  assert.match(result.checks.find(c => c.name === 'Scope').detail, /clipping.*not measured/);
});

test('zero-area faces, invalid indices and unusable coordinates have distinct evidence', () => {
  const indexed = triangle().setIndex([0,0,2, 0,1,7]);
  const bad = triangle();
  bad.getAttribute('position').setX(0, NaN);
  const tiny = triangle().scale(1e-9, 1e-9, 1e-9);
  const root = new THREE.Group().add(new THREE.Mesh(indexed), new THREE.Mesh(indexed),
    new THREE.Mesh(tiny), new THREE.Mesh(bad));
  root.children[0].name = 'Casing';
  const result = reviewModel(root, []);
  assert.deepEqual(titles(result), ['Degenerate triangles', 'Invalid triangle indices', 'Non-finite vertex data']);
  assert.match(result.findings[0].detail, /^Casing, face 1/);
  assert.equal(result.findings[1].level, 'error');
  assert.match(result.findings[1].detail, /Casing, face 2/);
  assert.match(result.checks[0].detail, /4 base triangles/);
});

test('malformed geometry and incomplete skin data return actions without throwing', () => {
  const result = reviewModel(new THREE.Group().add(new THREE.SkinnedMesh(),
    new THREE.Mesh(triangle().setIndex([0,1]))), []);
  assert.deepEqual(titles(result), ['Missing or invalid positions', 'Incomplete skin binding', 'Incomplete triangle data']);
});

test('only UV-mapped textures need coordinates, including secondary channels and shared geometry', () => {
  const geometry = triangle().setAttribute('uv', new THREE.Float32BufferAttribute([0,0,1,0,0,1], 2));
  const normalMap = new THREE.Texture();
  normalMap.channel = 1;
  const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), normalMap });
  const root = new THREE.Group().add(
    new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ envMap: new THREE.Texture() })),
    new THREE.Mesh(geometry, [material]));
  const report = reviewModel(root, []);
  assert.deepEqual(titles(report), ['Missing or incomplete UVs']);
  assert.match(report.findings[0].detail, /normalMap needs UV channel 1/);
  geometry.setAttribute('uv1', geometry.getAttribute('uv'));
  assert.deepEqual(reviewModel(root, []).findings, []);
});

test('skin checks distinguish unmapped joints, negative, missing and unnormalized influences', () => {
  const mesh = puppet();
  mesh.geometry.getAttribute('skinWeight').setXYZW(0, 0,0,0,0).setXYZW(1, 1.2,-0.2,0,0).setX(2, 0.7);
  mesh.geometry.getAttribute('skinIndex').setX(2, 3);
  const result = reviewModel(mesh, []);
  assert.deepEqual(titles(result), ['Invalid skin weights', 'Invalid bone indices', 'Unnormalized skin weights']);
  assert.match(result.findings[0].detail, /2 occurrences.*Shell, vertex 1/);
  assert.match(result.findings[1].detail, /vertex 3/);
  assert.equal(result.findings[2].level, 'warning');
  mesh.geometry.setAttribute('skinWeight', new THREE.Uint8BufferAttribute([255,0,0,0, 255,0,0,0, 255,0,0,0], 4, true));
  mesh.geometry.getAttribute('skinIndex').setX(2, 0);
  assert.deepEqual(reviewModel(mesh, []).findings, []);
});

test('non-finite key values, duplicate times, late keys and missing node bindings are reported', () => {
  const model = puppet();
  const bad = move('Wrist');
  bad.values[1] = Infinity;
  const result = reviewModel(model, [
    clip(move('Missing'), move('Wrist', [0, 0]), move('Wrist', [0, 2]), bad),
    clip(move('.bones[Wrist]'), move('Scene/Wrist')),
  ]);
  assert.deepEqual(titles(result), ['Unresolved animation target', 'Invalid keyframe timing',
    'Keys past the clip duration', 'Non-finite animation values']);
  assert.match(result.findings[0].detail, /Wave.*Missing.position/);
  assert.match(result.findings[1].detail, /key 2/);
});

test('rotation validation distinguishes cubic tangents from zero-valued keyframes', () => {
  const model = puppet();
  const spline = new THREE.QuaternionKeyframeTrack('Wrist.quaternion', [0], [0,0,0,0, 0,0,0,1, 0,0,0,0]);
  spline.createInterpolant = Object.assign(() => {}, {isInterpolantFactoryMethodGLTFCubicSpline:true});
  assert.deepEqual(reviewModel(model, [clip(spline)]).findings, []);
  spline.values[7] = 0;
  const broken = clip(spline, new THREE.VectorKeyframeTrack('Wrist.scale', [0], [1, 1]));
  broken.duration = NaN;
  assert.deepEqual(titles(reviewModel(model, [broken])),
    ['Invalid clip duration', 'Zero rotation quaternion', 'Incomplete keyframes']);
});

test('bounded traversal marks partial coverage and skips absent-target claims for unseen nodes', () => {
  const root = new THREE.Group();
  for (let i = 0; i < 4100; i++) root.add(new THREE.Object3D());
  root.children.at(-1).name = 'Last';
  const result = reviewModel(root, [clip(move('Last'))]);
  assert.deepEqual(titles(result), ['Partial review']);
  assert.match(result.findings[0].detail, /nodes/);
});

test('a large damaged index stays within the face budget and aggregates repeated findings', () => {
  const geometry = triangle().setIndex(new THREE.Uint32BufferAttribute(new Uint32Array(300003), 1));
  const result = reviewModel(new THREE.Mesh(geometry), []);
  assert.deepEqual(titles(result), ['Partial review', 'Degenerate triangles']);
  assert.match(result.findings[0].detail, /triangles/);
  assert.match(result.findings[1].detail, /100000 occurrences/);
});
