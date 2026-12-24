# Native Godot frame time

Use **Local → App settings → Performance → Run benchmark** in the Godot card with Godot 4.7 and ARM64 Python 3.11+ installed on an Apple silicon Mac.

A temporary project uses [Copper's selector](../workers/godot/lod.gd) to switch among three generated orange spheres. No game project, imported asset, API key or account is needed. Each case uses the same perspective camera, one directional light, no shadows, 4× MSAA and a 1280 × 720 offscreen viewport. The native launch requests a separate hidden background instance. Godot uses the OpenGL compatibility renderer with VSync disabled. The test requires an Apple GPU.

| Distance in model widths | Submitted primitives | Draw calls |
| ---: | ---: | ---: |
| 1 | 66,048 | 1 |
| 3 | 16,640 | 1 |
| 9 | 4,224 | 1 |

The benchmark verifies the renderer, adapter, architecture, selected mesh and draw counters. It checks the dimensions and center color of the captured frame for every measured batch. An absent or invalid result stops the comparison.

## Reading the numbers

The native benchmark runs three times in a fresh process. Each trial records five batches at each distance. Each batch discards four warmup frames, then times eight draws with a rendering sync after each. A single image readback at the end of those eight frames waits for the rendered result and counts toward elapsed time. The report divides the elapsed time by eight to give milliseconds per frame. Engine launch and shutdown are excluded.

Each trial averages the three distance medians with equal weights. The headline result is the median of the three trial scores. Smaller times are better.
