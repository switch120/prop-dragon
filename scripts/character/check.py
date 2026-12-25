"""Inspect evaluated Blender meshes at every exported key of both clips."""
import bpy, sys, json, math
import numpy as np
from mathutils.bvhtree import BVHTree
from pathlib import Path

asset, plan, report = map(Path, sys.argv[-3:])
p=json.loads(plan.read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(asset.resolve()))
scene=bpy.context.scene
rig,=[o for o in scene.objects if o.type=='ARMATURE']
objects={o.name:o for o in scene.objects if o.type=='MESH' and o.find_armature()==rig}
assert len(objects)==len(p['roles'])
data=asset.read_bytes()
model=json.loads(data[20:20+int.from_bytes(data[12:16],'little')])
meshes=[objects[n['name']] for n in sorted((n for n in model['nodes'] if 'mesh' in n),key=lambda n:n['mesh'])]
roles=p['roles']
def first(r):
    return roles.index(r)
feet=[first('footL'),first('footR')]
pairs=[(i,first('body')) for i,r in enumerate(roles) if r in ('armL','armR','legL','legR','tail')]
pairs+=[(i,first('head')) for i,r in enumerate(roles) if r.startswith('ear') or r.startswith('eye')]
pairs+=[(feet[i],first('leg'+s)) for i,s in enumerate('LR')]
pairs+=[(i,first('tail')) for i,r in enumerate(roles) if r=='tailTip']
# Body, head and muzzle form a chain. Check every part for disconnected islands.
def get_positions(o,graph):
    ob=o.evaluated_get(graph)
    vs=np.empty((len(ob.data.vertices),3),np.float32)
    ob.data.vertices.foreach_get('co',vs.ravel())
    mat=np.array(ob.matrix_world)
    return vs@mat[:3,:3].T+mat[:3,3]
polys=[[tuple(poly.vertices) for poly in o.data.polygons] for o in meshes]
def contacts(pts):
    trees=[BVHTree.FromPolygons(v.tolist(),f,all_triangles=True) for v,f in zip(pts,polys)]
    adj=[set() for _ in meshes]
    for i,t in enumerate(trees):
        for j in range(i):
            if t.overlap(trees[j]):
                adj[i].add(j)
                adj[j].add(i)
    connected={first('body')}
    for _ in meshes:connected.update(*[adj[k] for k in list(connected)])
    return [meshes[i].name for i in range(len(meshes)) if i not in connected],[(i,j) for i,j in pairs if j not in adj[i]]
result={'bones':len(rig.data.bones),'meshes':len(meshes),'packed':sum(1 for i in bpy.data.images if i.packed_file)}
for name in ('Idle','Walk'):
    ad=rig.animation_data
    ad.action=bpy.data.actions[name]
    ad.action_slot=ad.action.slots[0]
    end=ad.action.frame_range[1]
    frames=48 if name=='Walk' else round(p['idle']['seconds']*30)
    ground,drift,distances=[],[],[]
    islands={};separations={}
    for i in range(frames+1):
        f=end*i/frames
        scene.frame_set(math.floor(f),subframe=f%1)
        graph=bpy.context.evaluated_depsgraph_get()
        pts=[get_positions(o,graph) for o in meshes]
        assert all(np.isfinite(v).all() for v in pts)
        if i==0:origin=pts
        distances.append([float(np.linalg.norm(v-orig,axis=1).max()) for v,orig in zip(pts,origin)])
        for q,k in enumerate(feet):
            phase=(i/frames+.5*q)%1
            if name=='Idle' or phase<=.5:
                foot=pts[k]
                ground.append(abs(float(foot[:,2].min())))
                predicted=origin[k].copy()
                if name=='Walk':predicted[:,1]+=(phase-.5*q)*p['walk']['stride']
                drift.append(float(np.linalg.norm(foot-predicted,axis=1).max()))
        if i%max(1,round(frames/16))==0 or i==frames:
            loose,missed=contacts(pts)
            for piece in loose:islands[piece]=islands.get(piece,0)+1
            for a,b in missed:
                pair=roles[a]+'-'+roles[b]
                separations[pair]=separations.get(pair,0)+1
    result[name]=dict(samples=frames+1,loopError=max(distances[-1]),stanceFloorError=max(ground),stanceDrift=max(drift),
        maxTravel=float(np.max(distances)),isolatedParts=islands,missedContactSamples=separations)
print('RESULT',json.dumps(result))
report.write_text(json.dumps(result,indent=2))
