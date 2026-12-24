/** Narrow, lossless edits for embedded GLB 2.0 models. Never reads a resource URL. */
export type Edit = {
  kind: 'material' | 'scale' | 'tempo';
  target: number;
  color: string;
  factor: number;
  roughness: number;
  metallic: number;
};

type Row = Record<string, unknown>;
const maxFile = 256 * 1024 * 1024;
const maxJson = 16 * 1024 * 1024;
const safeExtensions = new Set([
  'KHR_materials_unlit', 'KHR_texture_transform', 'KHR_materials_emissive_strength',
]);
const componentBytes = new Map([[5120,1],[5121,1],[5122,2],[5123,2],[5125,4],[5126,4]]);
const dimensions = new Map([['SCALAR',1],['VEC2',2],['VEC3',3],['VEC4',4],['MAT2',2],['MAT3',3],['MAT4',4]]);

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function row(value: unknown): Row {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Invalid GLB object.');
  return value as Row;
}

function list(value: unknown): unknown[] {
  if (value === undefined) return [];
  check(Array.isArray(value), 'Invalid GLB array.');
  return value;
}

function natural(value: unknown): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0, 'Invalid GLB index or count.');
  return value;
}

function index(value: unknown, entries: unknown[]): number {
  const id = natural(value);
  check(id < entries.length, 'GLB reference is out of bounds.');
  return id;
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function validateFields(data: unknown, depth = 0): void {
  check(depth <= 64, 'GLB document is too deeply nested.');
  if (typeof data === 'number') check(Number.isFinite(data), 'Non-finite GLB number.');
  if (!data || typeof data !== 'object') return;
  if (Array.isArray(data)) {
    for (const child of data) validateFields(child, depth + 1);
    return;
  }
  for (const [key, value] of Object.entries(data)) {
    if (key === 'uri') {
      check(typeof value === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(value),
        'Only embedded image data is supported. Remove external references.');
    }
    if (key === 'extensions' || key === 'extensionsUsed' || key === 'extensionsRequired') {
      const names = key === 'extensions' ? Object.keys(row(value)) : list(value);
      check(names.every(n => typeof n === 'string' && safeExtensions.has(n)), 'Unsupported GLB extension.');
    }
    validateFields(value, depth + 1);
  }
}

export function parse(bytes: Buffer) {
  check(Buffer.isBuffer(bytes) && bytes.length >= 28 && bytes.length <= maxFile &&
    bytes.readUInt32LE(0) === 0x46546c67 && bytes.readUInt32LE(4) === 2 &&
    bytes.readUInt32LE(8) === bytes.length, 'Expected a complete GLB 2.0 file up to 256 MiB.');
  const length = bytes.readUInt32LE(12);
  const next = 20 + length;
  check(length > 0 && length <= maxJson && length % 4 === 0 && next + 8 <= bytes.length &&
    bytes.readUInt32LE(16) === 0x4e4f534a, 'Invalid GLB JSON chunk.');
  const bin = bytes.subarray(next + 8);
  check(bin.length % 4 === 0 && bytes.readUInt32LE(next) === bin.length &&
    bytes.readUInt32LE(next + 4) === 0x004e4942, 'Expected one complete binary chunk.');
  let decoded: unknown;
  try {
    decoded = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, next)));
  } catch {
    throw new Error('Unreadable GLB metadata.');
  }
  const doc = row(decoded);
  validateFields(doc);
  check(row(doc.asset).version === '2.0', 'Unsupported glTF version.');
  const buffers = list(doc.buffers).map(row);
  check(buffers.length === 1 && buffers[0].uri === undefined, 'Expected one embedded binary buffer.');
  const dataLength = natural(buffers[0].byteLength);
  check(dataLength > 0 && bin.length >= dataLength && bin.length - dataLength < 4, 'Invalid GLB binary length.');
  const views = list(doc.bufferViews).map(row);
  const accessors = list(doc.accessors).map(row);
  const materials = list(doc.materials).map(row);
  const clips = list(doc.animations).map(row);
  const meshes = list(doc.meshes).map(row);
  const nodes = list(doc.nodes).map(row);
  const scenes = list(doc.scenes).map(row);
  const skins = list(doc.skins).map(row);
  const images = list(doc.images).map(row);
  const textures = list(doc.textures).map(row);
  const textureSamplers = list(doc.samplers);
  check(meshes.length && nodes.length && scenes.length, 'Expected a scene with meshes.');
  for (const view of views) {
    check(view.buffer === 0 && natural(view.byteLength) > 0 &&
      natural(view.byteOffset ?? 0) + natural(view.byteLength) <= dataLength, 'Invalid GLB buffer view.');
    if (view.byteStride !== undefined) {
      const stride = natural(view.byteStride);
      check(stride >= 4 && stride <= 252 && stride % 4 === 0, 'Invalid buffer stride.');
    }
  }
  for (const a of accessors) {
    check(a.sparse === undefined, 'Sparse accessors are not supported.');
    const view = views[index(a.bufferView, views)];
    const count = natural(a.count);
    const size = componentBytes.get(natural(a.componentType));
    const components = typeof a.type === 'string' && dimensions.get(a.type);
    check(count > 0 && size && components && typeof a.type === 'string', 'Invalid GLB accessor.');
    // Matrix columns are individually aligned to 4 bytes, even for 8/16-bit components.
    const width = a.type.startsWith('MAT') ? components * 4 * Math.ceil(components * size / 4) : components * size;
    const offset = natural(a.byteOffset ?? 0);
    const stride = natural(view.byteStride ?? width);
    check(offset % size === 0 && natural(view.byteOffset ?? 0) % size === 0 &&
      stride >= width && offset + (count - 1) * stride + width <= natural(view.byteLength),
      'GLB accessor extends beyond its view or is misaligned.');
  }
  for (const image of images) {
    if (image.uri === undefined) index(image.bufferView, views);
    else check(image.bufferView === undefined, 'Ambiguous image source.');
  }
  for (const texture of textures) {
    index(texture.source, images);
    if (texture.sampler !== undefined) index(texture.sampler, textureSamplers);
  }
  for (const material of materials) {
    const pbr = row(material.pbrMetallicRoughness ?? {});
    if (pbr.baseColorFactor !== undefined) {
      const rgba = list(pbr.baseColorFactor);
      check(rgba.length === 4 && rgba.every(v => inRange(v, 0, 1)), 'Invalid base color.');
    }
    for (const f of [pbr.metallicFactor, pbr.roughnessFactor]) {
      check(f === undefined || inRange(f, 0, 1), 'Invalid material factor.');
    }
    for (const info of [pbr.baseColorTexture, pbr.metallicRoughnessTexture,
      material.normalTexture, material.occlusionTexture, material.emissiveTexture]) {
      if (info !== undefined) index(row(info).index, textures);
    }
  }
  for (const mesh of meshes) {
    const primitives = list(mesh.primitives).map(row);
    check(primitives.length, 'Empty mesh.');
    for (const p of primitives) {
      for (const attrs of [row(p.attributes), ...list(p.targets).map(row)]) {
        for (const a of Object.values(attrs)) index(a, accessors);
      }
      if (p.indices !== undefined) index(p.indices, accessors);
      if (p.material !== undefined) index(p.material, materials);
    }
  }
  // A glTF hierarchy is a forest. Reject cycles or shared children before reparenting.
  const children = new Set<number>();
  for (const node of nodes) {
    if (node.mesh !== undefined) index(node.mesh, meshes);
    if (node.skin !== undefined) index(node.skin, skins);
    if (node.camera !== undefined) index(node.camera, list(doc.cameras));
    for (const child of list(node.children)) {
      const id = index(child, nodes);
      check(!children.has(id), 'A node has multiple parents.');
      children.add(id);
    }
  }
  const queue = nodes.map((_, i) => i).filter(i => !children.has(i));
  for (const id of queue) for (const child of list(nodes[id].children)) queue.push(natural(child));
  check(queue.length === nodes.length, 'Cycle in scene hierarchy.');
  if (doc.scene !== undefined) index(doc.scene, scenes);
  for (const scene of scenes) {
    const roots = list(scene.nodes).map(id => index(id, nodes));
    check(roots.every(id => !children.has(id)) && new Set(roots).size === roots.length,
      'Invalid scene roots.');
  }
  const bones = new Set<number>();
  for (const skin of skins) {
    if (skin.inverseBindMatrices !== undefined) index(skin.inverseBindMatrices, accessors);
    if (skin.skeleton !== undefined) index(skin.skeleton, nodes);
    for (const joint of list(skin.joints)) bones.add(index(joint, nodes));
  }
  for (const clip of clips) {
    const samplers = list(clip.samplers).map(row);
    for (const sampler of samplers) {
      index(sampler.input, accessors);
      index(sampler.output, accessors);
    }
    for (const channel of list(clip.channels).map(row)) {
      index(channel.sampler, samplers);
      const target = row(channel.target);
      if (target.node !== undefined) index(target.node, nodes);
    }
  }
  return { doc, bin, buffer:buffers[0], views, accessors, materials, clips, meshes, nodes, scenes, bones };
}

type Model = ReturnType<typeof parse>;

function labels(items: Row[], fallback: string) {
  return items.map((item, i) =>
    typeof item.name === 'string' && item.name.trim() ? item.name : fallback + ' ' + (i + 1));
}

export function describeGLB(bytes: Buffer) {
  const m = parse(bytes);
  return {materials: labels(m.materials, 'Material'), clips: labels(m.clips, 'Clip'),
    bones: m.bones.size, meshes: m.meshes.length};
}

function linear(byte: string) {
  const c = parseInt(byte, 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function applyFinish(material: Row, edit: Edit): boolean {
  const pbr = row(material.pbrMetallicRoughness ?? {});
  let changed = false;
  if (edit.color) {
    const rgba = list(pbr.baseColorFactor ?? [1, 1, 1, 1]);
    const rgb = [1, 3, 5].map(offset => linear(edit.color.slice(offset, offset + 2)));
    if (rgb.some((component, i) => Math.abs(component - Number(rgba[i])) > 1e-8)) {
      pbr.baseColorFactor = [...rgb, rgba[3]];
      changed = true;
    }
  }
  for (const [name, value] of [['metallicFactor', edit.metallic], ['roughnessFactor', edit.roughness]] as const) {
    if (value !== -1 && (pbr[name] ?? 1) !== value) {
      pbr[name] = value;
      changed = true;
    }
  }
  if (changed) material.pbrMetallicRoughness = pbr;
  return changed;
}

function scaleRoots(m: Model, factor: number) {
  const wrappers = new Map<string, number>();
  const wrapped = new Set<number>();
  for (const scene of m.scenes) {
    const roots = list(scene.nodes).map(natural);
    if (!roots.length) continue;
    const key = [...roots].sort((a,b) => a - b).join(',');
    let id = wrappers.get(key);
    if (id === undefined) {
      check(roots.every(r => !wrapped.has(r)), 'Overlapping scene roots cannot be scaled safely.');
      roots.forEach(r => wrapped.add(r));
      id = m.nodes.length;
      m.nodes.push({ name:'Model scale', scale:[factor, factor, factor], children:roots });
      wrappers.set(key, id);
    }
    scene.nodes = [id];
  }
  check(wrappers.size, 'No roots to scale.');
  m.doc.nodes = m.nodes;
}

// Animation time arrays may be shared with other clips. Append private copies,
// preserving the old bytes, joint indices, output values and unedited samplers.
function retime(m: Model, speeds: number[]) {
  const chunks = [m.bin];
  let length = m.bin.length;
  const copies = new Map<string, number>();
  speeds.forEach((speed, clip) => {
    if (speed === 1) return;
    for (const sampler of list(m.clips[clip].samplers).map(row)) {
      check(sampler.interpolation === undefined || sampler.interpolation === 'LINEAR' || sampler.interpolation === 'STEP',
        'Only linear and step clips can change speed. Cubic tangents require separate fitting.');
      const source = natural(sampler.input);
      const key = source + '/' + speed;
      if (!copies.has(key)) {
        const input = m.accessors[source];
        check(input.componentType === 5126 && input.type === 'SCALAR' &&
          (input.normalized === undefined || input.normalized === false), 'Expected scalar float key times.');
        const view = m.views[natural(input.bufferView)];
        const count = natural(input.count);
        const offset = natural(input.byteOffset ?? 0);
        const stride = natural(view.byteStride ?? 4);
        const start = natural(view.byteOffset ?? 0) + offset;
        check(start % 4 === 0 && offset + stride * (count - 1) + 4 <= natural(view.byteLength),
          'Animation times extend beyond the source buffer.');
        check(length + 4 * count <= maxFile && length + 4 * count - m.bin.length <= maxJson,
          'Animation edit is too large.');
        const values = Buffer.alloc(4 * count);
        let previous = -1;
        let changed = false;
        for (let i = 0; i < count; i++) {
          const time = m.bin.readFloatLE(start + i * stride);
          const next = Math.fround(time / speed);
          check(Number.isFinite(next) && time >= 0 && next > previous, 'Invalid or collapsed animation key times.');
          values.writeFloatLE(next, i * 4);
          if (next !== time) changed = true;
          previous = next;
        }
        if (!changed) {
          copies.set(key, source);
        } else {
          const bufferView = m.views.length;
          m.views.push({buffer:0, byteOffset:length, byteLength:values.length});
          copies.set(key, m.accessors.length);
          m.accessors.push({...input, bufferView, byteOffset:0, min:[values.readFloatLE(0)], max:[previous]});
          chunks.push(values);
          length += values.length;
        }
      }
      sampler.input = copies.get(key);
    }
  });
  if (chunks.length > 1) {
    m.buffer.byteLength = length;
    m.doc.bufferViews = m.views;
    m.doc.accessors = m.accessors;
  }
  return chunks;
}

export function editGLB(original: Buffer, edits: Edit[]): Buffer {
  check(Array.isArray(edits) && edits.length > 0 && edits.length <= 32, 'Provide 1 to 32 model edits.');
  const m = parse(original);
  const finishes = new Map<number, Edit>();
  const speeds = m.clips.map(() => 1);
  let scale = 1;
  for (const edit of edits) {
    check(edit && ['material','scale','tempo'].includes(edit.kind) &&
      typeof edit.color === 'string' && (!edit.color || /^#[0-9a-fA-F]{6}$/.test(edit.color)) &&
      (edit.roughness === -1 || inRange(edit.roughness, 0, 1)) &&
      (edit.metallic === -1 || inRange(edit.metallic, 0, 1)) &&
      Number.isFinite(edit.factor) && Number.isInteger(edit.target) && edit.target >= -1,
    'Invalid edit, target, color or finish.');
    if (edit.kind === 'scale') {
      check(edit.target === -1 && inRange(edit.factor, 0.65, 1.5), 'Scale the whole model by 0.65 to 1.5.');
      scale *= edit.factor;
      continue;
    }
    const targets = edit.kind === 'material' ? m.materials : m.clips;
    check(targets.length && edit.target < targets.length, 'No matching material or clip.');
    for (let i = 0; i < targets.length; i++) {
      if (edit.target !== -1 && edit.target !== i) continue;
      if (edit.kind === 'tempo') {
        check(inRange(edit.factor, 0.5, 2), 'Clip speed must be between 0.5 and 2.');
        speeds[i] *= edit.factor;
      } else {
        const prior = finishes.get(i);
        finishes.set(i, { ...edit, color:edit.color || prior?.color || '',
          roughness:edit.roughness === -1 ? prior?.roughness ?? -1 : edit.roughness,
          metallic:edit.metallic === -1 ? prior?.metallic ?? -1 : edit.metallic });
      }
    }
  }
  check(inRange(scale, 0.65, 1.5) && speeds.every(speed => inRange(speed, 0.5, 2)),
    'Combined edits exceed allowed scale or speed.');
  let changed = false;
  for (const [id, finish] of finishes) changed = applyFinish(m.materials[id], finish) || changed;
  if (scale !== 1) scaleRoots(m, scale);
  const chunks = retime(m, speeds);
  check(changed || scale !== 1 || chunks.length > 1, 'These edits would leave the model unchanged.');

  return serialize(original,m.doc,chunks);
}

export function serialize(original:Buffer,doc:Row,chunks:Buffer[]) {
  const metadata = Buffer.from(JSON.stringify(doc), 'utf8');
  const padded = Math.ceil(metadata.length / 4) * 4;
  const total = 28 + padded + chunks.reduce((sum, part) => sum + part.length, 0);
  check(padded <= maxJson && total <= maxFile, 'Edited GLB exceeds the size limit.');
  const header = Buffer.alloc(28 + padded, 0x20);
  original.copy(header, 0, 0, 20);
  header.writeUInt32LE(total, 8);
  header.writeUInt32LE(padded, 12);
  metadata.copy(header, 20);
  header.writeUInt32LE(total - header.length, 20 + padded);
  header.writeUInt32LE(0x004e4942, 24 + padded);
  return Buffer.concat([header, ...chunks], total);
}
