"""Exercise Copper's real Blender edits on the generated Workshop GLB offline.

Run python3 scripts/check-blender-edits.py after building the Blender image.
Only this test file is mounted. The model and all results stay in a tmpfs.
"""

from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace


def launch():
    image = sys.argv[1] if len(sys.argv) == 2 else "local/gam-blender:dev"
    if not image.startswith("local/") or len(sys.argv) > 2:
        raise SystemExit("Expected the name of a local Blender worker image")
    subprocess.run([
        "docker", "run", "--rm", "--pull=never", "--network=none", "--platform=linux/amd64",
        "--user=1000:1000", "--cpus=2", "--memory=3g", "--pids-limit=256",
        "--cap-drop=ALL", "--security-opt=no-new-privileges", "--read-only",
        "--tmpfs=/tmp:rw,mode=1777,size=512m", "-v", f"{Path(__file__).resolve()}:/opt/check-edits.py:ro",
        "--entrypoint=timeout", image, "--kill-after=5s", "210s", "/opt/blender/blender",
        "-b", "--factory-startup", "--disable-autoexec", "-noaudio", "-t", "2",
        "--python-exit-code", "1", "--python", "/opt/check-edits.py",
    ], check=True)


def exercise(root):
    import bpy
    sys.path.insert(0, "/opt")
    from copper import prepare, render
    from editing import Refused
    from verify import robot, poses

    rig = robot()
    expected_motion = poses(rig)
    bpy.context.scene.frame_set(1)
    source = root / "model.glb"
    bpy.ops.export_scene.gltf(filepath=str(source), export_format="GLB", export_animation_mode="ACTIONS")
    digest = sha256(source.read_bytes()).hexdigest()
    original = root / "original"
    original.mkdir()
    render(SimpleNamespace(input=source, reference=None), original, None)
    reference = original / "metrics.json"
    before = json.loads(reference.read_text())
    assert before["meshes"] == 1 and before["bones"] == 3 and before["clips"] == ["Wave"]

    def recipe(*ops):
        path = root / "recipe.json"
        path.write_text(json.dumps({"edits": ops}))
        return path

    joint = {"kind": "bone", "name": "BadgeSocket", "parent": "Base",
             "head": [0, -.45, 1.31], "tail": [0, -.6, 1.31]}
    badge = {"kind": "add", "name": "SignalBadge", "shape": "sphere", "material": "Amber",
             "center": [0, -.49, 1.31], "size": [.29, .10, .29], "bone": "BadgeSocket"}
    body = {"kind": "reshape", "name": "Shell", "material": "Enamel",
            "offset": [0, 0, 0], "scale": [1.08, 1.05, 1]}
    take = root / "take"
    take.mkdir()
    render(SimpleNamespace(input=source, reference=reference), take, recipe(joint, badge, body))
    result = json.loads((take / "metrics.json").read_text())
    assert before["sourceSha256"] == result["sourceSha256"] == sha256(source.read_bytes()).hexdigest() == digest
    assert result["outputSha256"] == sha256((take / "output.glb").read_bytes()).hexdigest() != digest
    assert result["meshes"] == 2 and result["bones"] == 4 and result["triangles"] > before["triangles"]
    assert result["clips"] == ["Wave"] and result["packedImages"] == before["packedImages"] == 1
    assert result["framing"] == before["framing"] and result["visible"] and not result["clipped"]
    assert result["materials"] == before["materials"]
    checks = result["verification"]
    assert checks["passed"] and checks["nativeReopened"] and checks["maxJointDrift"] < .001
    assert checks["jointSamples"] == 12 and checks["regions"][0]["vertices"] > 0
    assert checks["bindings"] == [{"mesh": "SignalBadge", "bone": "BadgeSocket"}]
    delivered = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    assert max((a - b).length for a, b in zip(expected_motion, poses(delivered))) < .001
    for view in ["front.png", "side.png"]:
        assert (take / view).read_bytes() != (original / view).read_bytes()
    assert (take / "model.blend").read_bytes().startswith(b"BLENDER")

    def width(metrics, material):
        return next(item["size"][0] for item in metrics["inventory"]["regions"]
                    if item["name"] == "Shell" and item["material"] == material)

    assert abs(width(result, "Enamel") / width(before, "Enamel") - 1.08) < .001
    assert abs(width(result, "Face") - width(before, "Face")) < .001

    def check_take(*edits):
        with TemporaryDirectory(dir=root) as folder:
            return prepare(source, Path(folder), recipe(*edits))[2]

    only_joint = check_take(joint)
    assert only_joint["bones"] == 4 and only_joint["triangles"] == before["triangles"]
    assert only_joint["verification"]["bones"] == ["BadgeSocket"]
    parts = [dict(badge, name=shape.title(), shape=shape, bone="", material="",
                  center=[x, -.55, 1.3]) for shape, x in zip(["box", "cylinder", "cone"], [-.5, 0, .5])]
    static = check_take(*parts)
    assert static["meshes"] == 4 and static["bones"] == 3
    for invalid, expected in [
        (dict(badge, bone="Missing"), "rig"), (dict(joint, parent="Missing"), "rig"),
        (dict(joint, tail=joint["head"]), "bounds"), (dict(body, name="No mesh"), "mesh"),
        (dict(body, material="Missing"), "material"), (dict(body, scale=[.4, 1, 1]), "bounds"),
        (dict(badge, name="../bad"), "edit"), (dict(badge, size=[float("nan"), 1, 1]), "bounds"),
        (dict(joint, kind="python"), "edit"), (dict(body, extra=True), "edit")
    ]:
        try:
            check_take(invalid)
        except Refused as exc:
            assert str(exc) == expected, (invalid, str(exc))
        else:
            raise AssertionError(invalid)
    print("PASS · geometry, material region, rigid bind, socket-only export, motion, Blender reopen, GLB reimport and refusals")


if __name__ == "__main__":
    if Path(__file__) == Path("/opt/check-edits.py"):
        with TemporaryDirectory() as tmp:
            exercise(Path(tmp))
    else:
        launch()
