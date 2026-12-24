"""Compare Copper's two-view render on a generated GLB without any game mounts."""

from array import array
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import platform
import shutil
from statistics import median
import subprocess
import sys
from tempfile import TemporaryDirectory
import time

HERE = Path(__file__).resolve().parent
BLENDER = Path("/Applications/Blender.app/Contents/MacOS/Blender")
IMAGE = os.environ.get("GAM_IMAGE_PREFIX", "local/gam") + "-blender:dev"
RUNS = 3
LABELS = {"docker": "Docker CPU", "native": "Native CPU", "metal": "Native Metal"}
# Time a fresh process *inside* the worker as in workers/blender/queue.py.
# Exclude container launch and shutdown, which aren't paid per Copper job.
DOCKER_TIMER = """
import subprocess, sys, time
start = time.monotonic()
subprocess.run(sys.argv[1:], check=True, timeout=180)
print("WALL", time.monotonic() - start)
"""


def trial(root, mode, index):
    stage = root / f"{mode}-{index}"
    stage.mkdir()
    docker = mode in ("docker", "fixture")
    if docker:
        command = [
            "docker", "run", "--rm", "--pull=never", "--platform=linux/amd64",
            "--network=none", "--cpus=2", "--memory=3g", "--pids-limit=256",
            "--user=1000:1000", "--read-only", "--cap-drop=ALL",
            "--security-opt=no-new-privileges", "--tmpfs=/tmp:rw,mode=1777,size=512m",
            "-v", f"{root}:/bench", "-v", f"{root.parent / 'scripts'}:/code:ro", "-w", "/bench",
            "--entrypoint=/opt/blender/5.2/python/bin/python3.13", "--", IMAGE, "-I", "-c",
            DOCKER_TIMER, "/opt/blender/blender",
        ]
        driver = "/code/blender_job.py"
        env = None
    else:
        command = ["/usr/bin/arch", "-arm64", str(BLENDER)]
        driver = str(root.parent / "scripts/blender_job.py")
        env = {"HOME": str(root.parent), "TMPDIR": str(root.parent), "PATH": "/usr/bin:/bin",
               "OMP_NUM_THREADS": "2", "OPENBLAS_NUM_THREADS": "2"}
    command += ["-b", "--factory-startup", "--disable-autoexec", "--offline-mode", "-noaudio", "-t", "2",
                "--python-exit-code", "1", "--python", driver, "--", mode, stage.name]
    start = time.monotonic()
    result = subprocess.run(command, cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            stdin=subprocess.DEVNULL, text=True, errors="replace", timeout=420 if mode == "metal" and index == 0 else 210)
    wall = time.monotonic() - start
    if result.returncode:
        if mode == "metal" and index == 0 and (stage / "no-metal").exists():
            return None
        print(result.stdout[-1800:], file=sys.stderr)
        raise RuntimeError(f"{mode} Blender failed, exit {result.returncode}")
    if mode == "fixture":
        return None
    if docker:
        wall = float(next(s[5:] for s in result.stdout.splitlines() if s.startswith("WALL ")))
    metrics = json.loads((stage / "metrics.json").read_text())
    metrics["wall"] = round(wall, 3)
    if mode == "metal":
        metrics["gpu"] = (stage / "gpu").read_text()
    grid = array("f")
    grid.frombytes((stage / "grid").read_bytes())
    return metrics, grid


def validate(report, grid, digest, baseline):
    if not (report["sourceSha256"] == digest and report["clips"] == ["Wave"] and
            report["bones"] == 3 and report["packedImages"] == 1 and report["meshes"] == 1 and
            report["triangles"] > 0 and report["visible"] and not report["clipped"] and
            (report["width"], report["height"], report["samples"]) == (320, 320, 4) and
            all(0.01 < view["coverage"] < 0.95 for view in report["views"].values()) and
            0 < report["elapsedSeconds"] <= report["wall"] and len(grid) == 2 * 64 * 64 * 4):
        raise ValueError("Unexpected Beacon geometry, timing or render settings")
    reference, expected = baseline
    for key in ("vertices", "triangles", "materials", "frame"):
        if report[key] != reference[key]:
            raise ValueError(f"Beacon {key} mismatch")
    errors = []
    size = 64 * 64 * 4
    for i in (0, size):
        pixels = grid[i:i + size]
        if max(pixels[::4]) - min(pixels[::4]) < 0.1:
            raise ValueError("Blank render")
        error = sum(abs(a - b) for a, b in zip(pixels, expected[i:i + size])) / size
        if not math.isfinite(error) or error > 0.02:
            raise ValueError("Render differs from the Docker reference")
        errors.append(error)
    return max(errors)


def main():
    if platform.system() != "Darwin" or platform.machine() != "arm64" or not BLENDER.is_file():
        raise SystemExit("Install Blender in /Applications and use ARM64 Python on an Apple silicon Mac.")
    with TemporaryDirectory(prefix="prop-dragon-blender-", dir="/private/tmp") as tmp:
        root = Path(tmp) / "results"
        root.mkdir()
        scripts = Path(tmp) / "scripts"
        scripts.mkdir()
        for name in ("copper.py", "editing.py", "verify.py"):
            shutil.copyfile(HERE.parents[1] / "workers/blender" / name, scripts / name)
        shutil.copyfile(HERE / "blender_job.py", scripts / "blender_job.py")
        print("Generating Workshop Beacon in Docker", file=sys.stderr)
        trial(root, "fixture", 0)
        digest = sha256((root / "beacon.glb").read_bytes()).hexdigest()
        baseline = None
        output = {}
        for index in range(RUNS + 1):
            for mode, name in LABELS.items():
                if index and mode not in output:
                    continue
                print(f"{name} · " + (f"{index}/{RUNS}" if index else "warmup"), file=sys.stderr)
                sample = trial(root, mode, index)
                if sample is None:
                    print("Skipping Metal (unavailable)", file=sys.stderr)
                    continue
                if baseline is None:
                    baseline = sample
                report, grid = sample
                error = validate(report, grid, digest, baseline)
                if not index:
                    output[mode] = dict(backend=name, blender=report["blender"], samples=[], wallSeconds=[],
                                        warmup=report["elapsedSeconds"], maxViewError=0)
                    if mode == "metal":
                        output[mode]["gpu"] = report["gpu"]
                    continue
                data = output[mode]
                if report["blender"] != data["blender"] or report.get("gpu") != data.get("gpu"):
                    raise ValueError("Blender or GPU changed during the benchmark")
                data["samples"].append(report["elapsedSeconds"])
                data["wallSeconds"].append(report["wall"])
                data["maxViewError"] = max(data["maxViewError"], round(error, 6))
        for data in output.values():
            data["median"] = median(data["samples"])
            data["wallMedian"] = median(data["wallSeconds"])
        print(json.dumps(dict(tool="Blender", workload="Beacon · 2 × 320 px · Cycles 4 samples",
                              runs=RUNS, unit="s", lowerIsBetter=True, results=list(output.values()),
                              sourceSha256=digest, triangles=baseline[0]["triangles"],
                              architecture=platform.machine(), threads=2), allow_nan=False))


if __name__ == "__main__":
    main()
