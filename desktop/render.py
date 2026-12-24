"""Render a user-selected, self-contained GLB to a new folder on an Apple silicon Mac."""
from base64 import b64decode
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
from time import monotonic

BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
WORKER = Path(__file__).resolve().parents[1] / "workers/blender"
OUTPUTS = ("model.blend", "front.png", "side.png", "metrics.json")
# Only the private job folder is writable. Blender never sees the user's source
# or output paths. An unavailable sandbox must fail the job, not run unconfined.
PROFILE = """(version 1)
(allow default)
(deny network*)
(deny file-read* (subpath "/Users") (subpath "/Volumes"))
(deny file-write*)
(allow file-write* (subpath (param "JOB")) (literal "/dev/null"))
"""


def require(condition):
    if not condition:
        raise ValueError("Invalid model or incomplete render")


def embedded(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs))
    if "uri" in result:
        uri = result["uri"]
        require(isinstance(uri, str) and re.fullmatch(
            r"data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}", uri))
        b64decode(uri.split(",", 1)[1], validate=True)
    return result


def snapshot(source, copy):
    require(source.suffix.lower() == ".glb")
    with os.fdopen(os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and 28 <= info.st_size <= 64 * 1024**2)
        data = stream.read(info.st_size + 1)
        require(len(data) == info.st_size and os.fstat(stream.fileno()).st_mtime_ns == info.st_mtime_ns)
    magic, version, length, size, kind = struct.unpack_from("<4sIII4s", data)
    require((magic, version, length, kind) == (b"glTF", 2, len(data), b"JSON"))
    require(0 < size <= min(length - 28, 16 * 1024**2) and size % 4 == 0)
    binary, kind = struct.unpack_from("<I4s", data, 20 + size)
    require(kind == b"BIN\0" and binary % 4 == 0 and binary + size + 28 == length)
    doc = json.loads(data[20:20 + size].decode("utf-8"), object_pairs_hook=embedded)
    require(doc["asset"]["version"] == "2.0" and doc["meshes"] and len(doc["buffers"]) == 1)
    buffer = doc["buffers"][0]
    declared = buffer["byteLength"]
    require("uri" not in buffer and type(declared) is int and 0 < declared <= binary < declared + 4)
    copy.write_bytes(data)
    return sha256(data).hexdigest()


def verify(result, digest):
    for name in OUTPUTS:
        path = result / name
        require(not path.is_symlink() and path.is_file() and path.stat().st_nlink == 1)
    report = json.loads((result / "metrics.json").read_bytes())
    require(report["sourceSha256"] == digest and report["renderer"] == "Cycles CPU")
    require(report["visible"] is True and type(report["triangles"]) is int and report["triangles"] > 0)
    with (result / "model.blend").open("rb") as blend:
        require(blend.read(7) == b"BLENDER" and os.fstat(blend.fileno()).st_size == report["nativeBytes"])
    for name in ("front.png", "side.png"):
        with (result / name).open("rb") as image:
            require(image.read(8) == b"\x89PNG\r\n\x1a\n")
    return report["triangles"]


def render(source, parent):
    parent = parent.resolve(strict=True)
    require(parent.is_dir())
    for directory in (parent, *parent.parents):
        require(not os.path.lexists(directory / "project.godot"))
    with tempfile.TemporaryDirectory(prefix="pd-render-", dir="/private/tmp" if sys.platform == "darwin" else None) as temp:
        job = Path(temp)
        model, result = job / "input.glb", job / "output"
        digest = snapshot(source, model)
        for name in ("copper.py", "editing.py"):
            shutil.copyfile(WORKER / name, job / name)
        started = monotonic()
        subprocess.run([
            "/usr/bin/sandbox-exec", "-D", f"JOB={job}", "-p", PROFILE,
            "/usr/bin/arch", "-arm64", BLENDER, "--background", "--factory-startup",
            "--disable-autoexec", "--offline-mode", "-noaudio", "-t", "2",
            "--python-exit-code", "1", "--python", str(job / "copper.py"),
            "--", str(model), str(result),
        ], check=True, cwd=job, timeout=180, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, env={"HOME": temp, "TMPDIR": temp, "PATH": "/usr/bin:/bin",
                                          "OMP_NUM_THREADS": "2", "OPENBLAS_NUM_THREADS": "1"})
        seconds = round(monotonic() - started, 3)
        triangles = verify(result, digest)
        folder = Path(tempfile.mkdtemp(prefix="Prop Dragon-", dir=parent))
        try:
            for name in OUTPUTS:
                with (result / name).open("rb") as src, (folder / name).open("xb") as dest:
                    shutil.copyfileobj(src, dest)
        except OSError:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        return {"folder": str(folder), "seconds": seconds, "triangles": triangles}


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            raise SystemExit("Usage: render.py INPUT.glb OUTPUT_PARENT")
        print(json.dumps(render(Path(sys.argv[1]), Path(sys.argv[2]))))
    except (OSError, ValueError, KeyError, IndexError, TypeError, RecursionError, subprocess.SubprocessError):
        raise SystemExit("Render failed. Check Blender, the embedded GLB and the destination.") from None
