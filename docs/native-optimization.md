# Copper optimization and LOD measurements

On one Apple M2 Pro, a complete native review took **44.90 seconds** versus **420.00 seconds** on the Docker stack. This is a 9.35× speedup for one matched pair, with 89.3% less elapsed time. A separate installed-app check using subscription Codex for the final recommendation took 47.53 seconds.

| Elapsed seconds | Docker, API | Native, API | Installed, API + Codex |
| --- | ---: | ---: | ---: |
| Blender, original and three reductions | 388.86 | 21.38 | 20.72 |
| Godot import and LOD test | 9.63 | 3.53 | 3.60 |
| Three visual reviews and final advice | 19.88 | 18.81 | 22.23 |
| Full workflow | 420.00 | 44.90 | 47.53 |

The full timer ran from submitting the optimization through observing the saved recommendation, polling every 300 ms. It includes mesh processing, image comparisons and persistence. The component rows use Copper's per-step meter, so they exclude work between steps. Studio startup and project indexing were outside the timer. The matched runs used the same OpenAI model for the three visual judgments and the final recommendation. The installed check instead used the local Codex CLI for the last step. Model latency and decisions can vary.

All three runs started with the same 65,536-triangle knot. The 26,214, 9,830 and 3,276-triangle candidates were byte-identical across the runs. All passed both the local checks and visual review. Copper recommended keeping Godot automatic LOD at bias 1 on this particular mesh.

The comparison included four pairs of 768-pixel Blender renders at six samples, then the [full LOD test](lod.md). Docker ran Linux x86-64 Blender 5.2.6 under emulation and ARM64 Godot 4.7 with llvmpipe. Native used ARM64 Blender 5.2.1 CPU and Godot 4.7.2 on the Apple GPU. This measures the complete configurations. It does not isolate virtualization cost, estimate game FPS or validate iPad performance.

## Repeat the measurement

With the root npm dependencies installed, generate a new disposable project outside any game.

```sh
node desktop/bench/optimization.cjs create "$HOME/Copper comparison"
```

Register it with both installations. Disable automatic tagging and use the same models, reasoning levels, settings and prompt for both. Start the studio and wait for indexing. The following steps send rendered views and summaries to the configured providers and may incur charges. No installation or game changes are needed.

- In the project conversation, ask to optimize Copper Knot for close, medium and distant views, keeping the shape and material. Use the same wording in each studio.
- Wait for the written LOD recommendation. Inspect the task in Metrics for the step times, local time, provider usage and estimated cost. If any candidate fails or the benchmark is skipped, record the failure separately.
- For an isolated Docker test studio, the fixture runner also accepts `live-review http://127.0.0.1:PORT PROJECT_ID`. This submits one metered job, checks the fixture hash and prints a JSON report. Use the Desktop UI for a running native studio. Keep its session credential private.
