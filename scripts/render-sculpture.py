"""Blender --background --factory-startup --python scripts/render-sculpture.py -- asset.glb render.png [size] [azimuth] [blend]"""
import bpy, sys, math
from mathutils import Vector
from pathlib import Path

src, dst, *options = sys.argv[sys.argv.index('--') + 1:]
size = int(options[0]) if options else 880
angle = math.radians(float(options[1]) if len(options)>1 else 25)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=12 if size<=900 else 40
scene.cycles.use_denoising=True
scene.cycles.max_bounces=4
scene.cycles.diffuse_bounces=2
scene.render.resolution_percentage=100
scene.render.resolution_x=scene.render.resolution_y=size
scene.render.filepath=str(Path(dst).resolve())
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new("Dove")
scene.world.use_nodes=True
bg=scene.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value=(.29,.32,.38,1)
bg.inputs[1].default_value=.52
bpy.ops.import_scene.gltf(filepath=str(Path(src).resolve()))
models=[o for o in scene.objects if o.type=='MESH']
print("Meshes:",len(models),"Triangles:",sum(len(o.data.polygons) for o in models))
target=Vector((0,0,.895))
def aim(o):
    o.rotation_euler=(target-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=scene.camera=bpy.context.object
cam.data.lens=78
el=math.radians(16)
cam.location=target+Vector((math.sin(angle)*math.cos(el),-math.cos(angle)*math.cos(el),math.sin(el)))*5.72
aim(cam)
def light(name,pos,power,color,width,height):
    bpy.ops.object.light_add(type='AREA',location=pos)
    l=bpy.context.object
    l.name=name
    l.data.shape='RECTANGLE'
    l.data.energy=power*.62
    l.data.color=color
    l.data.size=width
    l.data.size_y=height
    aim(l)
light("Softbox",(-2,-3.6,5.3),465,(1,.93,.83),2.6,3)
light("Skylight",(3,-1.5,3),215,(.83,.92,1),1.6,3)
light("Strip",(.8,2.1,3.6),410,(1,.84,.66),3,.75)
light("Bounce",(-.5,-3,.7),55,(1,.91,.78),.6,1.4)
bpy.ops.mesh.primitive_plane_add(size=600,location=(0,0,-.0001))
floor=bpy.context.object
floor.name="Studio floor"
m=bpy.data.materials.new("Warm grey")
m.diffuse_color=(.145,.129,.123,1)
m.roughness=.87
floor.data.materials.append(m)
if len(options)>2:
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(options[2]).resolve()))
bpy.ops.render.render(write_still=True)
