"""Render one embedded glTF model with Blender in a fresh offline worker process."""

import argparse
from array import array
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import re
import struct
import sys
from tempfile import TemporaryDirectory
from time import monotonic

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from editing import Refused, apply_edits, inventory, read_recipe, snapshot, verify


SIZE = 320
SAMPLES = 4
# A small elevation shows the upper surfaces; a slight yaw keeps flat props
# legible in profile. Use identical directions and lighting for each revision.
DIRECTIONS = {"front": (0, -1, 0.10), "side": (1, -0.13, 0.10)}
OUTPUTS = ("model.blend", "front.png", "side.png", "metrics.json")
INLINE = re.compile(r"data:(?:image/(?:png|jpeg|webp)|application/(?:octet-stream|gltf-buffer));base64,[A-Za-z0-9+/]+=*")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def regular(path):
    require(path.resolve() == path.absolute() and path.is_file(), "Expected a regular file without links")
    return path


def embedded_input(path, scratch):
    """Only give Blender a private copy whose JSON has no external URIs."""
    require(20 <= regular(path).stat().st_size <= 256 * 1024**2, "Unsupported input size")
    data = path.read_bytes()
    magic, version, length, size, kind = struct.unpack_from("<4sIII4s", data)
    require((magic, version, length, kind) == (b"glTF", 2, len(data), b"JSON")
            and 0 < size <= min(length - 20, 16 * 1024**2), "Invalid GLB header")
    doc = json.loads(data[20:20 + size].decode("utf-8"))
    require(isinstance(doc, dict) and doc.get("asset", {}).get("version") == "2.0", "Expected glTF 2.0")
    pending = [doc]
    while pending:
        part = pending.pop()
        if isinstance(part, dict):
            if "uri" in part:
                uri = part["uri"]
                require(isinstance(uri, str) and INLINE.fullmatch(uri), "External resources are not supported")
            pending.extend(part.values())
        elif isinstance(part, list):
            pending.extend(part)
    scratch.write_bytes(data)
    return sha256(data).hexdigest()


def import_source(source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    with TemporaryDirectory() as folder:
        local = Path(folder) / "input.glb"
        digest = embedded_input(source, local)
        require(bpy.ops.import_scene.gltf(filepath=str(local), import_pack_images=True) == {"FINISHED"},
                "Could not import GLB")
    return scene, digest


def visible_meshes(scene):
    # The glTF importer creates hidden helper meshes for some bone shapes.
    # They belong in the editable file, but must not affect framing or counts.
    meshes = [obj for obj in scene.objects if obj.type == "MESH" and not obj.hide_render
              and any(not c.hide_render for c in obj.users_collection)]
    require(meshes, "Model contains no mesh")
    return meshes


def measure(scene, meshes, digest):
    scene.frame_set(0)
    triangles = 0
    for obj in meshes:
        obj.data.calc_loop_triangles()
        triangles += len(obj.data.loop_triangles)
    require(triangles > 0, "Model contains no triangles")
    images = [image for image in bpy.data.images if image.source == "FILE"]
    for i, image in enumerate(images):
        require(image.packed_file and min(image.size) > 0, "Texture is missing or unreadable")
        extension = {"JPEG": "jpg", "WEBP": "webp"}.get(image.file_format, "png")
        image.filepath_raw = f"//textures/image-{i:03d}.{extension}"
    require(not bpy.data.libraries and not any(bpy.utils.blend_paths(packed=False)),
            "Model references an unpacked file")
    result = {
        "sourceSha256": digest, "meshes": len(meshes), "triangles": triangles,
        "vertices": sum(len(obj.data.vertices) for obj in meshes),
        "bones": sum(len(obj.data.bones) for obj in scene.objects if obj.type == "ARMATURE"),
        "clips": sorted(action.name for action in bpy.data.actions),
        "materials": sorted({slot.material.name for obj in meshes for slot in obj.material_slots if slot.material}),
        "packedImages": len(images), "inventory": inventory(meshes),
    }
    return result


def save_native(native):
    # Save before adding the inspection cameras or replacing the lighting.
    require(bpy.ops.wm.save_as_mainfile(filepath=str(native), check_existing=False, relative_remap=False,
                                       compress=False) == {"FINISHED"}, "Could not save editable model")


def prepare(source, stage, recipe):
    scene, digest = import_source(source)
    meshes = visible_meshes(scene)
    result = measure(scene, meshes, digest)
    native = stage / "model.blend"
    if recipe is None:
        save_native(native)
    else:
        original = snapshot(meshes, {"regions": []})
        try:
            evidence = apply_edits(meshes, read_recipe(recipe))
        except (RuntimeError, ValueError, TypeError, OverflowError) as exc:
            if isinstance(exc, Refused):
                raise
            raise Refused("edit") from exc
        try:
            expected = snapshot(meshes, evidence)
            tolerance = max(1e-6, max(result["inventory"]["size"]) * 1e-4)
            save_native(native)
            require(bpy.ops.wm.open_mainfile(filepath=str(native), load_ui=False, use_scripts=False)
                    == {"FINISHED"}, "Cannot reopen editable model")
            verify(visible_meshes(bpy.context.scene), expected, evidence, tolerance, original)
            require(not bpy.utils.blend_paths(packed=False), "Unpacked file")
            output = stage / "output.glb"
            require(bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB",
                                               export_animation_mode="ACTIONS", export_all_influences=True)
                    == {"FINISHED"}, "Cannot export candidate")
            scene, exported = import_source(output)
            meshes = visible_meshes(scene)
            result = measure(scene, meshes, digest)
            drift = verify(meshes, expected, evidence, tolerance, original)
            result.update(outputSha256=exported, verification=dict(evidence, passed=True,
                          nativeReopened=True, maxJointDrift=drift, jointSamples=len(expected["poses"])))
        except (RuntimeError, ValueError, KeyError, TypeError, OSError) as exc:
            raise Refused("roundtrip") from exc
    result["nativeBytes"] = native.stat().st_size
    return scene, meshes, result


def frame(meshes, reference):
    if reference:
        require(regular(reference).stat().st_size <= 1024**2, "Invalid reference")
        framing = json.loads(reference.read_bytes())["framing"]
        center, scale = framing["center"], framing["scale"]
        require(isinstance(center, list) and len(center) == 3, "Invalid framing center")
    else:
        graph = bpy.context.evaluated_depsgraph_get()
        points = []
        for obj in meshes:
            evaluated = obj.evaluated_get(graph)
            points.extend(evaluated.matrix_world @ Vector(p) for p in evaluated.bound_box)
        bounds = [(min(coords), max(coords)) for coords in zip(*points)]
        center = [(lo + hi) / 2 for lo, hi in bounds]
        # Frame the projected box for both views with the same lens.
        target = Vector(center)
        radius = 0
        for direction in DIRECTIONS.values():
            inverse = (-Vector(direction)).to_track_quat("-Z", "Y").inverted()
            for point in points:
                local = inverse @ (point - target)
                radius = max(radius, abs(local.x), abs(local.y))
        scale = 2.3 * radius
    require(all(isfinite(v) and abs(v) < 1e10 for v in center) and 1e-5 < scale < 1e8,
            "Invalid or collapsed model bounds")
    return Vector(center), scale


def studio(scene, target, scale):
    for obj in scene.objects:
        if obj.type == "LIGHT":
            obj.hide_render = True
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 2
    scene.cycles.seed = 17
    scene.render.use_persistent_data = True
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.world = bpy.data.worlds.new("Inspection")
    scene.world.color = (0.27, 0.32, 0.41)
    for i, (offset, tint, energy) in enumerate([
        ((-3, -5, 6), (1.0, 0.88, 0.78), 720),
        ((2, 2, 4), (0.68, 0.87, 1.0), 580),
        ((4, -3, 3), (0.72, 0.85, 1.0), 300),
    ]):
        light = bpy.data.lights.new(f"Studio {i}", "AREA")
        light.energy = energy * (scale / 4) ** 2
        light.size = scale
        light.color = tint
        obj = bpy.data.objects.new(light.name, light)
        scene.collection.objects.link(obj)
        obj.location = target + Vector(offset) * (scale / 4)
        obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()
    camera = bpy.data.cameras.new("Review")
    camera.type = "ORTHO"
    camera.ortho_scale = scale
    camera.clip_start, camera.clip_end = max(1e-6, scale / 1000), 100 * scale
    view = bpy.data.objects.new(camera.name, camera)
    scene.collection.objects.link(view)
    scene.camera = view
    return view


def coverage(path):
    """Read actual PNG alpha. Count each edge pixel once, including corners."""
    image = bpy.data.images.load(str(path))
    require(tuple(image.size) == (SIZE, SIZE) and image.channels == 4, "Invalid rendered image")
    pixels = array("f", [0.0]) * (4 * SIZE * SIZE)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    alpha = pixels[3::4]
    edge = alpha[:SIZE] + alpha[-SIZE:] + alpha[SIZE:-SIZE:SIZE] + alpha[2 * SIZE - 1:-SIZE:SIZE]
    edge_pixels = sum(a > 0 for a in edge)
    filled = sum(a > 0 for a in alpha)
    return {
        "visible": filled > 0, "clipped": edge_pixels > 0,
        "coverage": sum(alpha) / len(alpha), "visiblePixels": filled, "edgePixels": edge_pixels,
    }


def render(args, stage, recipe):
    start = monotonic()
    scene, meshes, result = prepare(args.input, stage, recipe)
    target, scale = frame(meshes, args.reference)
    camera = studio(scene, target, scale)
    views = {}
    for label, direction in DIRECTIONS.items():
        path = stage / f"{label}.png"
        camera.location = target + Vector(direction).normalized() * scale * 3
        camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(path)
        require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Preview failed")
        views[label] = coverage(path)

    result.update(width=SIZE, height=SIZE, views=views, renderer="Cycles CPU", samples=SAMPLES,
                  blender=bpy.app.version_string, frame=scene.frame_current,
                  framing={"center": list(target), "scale": scale},
                  visible=all(v["visible"] for v in views.values()),
                  clipped=any(v["clipped"] for v in views.values()),
                  coverage=sum(v["coverage"] for v in views.values()) / len(views),
                  elapsedSeconds=round(monotonic() - start, 3))
    (stage / "metrics.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")


def main():
    global SIZE, SAMPLES
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--reference", type=Path, help="Reuse the camera framing from a baseline metrics.json")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = args.output
    require(out.resolve() == out.absolute(), "Use an output path without links")
    out.mkdir(mode=0o755, exist_ok=True)
    if (out / "comparison").is_file():
        SIZE, SAMPLES = 768, 6
        DIRECTIONS["side"] = (0.75, -1, 0.40)
    recipe = out / "recipe.json"
    if not recipe.exists() and not recipe.is_symlink():
        recipe = None
    outputs = (("output.glb",) if recipe else ()) + OUTPUTS
    require(all(not (out / f).exists() and not (out / f).is_symlink() for f in outputs),
            "Choose a fresh output folder")
    with TemporaryDirectory(dir=out, prefix=".review-") as tmp:
        stage = Path(tmp)
        try:
            render(args, stage, recipe)
        except Refused as exc:
            (stage / "failure").write_text(str(exc))
            (stage / "failure").rename(out / "failure")
            raise
        # Publish the report last so readers can distinguish completed jobs.
        for name in outputs:
            (stage / name).rename(out / name)


if __name__ == "__main__":
    main()
