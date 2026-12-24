# Test a level-of-detail proposal

On an existing installation, finish any active review and run `./gam refresh-benchmark` followed by `./gam refresh`. A new `./gam up` includes the worker. No game or OpenAI credentials are mounted in the worker.

1. Select the model and open Copper. A completed optimization with three passing, unrejected, progressively smaller meshes offers a Godot comparison. All three remain drafts until individually approved.
2. Check the baseline bias. This is a suggestion from matching references and literal script assignments. Ambiguous or missing hints default to 1. Project logic may choose other values. Match the specific use being tested.
3. Choose **Benchmark in Godot**. The local worker imports copies into a new Godot 4.7 project and times the source at the chosen bias, the same source at the default bias, and the proposed levels. It uses normal importer defaults, ignoring game scripts, custom materials, unrelated scenes and game import overrides.
4. Read both median frame time and draw counters. A smaller custom mesh can still take longer than automatic LOD. A small or inconsistent improvement warrants retesting. Check the default bias first for world props. A close camera or orthographic display may warrant a fixed level.
5. Click **Set up in Godot** for the selector used in the benchmark. For an approved set cache the three imported Mesh resources once. Pass the same array of visible and temporarily hidden linked MeshInstance3D nodes per item. Use a single world-space model width calculated from the original. Call the selector after setup and when camera distance changes. Preserve transforms and existing shader overrides. Keep the original asset and verify every use in the game before replacing anything.

The selector uses 2 and 6 widths with ±10% hysteresis. Its high bias avoids a second reduction at the sampled distances. Confirm actual primitive counts at all target distances. The benchmark checks each level’s submitted count against the reviewed GLB. A custom chain can increase resident memory, import time and download size. Avoid loading three copies of the same textures.

## Measurement boundaries

One centered mesh, original material, no shadows, 60° perspective and a 1280 × 720 viewport. Camera distances are 1, 3 and 9 times the mesh’s longest dimension. Each mode runs in three rotated blocks with four discarded frames and eight measured synchronized frames per block. The report stores all 24 times, median, nearest-rank p95, renderer and adapter. Rerunning replaces the report for this review. Only the newest completed run on the same asset version informs Optimize chat.

Docker uses Mesa software rendering. This is an engine microbenchmark. It cannot predict the game’s GPU frame rate, memory usage, visual popping or motion quality. Profile those on a representative target with project shaders, animation and gameplay enabled.

## Applying a measured integration

The self-hosted installer supports one measured candidate plus the original, including game-specific bindings for several uses. A trusted local adapter prepares a package after testing a copy of the game. The model chat, web client and renderer have no authority to supply target paths or run code on the host. Treat a package like a code patch. Only stage one you trust. Copper cannot infer and validate arbitrary gameplay scripts from a mesh.

1. Prepare a private directory with `manifest.json` and `after/` containing the exact tested files in their final relative paths. Only replacement GDScripts and new Godot binary resources are supported. Keep packages outside the game and outside public source control.
2. Run `./gam stage-lod /absolute/path/to/package`. This validates the original and old file hashes, saves the proposed bytes and backups under `.local/lod/<digest>/`, registers a one-day request and starts a host listener for that digest. Game mounts remain read-only for Docker. The listener uses a local Compose exec connection to the app database. There is no new network port.
3. From the notification or project conversation, open the model review. Check the in-game evidence, impacts, script diffs and resource hashes. Close Godot and stop other writers. Choose **Install in Godot…** and **Approve and install**, or decline. Approval is independent of download permissions. The server rechecks the current review, source, uses and candidate. The listener will only apply the local bytes for that exact approval.
4. Wait for **Installed and verified** before restarting the game. Check the actual camera, animated pieces, materials, transitions, memory and frame time. Use `./gam undo-lod <digest>` on the host to reverse the package. Undo stops if installed files have changed.

Use `./gam listen-lod <digest>` if a host or app restart interrupted the listener. Check `listener.log` in the backup directory if installation stops. Writes use a per-project lock and individual atomic file replacements with rollback on ordinary errors. A crash during a multi-file change can leave mixed versions. Compare the files with the hashes in `ticket.json` and restore any originals from the corresponding hash-named backups before restaging. Never discard the backups while an installation is pending.

The manifest uses the project and asset IDs from the Copper review, the completed run ID, the exact benchmark timestamp (`lod.at`), the original and candidate SHA-256 values, a one-based take, human-readable strategy and evidence, and a map of relative files to original SHA-256 values. Use null for new resources. Example shape with placeholder values:

```json
{
  "project":"PROJECT_ID", "asset":"ASSET_ID", "run":"REVIEW_UUID",
  "source":"assets/prop.glb", "original":"SOURCE_SHA256", "take":1,
  "candidate":"TAKE_SHA256", "benchmark":"BENCHMARK_TIMESTAMP",
  "strategy":"Detail near, imported automatic LOD elsewhere",
  "evidence":"Include renderer, hardware, samples, timing and limitations.",
  "files":{"game/prop.gd":"BEFORE_SHA256","assets/detail.res":null}
}
```

Strategy and in-game evidence come from the trusted adapter. The app checks the recorded review identity and hashes, not the semantic correctness of a script or the accuracy of a supplied performance report. The private package and changes are never bundled in the application image.
