"""Small allowlist of Blender operations. No executable code or file paths in recipes."""

import json
from math import isfinite
import re

import bpy
from mathutils import Matrix, Vector


class Refused(ValueError):
    """Only these fixed categories may travel back to the reviewer."""


def check(value, reason="edit"):
    if not value:
        raise Refused(reason)


def vector(values):
    check(type(values) is list and len(values) == 3 and all(
        type(v) in (int, float) and -1e10 < v < 1e10 and isfinite(v) for v in values), "bounds")
    return Vector(values)


def read_recipe(path):
    check(path.is_file() and path.resolve() == path.absolute() and path.stat().st_size <= 16384)
    try:
        recipe = json.loads(path.read_bytes())
    except (ValueError, UnicodeError, RecursionError) as exc:
        raise Refused("edit") from exc
    check(type(recipe) is dict and set(recipe) == {"edits"})
    edits = recipe["edits"]
    check(type(edits) is list and 1 <= len(edits) <= 8)
    keys = {"add": {"kind", "shape", "name", "material", "bone", "center", "size"},
            "reshape": {"kind", "name", "offset", "scale", "material"},
            "bone": {"kind", "name", "parent", "head", "tail"}}
    for op in edits:
        check(type(op) is dict and type(op.get("kind")) is str and keys.get(op["kind"]) == set(op))
        for field in ("name", "parent", "material", "bone", "shape"):
            if field in op:
                check(type(op[field]) is str and len(op[field]) <= 255 and "\x00" not in op[field])
        if op["kind"] != "reshape":
            check(re.fullmatch(r"[A-Za-z][A-Za-z0-9_. -]{0,47}", op["name"])
                  and op["name"] == op["name"].rstrip())
    return edits


def bounds(meshes):
    # Use the raw geometry rather than the animated armature's evaluated bounds.
    lo, hi = [float("inf")] * 3, [float("-inf")] * 3
    for obj in meshes:
        for corner in obj.bound_box:
            for i, value in enumerate(obj.matrix_world @ Vector(corner)):
                check(isfinite(value), "bounds")
                lo[i] = min(lo[i], value)
                hi[i] = max(hi[i], value)
    return (Vector(lo) + Vector(hi)) * .5, Vector(hi) - Vector(lo)


def shapes(meshes):
    for obj in meshes:
        center, size = bounds([obj])
        yield {"name": obj.name, "center": rounded(center), "size": rounded(size)}


def regions(obj):
    """Each vertex belongs to at most one movable region. Leave shared seams fixed."""
    check(len(obj.data.vertices) <= 250000 and len(obj.data.loops) <= 1000000, "mesh")
    if not obj.material_slots:
        return {}
    slots = [s.material.name if s.material else "" for s in obj.material_slots]
    owners = {}
    for face in obj.data.polygons:
        material = slots[face.material_index]
        for i in face.vertices:
            if owners.setdefault(i, material) != material:
                owners[i] = ""
    groups = {}
    for i, name in owners.items():
        if name:
            groups.setdefault(name, []).append(i)
    return groups


def region_bounds(obj, indices):
    world = obj.matrix_world
    points = [world @ obj.data.vertices[i].co for i in indices]
    lo = Vector([min(p[i] for p in points) for i in range(3)])
    hi = Vector([max(p[i] for p in points) for i in range(3)])
    return (lo + hi) * .5, hi - lo


def describe_regions(meshes):
    entries = []
    remaining, loops_left = 250000, 1000000
    for obj in meshes[:40]:
        if len(obj.data.vertices) > remaining or len(obj.data.loops) > loops_left:
            continue
        remaining -= len(obj.data.vertices)
        loops_left -= len(obj.data.loops)
        for name, group in regions(obj).items():
            center, size = region_bounds(obj, group)
            entries.append({"name": obj.name, "material": name,
                            "center": rounded(center), "size": rounded(size)})
            if len(entries) == 24:
                return entries
    return entries


def rounded(v):
    return [float(f"{n:.6g}") if abs(n) > 1e-8 else 0.0 for n in v]


def armatures():
    return [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]


def inventory(meshes):
    center, size = bounds(meshes)
    rigs = armatures()
    bones = []
    for rig in rigs:
        for b in rig.data.bones:
            if len(bones) == 40:
                break
            bones.append({"name": b.name, "parent": b.parent.name if b.parent else "",
                          "head": rounded(rig.matrix_world @ b.head_local),
                          "tail": rounded(rig.matrix_world @ b.tail_local)})
    return {"center": rounded(center), "size": rounded(size), "meshes": list(shapes(meshes[:40])),
            "armatures": len(rigs), "bones": bones, "regions": describe_regions(meshes)}


def make_bone(rig, name, parent, head, tail):
    check(parent in rig.data.bones and name not in rig.data.bones, "rig")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    inv = rig.matrix_world.inverted()
    check((inv @ head - inv @ tail).length > 0.00001, "bounds")
    bpy.ops.object.mode_set(mode="EDIT")
    try:
        joints = rig.data.edit_bones
        b = joints.new(name)
        check(b.name == name, "rig")
        b.parent = joints[parent]
        b.head, b.tail = inv @ head, inv @ tail
        b.use_deform = True
        b.use_connect = False
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    check(name in rig.data.bones, "rig")


def make_part(op, center, size, materials, rig):
    shape = op["shape"]
    if shape == "box":
        bpy.ops.mesh.primitive_cube_add(size=1)
    elif shape == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=.5)
    elif shape == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=.5, depth=1)
    elif shape == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=.5, radius2=0, depth=1)
    else:
        raise Refused("mesh")
    part = bpy.context.object
    part.name = part.data.name = op["name"]
    check(part.name == op["name"], "mesh")
    # Coordinates live in the mesh so a rigid bind uses the same neutral shape
    # in Blender and in glTF importers that discard skinned node transforms.
    part.matrix_world = Matrix.Identity(4)
    part.data.transform(Matrix.Translation(center) @ Matrix.Diagonal((*size, 1)))
    if shape == "sphere":
        for polygon in part.data.polygons:
            polygon.use_smooth = True
    if op["material"]:
        check(op["material"] in materials, "material")
        part.data.materials.append(materials[op["material"]])
    bone = op["bone"]
    if bone:
        check(rig and bone in rig.data.bones, "rig")
        part.data.transform(rig.matrix_world.inverted())
        part.parent = rig
        group = part.vertex_groups.new(name=bone)
        group.add(list(range(len(part.data.vertices))), 1.0, "REPLACE")
        part.modifiers.new("Skin", "ARMATURE").object = rig
    part.data.update()
    return part


def reshape(obj, material, scale, offset):
    check(all(.5 <= n <= 2 for n in scale), "bounds")
    if material:
        indices = regions(obj).get(material)
        check(indices, "material")
        check(not obj.data.shape_keys, "mesh")
        origin, size = region_bounds(obj, indices)
    else:
        indices = None
        origin, size = bounds([obj])
    check(any(abs((n - 1) * s) > 1e-8 for n, s in zip(scale, size)) or offset.length > 1e-8, "mesh")
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    world = obj.matrix_world
    transform = (Matrix.Translation(origin + offset) @ Matrix.Diagonal((*scale, 1)) @
                 Matrix.Translation(-origin))
    local = world.inverted() @ transform @ world
    if indices:
        vertices = obj.data.vertices
        for i in indices:
            vertices[i].co = local @ vertices[i].co
    else:
        obj.data.transform(local, shape_keys=True)
    obj.data.update()
    return len(indices) if indices else len(obj.data.vertices)


def apply_edits(meshes, edits):
    # Keep operations within a small region around the original model.
    center, size = bounds(meshes)
    extent = max(size)
    check(1e-5 <= extent <= 1e8, "bounds")
    rigs = armatures()
    rig = rigs[0] if len(rigs) == 1 else None
    materials = {s.material.name: s.material for obj in meshes for s in obj.material_slots if s.material}
    source = {obj.name: obj for obj in meshes}
    evidence = {"added": [], "reshaped": [], "bones": [], "bindings": [], "regions": []}
    changed = {}

    def inside(point):
        check(all(abs(x) <= extent * 2 for x in point - center), "bounds")
        return point

    for op in edits:
        name = op["name"]
        if op["kind"] == "reshape":
            material = op["material"]
            seen = changed.setdefault(name, set())
            check(name in source and (not seen or (material and "" not in seen and material not in seen)), "mesh")
            seen.add(material)
            obj = source[name]
            count = reshape(obj, material, vector(op["scale"]), vector(op["offset"]))
            bpy.context.view_layer.update()
            for corner in obj.bound_box:
                inside(obj.matrix_world @ Vector(corner))
            evidence["reshaped"].append(name)
            evidence["regions"].append({"name": name, "material": material, "vertices": count})
            continue
        check(name not in bpy.data.objects and all(name not in r.data.bones for r in rigs))
        if op["kind"] == "bone":
            check(rig, "rig")
            make_bone(rig, name, op["parent"], inside(vector(op["head"])), inside(vector(op["tail"])))
            evidence["bones"].append(name)
        else:
            position, dims = vector(op["center"]), vector(op["size"])
            check(all(extent * 1e-5 < n <= extent * 2 for n in dims), "bounds")
            inside(position + dims * .5)
            inside(position - dims * .5)
            part = make_part(op, position, dims, materials, rig)
            meshes.append(part)
            evidence["added"].append(name)
            if op["bone"]:
                evidence["bindings"].append({"mesh": name, "bone": op["bone"]})
        bpy.context.view_layer.update()
    return evidence


def pose_samples():
    """Compare active animation joint origins at the start, midpoint and end."""
    scene = bpy.context.scene
    rigs = armatures()
    if not rigs:
        return {}
    samples = {}
    try:
        for rig in rigs:
            action = rig.animation_data.action if rig.animation_data else None
            if not action:
                continue
            start, end = action.frame_range
            for i, t in enumerate((start, (start + end) / 2, end)):
                scene.frame_set(round(t))
                for b in rig.pose.bones:
                    samples[(rig.name, action.name, b.name, i)] = rig.matrix_world @ b.head
    finally:
        scene.frame_set(0)
    return samples


def check_original_joints(original, edited, tolerance):
    # The GLB round trip compares against the edited Blender file. Also check
    # that adding a child did not disturb the original hierarchy or animation.
    drift = 0.0
    for key, (parent, head) in original["bones"].items():
        check(key in edited["bones"], "rig")
        other, point = edited["bones"][key]
        check(parent == other, "rig")
        drift = max(drift, (head - point).length)
    for key, point in original["poses"].items():
        check(key in edited["poses"], "rig")
        drift = max(drift, (edited["poses"][key] - point).length)
    check(drift < tolerance, "rig")
    return drift


def snapshot(meshes, evidence):
    """Keep only copied values. Loading the next file invalidates Blender handles."""
    bpy.context.scene.frame_set(0)
    result = {}
    for obj in meshes:
        obj.data.calc_loop_triangles()
        center, size = bounds([obj])
        result[obj.name] = {
            "structure": (len(obj.data.loop_triangles), len(obj.data.uv_layers),
                          sorted(s.material.name for s in obj.material_slots if s.material),
                          bool(obj.find_armature())),
            "center": center, "size": size,
        }
    bones = {(r.name, b.name): (b.parent.name if b.parent else "", r.matrix_world @ b.head_local)
             for r in armatures() for b in r.data.bones}
    actions = {a.name: tuple(a.frame_range) for a in bpy.data.actions}
    images = sorted(tuple(i.size) for i in bpy.data.images if i.source == "FILE" and i.packed_file)
    parts = {}
    for region in evidence["regions"]:
        name, material = region["name"], region["material"]
        if material:
            obj = bpy.context.scene.objects[name]
            indices = regions(obj).get(material)
            check(indices, "roundtrip")
            parts[(name, material)] = region_bounds(obj, indices)
    return {"meshes": result, "bones": bones, "actions": actions, "images": images,
            "parts": parts, "poses": pose_samples()}


def verify(meshes, expected, evidence, tolerance, original):
    actual = snapshot(meshes, evidence)
    check(actual["images"] == expected["images"], "roundtrip")
    check(actual["actions"].keys() == expected["actions"].keys(), "roundtrip")
    for name, times in expected["actions"].items():
        check(all(abs(a - b) < .01 for a, b in zip(times, actual["actions"][name])), "roundtrip")
    check(actual["meshes"].keys() == expected["meshes"].keys(), "roundtrip")
    for name, item in expected["meshes"].items():
        after = actual["meshes"][name]
        check(after["structure"] == item["structure"], "roundtrip")
        for field in ("center", "size"):
            check((item[field] - after[field]).length < tolerance, "roundtrip")
    for key, region in expected["parts"].items():
        for a, b in zip(region, actual["parts"][key]):
            check((a - b).length < tolerance, "roundtrip")
    check(actual["bones"].keys() == expected["bones"].keys(), "roundtrip")
    drift = check_original_joints(original, actual, tolerance)
    for name, (parent, position) in expected["bones"].items():
        actual_parent, other = actual["bones"][name]
        check(parent == actual_parent, "roundtrip")
        drift = max(drift, (other - position).length)
    check(actual["poses"].keys() == expected["poses"].keys(), "roundtrip")
    for key, point in expected["poses"].items():
        drift = max(drift, (actual["poses"][key] - point).length)
    check(drift < tolerance, "roundtrip")
    for assignment in evidence["bindings"]:
        part = bpy.context.scene.objects.get(assignment["mesh"])
        group = part.vertex_groups.get(assignment["bone"])
        check(group and all(any(g.group == group.index and g.weight > .9999 for g in v.groups)
                            for v in part.data.vertices), "roundtrip")
    return drift
