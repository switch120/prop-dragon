"""Time native Godot LOD draws on a known fixture."""
import json
import math
import os
from pathlib import Path
import platform
import shutil
from statistics import mean, median
import subprocess
import sys
import tempfile


HERE = Path(__file__).resolve().parent
GODOT = Path("/Applications/Godot.app")
RUNS = 3
FLAGS = [
    "--audio-driver", "Dummy", "--disable-vsync", "--disable-render-loop", "--quit-after", "5",
    "--resolution", "32x32", "--rendering-method", "gl_compatibility",
    "--rendering-driver", "opengl3", "--script", "res://godot.gd",
]


def execute(directory):
    log = directory / "engine.log"
    err = directory / "errors.log"
    cmd = [
        "/usr/bin/open", "-n", "-g", "-j", "-W", "--arch", "arm64", "-a", str(GODOT),
        "--stdout", str(log), "--stderr", str(err), "--env", f"HOME={directory}",
        "--args", "--path", str(directory), "--position", "-10000,-10000", *FLAGS,
    ]
    process = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
    output = process.stdout + process.stderr
    output += "".join(p.read_text() for p in (log, err) if p.is_file())
    reports = [line for line in output.splitlines() if line.startswith("PD_RESULT ")]
    if process.returncode or len(reports) != 1 or "ERROR:" in output:
        raise RuntimeError(f"Godot did not complete a valid render.\n{output[-1500:]}")
    return json.loads(reports[0].removeprefix("PD_RESULT "))


def validate(report):
    adapter = report["adapter"].lower()
    if "apple" not in adapter:
        raise ValueError(f"Unexpected graphics adapter: {adapter}")
    if (report["arch"] != "arm64" or report["vsync"] != 0 or report["driver"] != "opengl3"
            or report["renderer"] != "gl_compatibility" or report["framesPerBatch"] != 8):
        raise ValueError("Unexpected engine configuration")
    # Godot SphereMesh uses two triangles per longitudinal segment per band.
    for row, widths, segments in zip(report["rows"], (1, 3, 9), (256, 128, 64), strict=True):
        samples = row["samples"]
        if (row["widths"] != widths or row["draws"] != 1 or row["primitives"] != segments * (segments + 2)
                or len(samples) != 5 or not all(math.isfinite(s) and s > 0 for s in samples)):
            raise ValueError(f"Unexpected Godot workload or timing at {widths} widths")


def trial():
    with tempfile.TemporaryDirectory(prefix="dragon-godot-", dir="/private/tmp") as temp:
        directory = Path(temp)
        shutil.copyfile(HERE / "godot.gd", directory / "godot.gd")
        shutil.copyfile(HERE.parents[1] / "workers/godot/lod.gd", directory / "lod.gd")
        (directory / "project.godot").write_text(
            'config_version=5\n[application]\nconfig/name="Prop Dragon Benchmark"\n'
            '[display]\nwindow/size/no_focus=true\nwindow/size/borderless=true\n'
            'window/size/viewport_width=32\nwindow/size/viewport_height=32\n'
        )
        report = execute(directory)
        validate(report)
        return report


def main():
    if platform.system() != "Darwin" or platform.machine() != "arm64" or not GODOT.is_dir():
        raise SystemExit("Install Godot in /Applications and use ARM64 Python on an Apple silicon Mac.")
    results = []
    for index in range(RUNS):
        label = "Native GPU"
        print(f"Godot {label} · {index + 1}/{RUNS}", file=sys.stderr)
        report = trial()
        rows = report.pop("rows")
        if not index:
            results.append(dict(backend=label, **report, samples=[], trials=[]))
        result = results[0]
        if any(value != result[key] for key, value in report.items()):
            raise ValueError("Engine configuration changed between runs")
        result["samples"].append(round(mean(median(r["samples"]) for r in rows), 6))
        result["trials"].append(rows)
    for result in results:
        result["median"] = median(result["samples"])
    print(json.dumps({
        "tool": "Godot", "workload": "1280 × 720 · Copper LOD · 3 distances · 4× MSAA",
        "runs": RUNS, "unit": "ms", "lowerIsBetter": True, "results": results,
    }, allow_nan=False))


if __name__ == "__main__":
    main()
