"""Save an editable robot, reopen it, round trip glTF and render the imported rig."""

import json
import os
from hashlib import sha256
from math import radians
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

import bpy
from mathutils import Vector

OUTPUT = Path(os.environ.get("PD_SAMPLE_OUTPUT", "/output"))
BONES = ("Base", "Arm", "Socket.Tool")
SAMPLE_FRAMES = (1, 7, 13, 19, 25)
ANGLES = ("front", "side", "back")
START = monotonic()


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def blank_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 1, 25
    return scene


def finish(name, color, metallic=0.12):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = 0.34
    return mat


def display():
    # A hand-drawn 32 x 16 pixel face, with a dark border for texture filtering.
    image = bpy.data.images.new("Display", 32, 16, alpha=False)
    pixels = []
    for y in range(16):
        for x in range(32):
            eye = x in (8, 9, 22, 23) and 7 <= y <= 11
            smile = (12 <= x <= 19 and y == 4) or (x in (11, 20) and y == 5)
            pixels.extend((0.36, 1.0, 0.94, 1) if eye or smile else (0.025, 0.08, 0.15, 1))
    image.pixels[:] = pixels
    image.filepath_raw = str(OUTPUT / "Display.png")
    image.file_format = "PNG"
    image.save()
    # Store the PNG with a portable unpacking path, then remove the loose file.
    pixels_png = Path(image.filepath_raw).read_bytes()
    Path(image.filepath_raw).unlink()
    image.filepath_raw = "//Display.png"
    image.pack(data=pixels_png, data_len=len(pixels_png))
    mat = finish("Face", (1, 1, 1), 0)
    graph = mat.node_tree
    node = graph.nodes.new("ShaderNodeTexImage")
    node.image = image
    node.interpolation = "Closest"
    graph.links.new(node.outputs["Color"], graph.nodes["Principled BSDF"].inputs["Base Color"])
    return mat


def robot():
    scene = blank_scene()
    bpy.ops.object.armature_add(enter_editmode=True)
    rig = bpy.context.object
    rig.name = "Beacon"
    bones = rig.data.edit_bones
    bones[0].name = "Base"
    arm = bones.new("Arm")
    arm.head, arm.tail = (0.78, 0, 1.26), (1.42, 0, 1.90)
    arm.parent = bones["Base"]
    tip = bones.new("Socket.Tool")
    tip.head, tip.tail = arm.tail, (1.54, 0, 2.02)
    tip.parent = arm
    tip.use_connect = True
    bpy.ops.object.mode_set(mode="OBJECT")

    teal = finish("Enamel", (0.03, 0.38, 0.40))
    amber = finish("Amber", (1, 0.30, 0.045))
    ink = finish("Rubber", (0.025, 0.05, 0.08))
    ivory = finish("Porcelain", (0.85, 0.86, 0.72))
    parts = []

    def part(name, position, size, mat, *, roundness=0.07, angle=0, bone="Base"):
        bpy.ops.mesh.primitive_cube_add(size=1, location=position)
        obj = bpy.context.object
        obj.name = name
        obj.scale = size
        obj.rotation_euler.y = radians(angle)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bevel = obj.modifiers.new("Fillet", "BEVEL")
        # Leave a narrow flat strip between opposing fillets. A half-width
        # bevel collapses the thin antenna mast into duplicate edge vertices.
        bevel.width = min(roundness, min(size) * 0.47)
        bevel.segments = 4
        bpy.ops.object.modifier_apply(modifier=bevel.name)
        obj.data.materials.append(mat)
        bind(obj, bone)
        parts.append(obj)

    def bind(obj, bone):
        group = obj.vertex_groups.new(name=bone)
        group.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")

    for side in (-1, 1):
        part("Boot", (side * 0.39, -0.05, 0.19), (0.53, 0.84, 0.38), ink)
        part("Knee", (side * 0.39, 0, 0.48), (0.33, 0.47, 0.35), ivory)
        part("Joint", (side * 0.78, 0, 1.26), (0.34, 0.52, 0.43), ink)
    part("Chassis", (0, 0, 1.03), (1.35, 0.90, 0.98), teal, roundness=0.17)
    part("Gauge", (0, -0.45, 1.02), (0.72, 0.08, 0.23), ink, roundness=0.03)
    for x in (-0.21, 0, 0.21):
        part("LED", (x, -0.50, 1.02), (0.14, 0.035, 0.11), amber, roundness=0.01)
    part("Neck", (0, 0, 1.59), (0.66, 0.55, 0.35), ink)
    part("Helmet", (0, 0, 2.13), (1.73, 1.04, 1.02), ivory, roundness=0.23)
    part("Visor", (0, -0.50, 2.13), (1.45, 0.15, 0.74), ink, roundness=0.07)
    part("Mast", (-0.42, 0, 2.74), (0.08, 0.08, 0.39), ink)
    part("Beacon", (-0.42, 0, 2.99), (0.24, 0.24, 0.24), amber, roundness=0.11)
    part("Left", (-1.00, 0, 1.0), (0.32, 0.42, 0.71), amber, angle=18)
    part("Palm", (-1.12, 0, 0.62), (0.42, 0.51, 0.40), ivory)
    part("Right", (1.10, 0, 1.58), (0.32, 0.42, 0.84), amber, angle=45, bone="Arm")
    part("Gripper", (1.42, 0, 1.9), (0.44, 0.51, 0.44), ivory, angle=45, bone="Arm")

    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -0.58, 2.13), rotation=(radians(90), 0, 0))
    screen = bpy.context.object
    screen.scale = (1.20, 0.58, 1)
    screen.data.materials.append(display())
    bind(screen, "Base")
    for obj in parts:
        obj.select_set(True)
    bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    screen.name = "Shell"
    screen.parent = rig
    screen.modifiers.new("Skin", "ARMATURE").object = rig

    hand = rig.pose.bones["Arm"]
    hand.rotation_mode = "XYZ"
    for frame, angle in [(1, 0), (13, -35), (25, 0)]:
        hand.rotation_euler.z = radians(angle)
        hand.keyframe_insert(data_path="rotation_euler", frame=frame)
    rig.animation_data.action.name = "Wave"
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    rig.show_in_front = True
    rig.data.display_type = "STICK"
    # Frame the editable source in the Layout viewport without adding a camera
    # or a studio set to the scene that will be exported.
    for layout in bpy.data.screens:
        if layout.name != "Layout":
            continue
        for area in layout.areas:
            if area.type == "VIEW_3D":
                view = area.spaces.active
                view.shading.color_type = "TEXTURE"
                view.region_3d.view_location = (0.16, 0, 1.51)
                view.region_3d.view_rotation = Vector((-3, 10, -3)).to_track_quat("-Z", "Y")
                view.region_3d.view_distance = 6.0
    scene.frame_set(1)
    return rig


def poses(rig):
    samples = []
    for frame in SAMPLE_FRAMES:
        bpy.context.scene.frame_set(frame)
        samples.append(rig.matrix_world @ rig.pose.bones["Socket.Tool"].head)
    return samples


def inspect_rig(expected):
    rig, = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    mesh, = [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj.find_armature() == rig]
    require(tuple(b.name for b in rig.data.bones) == BONES, "Rig structure changed")
    require(rig.data.bones["Socket.Tool"].parent.name == "Arm", "Incorrect socket attachment")
    # Match the model reviewer's base-geometry cross-product test on both
    # the reopened source and the glTF round trip, before posing the arm.
    mesh.data.calc_loop_triangles()
    triangles = mesh.data.loop_triangles
    require(len(triangles) > 0, "Missing triangle data")
    for triangle in triangles:
        a, b, c = (mesh.data.vertices[i].co for i in triangle.vertices)
        require((b - a).cross(c - a).length_squared > 0, f"Degenerate triangle {triangle.index + 1}")
    weights = set()
    for vertex in mesh.data.vertices:
        rigid = [mesh.vertex_groups[g.group].name for g in vertex.groups if g.weight > 0.99]
        require(len(rigid) == 1, "Expected one rigid influence per vertex")
        weights.add(rigid[0])
    require(weights == {"Base", "Arm"}, "Lost rigid weights")
    action = rig.animation_data.action
    require(action and action.name == "Wave", "Missing Wave action")
    require(tuple(action.frame_range) == (1, 25), "Wave duration changed")
    actual = poses(rig)
    drift = max((a - b).length for a, b in zip(actual, expected))
    require(drift < 0.001, f"Socket drift {drift}: {actual} vs {expected}")
    face = mesh.data.materials["Face"]
    image, = [node.image for node in face.node_tree.nodes if node.type == "TEX_IMAGE"]
    require(tuple(image.size) == (32, 16) and mesh.data.uv_layers.active, "Missing UVs or face texture")
    require(image.pixels[4 * (8 * 32 + 8) + 1] > 0.9, "Lost pixel data in face")
    bpy.context.scene.frame_set(13)
    return {
        "bones": list(BONES), "action": action.name, "socket": "Socket.Tool",
        "socket_drift": drift, "texture": image.name, "vertices": len(mesh.data.vertices),
        "action_frames": list(map(int, action.frame_range)), "sample_frames": list(SAMPLE_FRAMES),
        "rig_verified": True, "action_verified": True,
        "triangles": len(triangles), "degenerate_triangles": 0,
    }


def exchange(model, native):
    rig = robot()
    expected = poses(rig)
    require((expected[0] - expected[2]).length > 0.3, "Wave must move the tool socket")
    require((expected[0] - expected[-1]).length < 0.001, "Wave must return to rest")
    bpy.context.scene.frame_set(1)
    require(bpy.ops.wm.save_as_mainfile(filepath=str(native), relative_remap=False,
                                       check_existing=False, compress=False) == {"FINISHED"},
            "Cannot save editable source")
    # Reopen the saved file without a sidecar image before using it for export.
    require(bpy.ops.wm.open_mainfile(filepath=str(native), load_ui=False,
                                     use_scripts=False) == {"FINISHED"}, "Cannot reopen source")
    source = inspect_rig(expected)
    face = bpy.data.images["Display"]
    require(face.packed_file and face.filepath == "//Display.png", "Unpacked display")
    require(not bpy.data.libraries and not any(bpy.utils.blend_paths(packed=False)),
            "External file reference in source")
    bpy.context.scene.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=str(model), export_format="GLB", export_animation_mode="ACTIONS")
    blank_scene()
    bpy.ops.import_scene.gltf(filepath=str(model))
    result = inspect_rig(expected)
    result.update(native_file=native.name, native_verified=True, packed_images=1,
                  native_bytes=native.stat().st_size, native_sha256=sha256(native.read_bytes()).hexdigest(),
                  native_socket_drift=source["socket_drift"])
    return result


def previews(stage):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 10
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 2
    scene.render.resolution_x, scene.render.resolution_y = 400, 400
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.25, 0.30, 0.40)
    target = Vector((0.16, 0, 1.51))

    def aim(obj):
        obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()

    # Cover the entire orthographic image even at the shallowest camera angle.
    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.data.materials.append(finish("Stage", (0.08, 0.16, 0.21), 0))
    bpy.ops.object.camera_add(location=(3.1, -10, 4.54))
    scene.camera = bpy.context.object
    aim(scene.camera)
    scene.camera.data.type = "ORTHO"
    scene.camera.data.ortho_scale = 4.0
    for position, color, power in [
        ((-3, -5, 6), (1, 0.86, 0.74), 700),
        ((2, 2, 4), (0.68, 0.87, 1), 580),
        ((4, -3, 3), (0.70, 0.85, 1), 220),
    ]:
        bpy.ops.object.light_add(type="AREA", location=position)
        light = bpy.context.object
        light.data.energy, light.data.size, light.data.color = power, 4, color
        aim(light)
    # Render the same imported pose, lens and lighting in all four views.
    camera = scene.camera
    view_files = {}
    fingerprints = set()
    for label, location in [
        ("hero", (3.1, -10, 4.54)),
        ("front", (0.16, -10, 2.2)),
        ("side", (10, 0, 2.2)),
        ("back", (0.16, 10, 2.2)),
    ]:
        path = stage / ("rig.png" if label == "hero" else f"rig-{label}.png")
        camera.location = location
        aim(camera)
        scene.render.filepath = str(path)
        require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Preview render failed")
        png = bpy.data.images.load(str(path))
        require(tuple(png.size) == (400, 400), "Incorrect preview dimensions")
        pixels = png.pixels
        colors = [sum(pixels[i:i + 3]) for y in range(40, 360, 8)
                  for i in range((400 * y + 100) * 4, (400 * y + 300) * 4, 32)]
        require(max(colors) - min(colors) > 0.15, "Empty preview")
        bpy.data.images.remove(png)
        fingerprints.add(sha256(path.read_bytes()).digest())
        if label != "hero":
            view_files[label] = path.name
    require(tuple(view_files) == ANGLES and len(fingerprints) == 4, "Missing or repeated preview")
    return view_files


def main():
    # Stage beside the final files so readers only see complete artifacts.
    report = OUTPUT / "blender.json"
    report.unlink(missing_ok=True)
    with TemporaryDirectory(dir=OUTPUT, prefix=".blender-") as workspace:
        stage = Path(workspace)
        result = exchange(stage / "rig.glb", stage / "rig.blend")
        views = previews(stage)
        result.update(angles=list(views), angle_files=views, preview_size=[400, 400])
        peak = Path("/sys/fs/cgroup/memory.peak")
        if peak.is_file():
            result["peak_bytes"] = int(peak.read_text())
        result.update(verified=True, version=bpy.app.version_string,
                      elapsed_seconds=round(monotonic() - START, 3))
        (stage / report.name).write_text(json.dumps(result, indent=2) + "\n")
        for name in ("rig.glb", "rig.blend", "rig.png", *views.values(), report.name):
            (stage / name).replace(OUTPUT / name)
        print(result)


if __name__ == "__main__":
    main()
