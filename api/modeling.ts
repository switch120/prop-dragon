import {z} from 'zod';
import type {Edit} from './glb';
import type {Metrics} from './review-loop';

const vector=z.array(z.number());
const label=z.string();
export const operation=z.union([
  z.object({kind:z.enum(['material','scale','tempo']),target:z.number().int(),color:z.string(),
    roughness:z.number(),metallic:z.number(),factor:z.number()}).strict(),
  z.object({kind:z.literal('add'),name:label,shape:z.enum(['box','sphere','cylinder','cone']),
    center:vector,size:vector,material:label,bone:label}).strict(),
  z.object({kind:z.literal('reshape'),name:label,material:label,offset:vector,scale:vector}).strict(),
  z.object({kind:z.literal('bone'),name:label,parent:label,head:vector,tail:vector}).strict()
]);
export type Operation=z.infer<typeof operation>;
export type BlenderEdit=Exclude<Operation,Edit>;
type Bounds={center:number[];size:number[]};
export interface Inventory extends Bounds {
  meshes:({name:string}&Bounds)[];
  bones:{name:string;parent:string;head:number[];tail:number[]}[];
  armatures:number;
  regions?:({name:string;material:string}&Bounds)[];
}
export type Evidence={
  passed:boolean; nativeReopened:boolean; maxJointDrift:number; jointSamples:number;
  regions?:{name:string;material:string;vertices:number}[];
  added:string[]; reshaped:string[]; bones:string[]; bindings:{mesh:string;bone:string}[];
};
const isBpy=(e:Operation):e is BlenderEdit=>e.kind==='add'||e.kind==='reshape'||e.kind==='bone';
const validName=(s:string)=>/^[A-Za-z][A-Za-z0-9_. -]{0,47}$/.test(s)&&s.trim()===s;
const xyz=(v:number[])=>v.length===3&&v.every(Number.isFinite);
function expect(ok:unknown,message:string):asserts ok {
  if(!ok) throw new Error(message);
}

// Never dispatch text as code. Validate again against the actual scene in Blender.
export function splitEdits(raw:unknown,base:Metrics) {
  const edits=z.array(operation).min(1).max(8).parse(raw);
  const blender=edits.filter(isBpy);
  const glb=edits.filter((op):op is Edit=>!isBpy(op));
  if(!blender.length)return {blender,glb};
  const inv=base.inventory;
  expect(inv&&xyz(inv.center)&&xyz(inv.size),'The Blender inventory is missing.');
  expect(!glb.some(op=>op.kind==='scale'),'Keep the original scale when editing geometry or joints.');
  const span=Math.max(...inv.size);
  const point=(v:number[])=>xyz(v)&&v.every((x,i)=>Math.abs(x-inv.center[i])<=2*span);
  const names=new Set([...inv.meshes,...inv.bones].map(x=>x.name));
  const bones=new Set(inv.bones.map(x=>x.name));
  const changed=new Map<string,Set<string>>();
  for(const op of blender) {
    if(op.kind==='reshape'){
      const used=changed.get(op.name)??new Set<string>();
      expect(inv.meshes.some(m=>m.name===op.name)&&!used.has(op.material)&&!used.has('')&&(op.material||!used.size),
        'Reshape each named original mesh or distinct material region once.');
      expect(!op.material||base.materials.includes(op.material),'Choose an existing material region.');
      used.add(op.material);changed.set(op.name,used);
      expect(xyz(op.scale)&&op.scale.every(x=>x>=.5&&x<=2)&&xyz(op.offset)&&op.offset.every(x=>Math.abs(x)<=2*span),
        'Use three scale factors from 0.5 to 2 and a small XYZ offset.');
      expect(op.offset.some(x=>x!==0)||op.scale.some(x=>x!==1),'Reshape must change the mesh.');
      continue;
    }
    expect(validName(op.name)&&!names.has(op.name),'Choose a short, unique name for each new part.');
    names.add(op.name);
    if(op.kind==='bone'){
      expect(inv.armatures===1 && bones.has(op.parent),'Choose an existing parent joint on a single rig.');
      expect(point(op.head)&&point(op.tail)&&op.head.some((v,i)=>Math.abs(v-op.tail[i])>1e-6),
        'Place distinct head and tail points near the model.');
      bones.add(op.name);
    }else{
      expect(point(op.center)&&xyz(op.size)&&op.size.every(v=>v>0&&v<=2*span),'Place a positive-sized part near the model.');
      expect(!op.material||base.materials.includes(op.material),'Use an exact Blender material name.');
      expect(!op.bone||bones.has(op.bone)&&inv.armatures===1,'Create the target bone first or choose a joint from the rig.');
    }
  }
  return {blender,glb};
}

// Compare the requested topology delta to the reopened delivery file, without
// relaxing the invariants on ordinary material, scale and clip edits.
export function modelingChecks(base:Metrics,take:Metrics,ops:BlenderEdit[]){
  const proof=take.verification;
  const added=ops.filter(e=>e.kind==='add');
  const reshaped=ops.filter(e=>e.kind==='reshape');
  const bones=ops.filter(e=>e.kind==='bone');
  const same=(a:string[],b:string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
  const failed:string[]=[];
  if(!proof?.passed||!proof.nativeReopened||!Number.isFinite(proof.maxJointDrift)||!same(proof.added,added.map(e=>e.name))||
    !same(proof.reshaped,reshaped.map(e=>e.name))||!same(proof.bones,bones.map(e=>e.name))||
    !same(proof.bindings.map(x=>JSON.stringify([x.mesh,x.bone])),added.filter(e=>e.bone).map(e=>JSON.stringify([e.name,e.bone]))))
    failed.push('Reimport did not confirm the requested edits');
  if(reshaped.some(op=>op.material&&!proof?.regions?.some(r=>r.name===op.name&&r.material===op.material&&r.vertices>0)))
    failed.push('Reshaped region not verified');
  if(take.meshes!==base.meshes+added.length||take.bones!==base.bones+bones.length||
    !Number.isSafeInteger(take.triangles)||!Number.isSafeInteger(take.vertices)||take.vertices<=0||
    (added.length?take.triangles<=base.triangles:take.triangles!==base.triangles))failed.push('Unexpected topology or rig change');
  if(!same(base.clips,take.clips)||!same(base.materials,take.materials)||base.packedImages!==take.packedImages)
    failed.push('Clips, materials or packed image count changed');
  if(!take.visible||!Number.isFinite(take.coverage)||take.coverage<=0||take.clipped)failed.push('Empty or clipped render');
  return {safe:!failed.length,reason:failed.join('. ')||'GLB reopened. Requested parts, joints and bindings verified. Both views clear.'};
}

export const modelingContract=`Use only the operations described here. The Blender inventory gives original named meshes, materials and bones in world coordinates, with Z up, X to the right and -Y toward the front camera. Coordinates are absolute model units, never percentages. All vectors are [x,y,z]. Each new name must start with a letter and contain only ASCII letters, digits, spaces, period, dash or underscore (max 48). Use unique names. For new parts calculate placement and full size from measured bounds. Make attachments touch the intended surface and avoid clipping and floating. Choose an existing material by exact name.
add: add a box, sphere (ellipsoid), cone or cylinder (vertical Z axis) with name, center, size (full dimensions), material and bone. Empty material means unassigned, empty bone means static. For a rigged character bind attachments to a suitable bone whenever possible.
reshape: name an existing mesh once and transform its vertices (material="" for whole mesh, exact material for a specific region) about the selected rest bounds center using scale [0.5..2 each] and offset [x,y,z]. Cannot arbitrarily sculpt a region or move an existing bone.
bone: on one existing armature add a child joint with unique name, exact parent, world head and distinct tail, before any parts bound to it. Bind with the add operation. No destructive changes to the existing skeleton. Never claim to have verified animated behavior from stills. The verification record is evidence for edits invisible in stills such as a socket. Do not mix whole-model scaling with Blender edits.
Do not invent invisible details or claim to have sculpted organic geometry. Use at most 8 operations including all necessary parts when correcting a recipe. If the last attempt failed before rendering, use the original images and failure reason to correct it, never mark a missing draft ready.`;
