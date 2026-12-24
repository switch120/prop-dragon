# Benchmark Copper's Blender renders on a Mac

On Apple silicon, install Blender 5.2 in Applications and build the Workshop
image with `./gam up`. Close other rendering and build jobs. From the checkout,
run the comparison with ARM64 Python 3.11 or later.

```sh
python3 desktop/bench/blender.py
```

The command prints progress on stderr and one JSON report on stdout. It
requires a running Docker engine. It uses the local Blender worker image and
does not pull an image, contact an AI provider, or read registered games. Allow
several minutes. The first Metal run can spend over a minute preparing GPU
kernels. No Metal timing is reported when Cycles has no Metal device.

## What the clock measures

Docker generates the rigged Workshop Beacon once. All backends receive the
same GLB and run `workers/blender/copper.py` on it. Each job imports the GLB,
measures the meshes, saves an editable Blender file, renders two 320 × 320
Cycles previews at four samples, and checks PNG coverage. Both CPU runs use
two Blender threads. Docker uses the existing Linux AMD64 image and worker
limits of two CPUs and 3 GiB. Metal uses the same native launch settings,
with Cycles set to GPU and the CPU removed from the rendering device list.

The report separates the first job for each backend from the median of three
further runs. Each round runs Docker, native CPU and native Metal in sequence.
Every job starts a new background Blender process. Native processes share a
temporary home directory for this comparison only. System driver caches can
persist across separate comparisons.

- `samples` and `median` in seconds from Copper's internal timer. These exclude
  process startup, Docker startup and queue waits.
- `wallSeconds` and `wallMedian` in seconds around the Blender process, including
  startup, exit and extra image checks. Docker times the process inside the
  container to match the resident worker.
- `maxViewError` for the measured views. Each rendered image must have visible
  contents, unclipped edges and a nonblank red channel. Its 64 × 64 sampled
  RGBA grid must stay within 0.02 mean absolute channel error of the matching
  initial Docker view. Geometry counts, materials, packed texture, three bones,
  Wave clip and GLB digest must also agree.

The test deletes the disposable fixture, renders and temporary cache on
completion. The result reflects the full worker configurations, including
platform emulation, filesystem, driver, memory limits and Blender patch
versions. Larger scenes, edits and higher sample counts can rank differently.

## Example result

One Apple silicon run used the 6,002-triangle Beacon. All backends passed the
geometry and preview checks. The largest per-view mean absolute error rounded
to 0.000001 on a 0–1 scale.

| Backend | Blender LTS | First job (s) | Measured jobs (s) | Median (s) | Process median (s) |
| --- | --- | ---: | --- | ---: | ---: |
| Docker CPU | 5.2.6 | 16.716 | 16.996, 16.831, 16.918 | 16.918 | 19.672 |
| Native CPU | 5.2.1 | 0.894 | 0.893, 0.823, 0.834 | 0.834 | 1.580 |
| Native Metal | 5.2.1 | 81.298 | 2.354, 1.782, 1.279 | 1.782 | 2.629 |

For these small previews, native CPU completed the measured work 20.3 times
as fast as Docker CPU. Including process overhead reduced that advantage to
12.5 times. Metal improved across all three measured jobs. On a repeat of the
comparison, the first Metal job took 1.715 seconds with a fresh temporary home.
The initial 81-second delay did not recur. Test a representative larger scene
before choosing a default for other workloads.
