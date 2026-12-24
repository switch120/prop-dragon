import * as THREE from 'three';

type Finding = { level: 'warning' | 'info' | 'error'; title: string; detail: string };
export interface Review {
  findings: Finding[];
  checks: { name: string; detail: string }[];
}

// Global allowances, not per mesh. A fragmented export must not multiply the cost.
const limits = {
  nodes: 4096, triangles: 100_000, materials: 4096, vertices: 100_000,
  clips: 256, tracks: 4096, keys: 80_000, values: 320_000,
};
const uvMaps = [
  'map', 'alphaMap', 'aoMap', 'normalMap', 'bumpMap', 'displacementMap', 'lightMap',
  'emissiveMap', 'roughnessMap', 'metalnessMap', 'clearcoatMap', 'clearcoatNormalMap',
  'clearcoatRoughnessMap', 'anisotropyMap', 'iridescenceMap', 'iridescenceThicknessMap',
  'sheenColorMap', 'sheenRoughnessMap', 'specularColorMap', 'specularIntensityMap',
  'transmissionMap', 'thicknessMap',
];
// GLTFLoader marks spline tracks because each key stores two tangents and a value.
type GltfTrack = THREE.KeyframeTrack & {
  createInterpolant?: { isInterpolantFactoryMethodGLTFCubicSpline?: boolean };
};

function label(name: string, fallback: string) {
  return name ? name.slice(0, 64).replace(/[\r\n\t]/g, ' ') : fallback;
}

/** Inspect only the decoded scene. Never advance a mixer, pose a skeleton or edit geometry. */
export function reviewModel(root: THREE.Object3D, clips: THREE.AnimationClip[]): Review {
  const remaining = { ...limits };
  const limited = new Set<string>();
  function take(kind: keyof typeof limits, requested: number) {
    const count = Math.min(remaining[kind], requested);
    if (count < requested) limited.add(kind);
    remaining[kind] -= count;
    return count;
  }

  // Aggregate by problem and keep one location even on a heavily damaged export.
  const issues = new Map<string, Finding & { count: number }>();
  function flag(level: Finding['level'], title: string, where: string, action: string) {
    const prior = issues.get(title);
    if (prior) prior.count++;
    else issues.set(title, { level, title, count: 1, detail: where + '. ' + action });
  }

  const geometries = new Set<THREE.BufferGeometry>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  function geometry(g: THREE.BufferGeometry, name: string) {
    if (geometries.has(g)) return;
    geometries.add(g);
    const pos = g.getAttribute('position');
    if (!pos || pos.itemSize !== 3 || !Number.isInteger(pos.count) || pos.count < 3) {
      flag('error', 'Missing or invalid positions', name, 'Export at least three XYZ vertices per mesh.');
      return;
    }
    const entries = g.index?.count ?? pos.count;
    if (!entries || entries % 3 || (g.index && g.index.itemSize !== 1)) {
      flag('error', 'Incomplete triangle data', name, 'Triangulate the mesh and rebuild its index buffer.');
      return;
    }
    const count = take('triangles', entries / 3);
    for (let i = 0; i < count; i++) {
      const j = 3 * i;
      const x = g.index ? g.index.getX(j) : j;
      const y = g.index ? g.index.getX(j + 1) : j + 1;
      const z = g.index ? g.index.getX(j + 2) : j + 2;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)
          || Math.min(x, y, z) < 0 || Math.max(x, y, z) >= pos.count) {
        flag('error', 'Invalid triangle indices', `${name}, face ${i + 1}`, 'Repair the reference to a missing vertex.');
        continue;
      }
      a.fromBufferAttribute(pos, x);
      b.fromBufferAttribute(pos, y);
      c.fromBufferAttribute(pos, z);
      const area = b.sub(a).cross(c.sub(a)).lengthSq();
      if (!Number.isFinite(area)) {
        flag('error', 'Non-finite vertex data', `${name}, face ${i + 1}`, 'Replace invalid coordinates before export.');
      } else if (area === 0) {
        flag('warning', 'Degenerate triangles', `${name}, face ${i + 1}`, 'Inspect the zero-area face and dissolve it if unintended.');
      }
    }
  }

  let maps = 0, skins = 0;
  function textures(mesh: THREE.Mesh, name: string) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const count = take('materials', materials.length);
    for (let i = 0; i < count; i++) {
      const material = materials[i];
      if (!material) continue;
      for (const slot of uvMaps) {
        const texture = Reflect.get(material, slot);
        if (!(texture instanceof THREE.Texture) || texture.mapping !== THREE.UVMapping) continue;
        maps++;
        const channel = texture.channel;
        const uv = mesh.geometry.getAttribute(channel === 0 ? 'uv' : 'uv' + channel);
        if (!uv || uv.itemSize !== 2 || uv.count !== mesh.geometry.getAttribute('position')?.count) {
          flag('warning', 'Missing or incomplete UVs', `${name}, ${slot} needs UV channel ${channel}`,
            'Export a UV pair per vertex or select a channel present on this mesh.');
        }
      }
    }
  }

  function skin(mesh: THREE.SkinnedMesh, name: string) {
    skins++;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const bones = mesh.skeleton?.bones;
    if (!bones?.length || !position || !Number.isInteger(position.count) || !skinIndex || !skinWeight
        || skinIndex.count !== position.count || skinWeight.count !== position.count
        || skinIndex.itemSize !== 4 || skinWeight.itemSize !== 4) {
      flag('error', 'Incomplete skin binding', name, 'Export a skeleton and four joint and weight slots per vertex.');
      return;
    }
    const count = take('vertices', position.count);
    for (let i = 0; i < count; i++) {
      let total = 0, badJoint = false, badWeight = false;
      for (let j = 0; j < 4; j++) {
        const weight = skinWeight.getComponent(i, j);
        const index = skinIndex.getComponent(i, j);
        total += weight;
        badWeight ||= !Number.isFinite(weight) || weight < 0;
        badJoint ||= !Number.isInteger(index) || index < 0 || index >= bones.length || !bones[index];
      }
      if (badJoint) {
        flag('error', 'Invalid bone indices', `${name}, vertex ${i + 1}`, 'Remap joint indices to this skin’s skeleton.');
      }
      if (badWeight || total <= 0) {
        flag('error', 'Invalid skin weights', `${name}, vertex ${i + 1}`, 'Assign finite, nonnegative influences with at least one positive weight.');
      } else if (Math.abs(total - 1) > 0.01) {
        flag('warning', 'Unnormalized skin weights', `${name}, vertex ${i + 1} sums to ${total.toFixed(3)}`,
          'Normalize its influences to a total of one.');
      }
    }
  }

  // Iterative traversal also bounds stack usage for deeply nested imports.
  const nodes = [root];
  const targets = new Set<string>();
  take('nodes', 1);
  if (root instanceof THREE.SkinnedMesh && root.skeleton) {
    const count = take('nodes', root.skeleton.bones.length);
    for (let i = 0; i < count; i++) {
      const name = root.skeleton.bones[i]?.name;
      if (name && name.length <= 256) targets.add(name);
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.name && node.name.length <= 256) targets.add(node.name);
    targets.add(node.uuid);
    const children = take('nodes', node.children.length);
    for (let j = 0; j < children; j++) nodes.push(node.children[j]);
    if (!(node instanceof THREE.Mesh)) continue;
    const name = label(node.name, 'Node ' + (i + 1));
    geometry(node.geometry, name);
    textures(node, name);
    if (node instanceof THREE.SkinnedMesh) skin(node, name);
  }

  let targetChecks = 0;
  const clipCount = take('clips', clips.length);
  for (let i = 0; i < clipCount; i++) {
    const clip = clips[i];
    const name = label(clip.name, 'Clip ' + (i + 1));
    if (!Number.isFinite(clip.duration) || clip.duration < 0) {
      flag('error', 'Invalid clip duration', name, 'Recalculate the duration from finite key times.');
    }
    const trackCount = take('tracks', clip.tracks.length);
    for (let j = 0; j < trackCount; j++) {
      const track = clip.tracks[j];
      const where = name + ' → ' + label(track.name, 'Track ' + (j + 1));
      // Only test direct glTF node bindings. Complex PropertyBinding paths may
      // address materials, bones or array entries outside the node-name index.
      const binding = track.name.length <= 256 &&
        /^([^.:\[\]\/]*)\.(position|scale|quaternion|morphTargetInfluences)$/.exec(track.name);
      if (binding && binding[1] && !limited.has('nodes') && binding[1] !== '-1') {
        targetChecks++;
        if (!targets.has(binding[1])) {
          flag('warning', 'Unresolved animation target', where, 'Check the target name against the loaded scene and rebind the track.');
        }
      }
      const times = track.times, values = track.values;
      const property = binding ? binding[2] : '';
      const width = property === 'quaternion' ? 4 : property === 'position' || property === 'scale' ? 3 : 0;
      const cubic = (track as GltfTrack).createInterpolant?.isInterpolantFactoryMethodGLTFCubicSpline;
      const stride = values.length / times.length;
      if (!times.length || !values.length || !Number.isInteger(stride) || (width && stride !== width * (cubic ? 3 : 1))) {
        flag('error', 'Incomplete keyframes', where, 'Restore a consistent number of values for every key.');
        continue;
      }
      const keys = take('keys', times.length);
      for (let k = 0; k < keys; k++) {
        const time = times[k];
        if (!Number.isFinite(time) || time < 0 || (k > 0 && time <= times[k - 1])) {
          flag('error', 'Invalid keyframe timing', `${where}, key ${k + 1}`,
            'Use finite, nonnegative key times in strictly increasing order.');
          break;
        }
      }
      if (keys > 0 && times[keys - 1] > clip.duration + 1e-5) {
        flag('warning', 'Keys past the clip duration', where, 'Extend the clip or trim its trailing keys.');
      }
      const length = take('values', values.length);
      for (let k = 0; k < length; k++) {
        if (!Number.isFinite(values[k])) {
          flag('error', 'Non-finite animation values', `${where}, value ${k + 1}`, 'Repair the curve and re-export the clip.');
          break;
        }
      }
      if (property === 'quaternion') {
        for (let k = cubic ? 4 : 0; k + 3 < length; k += stride) {
          if (values[k] === 0 && values[k+1] === 0 && values[k+2] === 0 && values[k+3] === 0) {
            flag('error', 'Zero rotation quaternion', where, 'Replace the zero quaternion with a valid rotation.');
            break;
          }
        }
      }
    }
  }

  const findings: Finding[] = Array.from(issues.values(), ({level, title, detail, count}) => ({
    level, title, detail: count > 1 ? `${count} occurrences. First example on ${detail}` : detail,
  }));
  if (limited.size) findings.unshift({
    level: 'info', title: 'Partial review',
    detail: `Reached the local limit for ${[...limited].join(', ')}. Inspect the remaining data in the source tool.`,
  });
  const used = (kind: keyof typeof limits) => limits[kind] - remaining[kind];
  const count = (n: number, item: string, plural = item + 's') => n + ' ' + (n === 1 ? item : plural);
  return { findings, checks: [
    { name: 'Geometry', detail: `${count(geometries.size, 'distinct geometry buffer')}, ${count(used('triangles'), 'base triangle')} inspected.` },
    { name: 'Textures', detail: `${count(maps, 'UV map assignment')} checked for matching channels and vertex counts.` },
    { name: 'Skinning', detail: `${count(skins, 'skinned mesh', 'skinned meshes')}, ${count(used('vertices'), 'vertex', 'vertices')} checked for weights and joint indices.` },
    { name: 'Animation', detail: `${count(clipCount, 'clip')}, ${count(used('tracks'), 'track')}, ${count(targetChecks, 'direct target lookup')}.` },
    { name: 'Scope', detail: 'Decoded scene only. Import can normalize weights. Gameplay contact, clipping and runtime performance were not measured.' },
  ] };
}
