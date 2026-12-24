"""Run inside a factory-startup Blender process on a disposable Beacon copy."""

from array import array
import json
from pathlib import Path
import sys
from types import SimpleNamespace

import bpy

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root))
import copper


def metal_studio(scene, target, scale):
    # The GLB importer resets factory preferences, so select Metal after import.
    camera = cpu_studio(scene, target, scale)
    prefs = bpy.context.preferences.addons["cycles"].preferences
    devices = prefs.get_devices_for_type("METAL")
    if not any(device.type == "METAL" for device in devices):
        (stage / "no-metal").touch()
        raise RuntimeError("No Metal device available")
    prefs.compute_device_type = "METAL"
    for device in devices:
        device.use = device.type == "METAL"
    if not prefs.has_active_device():
        raise RuntimeError("Metal device selection failed")
    scene.cycles.device = "GPU"
    (stage / "gpu").write_text(", ".join(d.name for d in devices if d.use))
    return camera


mode, name = sys.argv[sys.argv.index("--") + 1:]
stage = Path.cwd() / name
source = Path.cwd() / "beacon.glb"
if mode == "fixture":
    # The Workshop generator writes a temporary texture in /tmp. Only invoke
    # it inside the network-isolated Docker container with a private tmpfs.
    from verify import robot
    robot()
    bpy.context.scene.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=str(source), export_format="GLB", export_animation_mode="ACTIONS")
else:
    if mode == "metal":
        cpu_studio = copper.studio
        copper.studio = metal_studio
    copper.render(SimpleNamespace(input=source, reference=None), stage, None)
    # Outside Copper's timer, retain a sparse linear RGBA grid for each view
    # so a blank or materially different result cannot win the benchmark.
    report = json.loads((stage / "metrics.json").read_text())
    grid = array("f")
    for view in ("front", "side"):
        image = bpy.data.images.load(str(stage / f"{view}.png"))
        w, h = report["width"], report["height"]
        pixels = array("f", [0.0]) * (w * h * 4)
        image.pixels.foreach_get(pixels)
        for y in range(2, h, 5):
            for x in range(2, w, 5):
                i = 4 * (w * y + x)
                grid.extend(pixels[i:i + 4])
        bpy.data.images.remove(image)
    (stage / "grid").write_bytes(grid.tobytes())
