# Compare native and Docker Godot rendering

Use an Apple silicon Mac with the ARM64 version of Python 3.11 or later, an active desktop session, Godot 4.7 in `/Applications/Godot.app`, and Docker running. Build the local worker once. From the repository root, run the following commands.

```sh
docker build -t local/gam-godot:dev workers/godot
python3 desktop/bench/godot.py
```

The script uses the existing image if already built. For a different local image prefix, set `GAM_IMAGE_PREFIX` to match the installation. Progress goes to standard error and the full JSON report goes to standard output. Close heavy workloads before measuring and repeat the test if the individual trial times vary considerably.

## Workload

A temporary project uses [Copper's selector](../workers/godot/lod.gd) to switch among three generated orange spheres. No game project, imported asset, API key or account is needed. Each case uses the same perspective camera, one directional light, no shadows, 4× MSAA and a 1280 × 720 offscreen viewport. The native launch requests a separate hidden background instance. Both engines use the OpenGL compatibility renderer with VSync disabled. Docker uses software rendering under Xvfb. Native Godot uses the Apple GPU.

| Distance in model widths | Submitted primitives | Draw calls |
| ---: | ---: | ---: |
| 1 | 66,048 | 1 |
| 3 | 16,640 | 1 |
| 9 | 4,224 | 1 |

The benchmark verifies the renderer, adapter, architecture, selected mesh and draw counters. It checks the dimensions and center color of the captured frame for every measured batch. An absent or invalid result stops the comparison.

## Reading the numbers

Each backend runs three times in a fresh process. Each trial records five batches at each distance. Each batch discards four warmup frames, then times eight draws with a rendering sync after each. A single image readback at the end of those eight frames waits for the rendered result and counts toward elapsed time. The report divides the elapsed time by eight to give milliseconds per frame. Engine launch and shutdown are excluded.

Each trial averages the three distance medians with equal weights. The headline result is the median of the three trial scores. Smaller times are better. Divide the Docker median by the native median to compare throughput.

This measures a specific offscreen rendering workload. It includes the difference between software rasterization and GPU rendering, plus any differences in driver or engine patch level. It cannot isolate Docker overhead, predict a game's frame rate, or replace testing on an iPad. For measurements of an actual optimized model, use the separate [Godot LOD review](lod.md).

## Reference measurement

One Apple silicon Mac produced the following results on the generated fixture. Both Godot builds ran ARM64 code. Each row covers 360 timed frames across three fresh processes.

| Backend | Godot | Trial 1 | Trial 2 | Trial 3 | Median ms/frame |
| --- | --- | ---: | ---: | ---: | ---: |
| Docker, Mesa llvmpipe | 4.7 | 20.188 | 17.274 | 16.967 | 17.274 |
| Native, Apple GPU | 4.7.2 | 1.165 | 1.170 | 1.254 | 1.170 |

The native GPU path completed the same workload with **93.2% less time per frame** (14.77× the throughput). Both paths passed all draw count and image checks. These numbers apply to this workload and setup.
