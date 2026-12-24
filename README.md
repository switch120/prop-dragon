# Prop Dragon

A local desktop studio for Godot projects. The game folders stay read-only while you work on copies. Switch projects, search by name or source path, orbit a GLB, play its embedded animation clips and audition sounds. Inspect where a file or procedural builder is referenced before changing it in the original tools.

## Prop Dragon Desktop

On an Apple silicon Mac, [build the Electron app](docs/desktop.md) to run the studio and Copper without Docker. Desktop bundles the API and PostgreSQL and uses installed native Blender and Godot applications. See the [full optimization and LOD measurements](docs/native-optimization.md). The [Blender](docs/desktop-blender.md) and [Godot](docs/desktop-godot.md) comparisons use synthetic assets and report separate measurements for each backend.

## Start the Workshop in a browser

Use a local Docker engine with Compose v2, Git, Python 3.11+ and a browser with WebGL 2. On Apple Silicon, enable Linux AMD64 emulation for the Blender worker. The first build downloads the toolchains and public dependencies. No account or API keys are needed.

```sh
./gam up
./gam verify
python3 scripts/check-workers.py
```

Open [the asset library](http://127.0.0.1:9147/). The **Workshop** generates a rigged robot with a Wave animation, a radio rendered in Godot and a three-second audio cue. Use **Local tools** to see the versions and renderer. Choose a model and use its [inspector tabs](docs/model-studio.md) to try a material tint, trace an attachment, compare poses or run model checks. Open [Sound Studio](docs/sound-studio.md) to audition the starter library, compare a cue and check credits. Set `GAM_PORT` before starting to use a different host port.

## Try the studio tools

- **[Assets and Performance](docs/library.md)** provide searchable tags, map flight and project checks. With a configured key, opening a project automatically categorizes new assets using relative names and related filenames. Use `COPPER_AUTO_LABELS=off` to keep tagging local.
- **Copper** in the library opens the ongoing conversation for this project. Type a direct request such as “Optimize Breaker”. When the send button reads **Optimize Breaker**, Enter starts a metered review, a Godot benchmark and an LOD recommendation. Use **Ask only** for advice without a model job. For custom instructions choose the file and use **Start edit** or **Start optimization**. The project thread links to the model and its review. Chat shares recent messages and a limited catalog selection with the configured discussion provider.
- In the inspector, **Copper** opens model topics. **Expand** gives the conversation the whole workspace. **Show model** restores the preview. **Blender review** holds the candidates. Click any render for native pixels, fit or 2×. **Compare** opens the split view for a reduction. The bell lists the latest 80 conversations and review runs across mounted projects. Read markers are local to this browser.
- **Ask Copper** starts a discussion for this asset. Choose **Optimize** in the dropdown to discuss performance or compare three lower-poly versions of a static mesh. Copper offers a [Godot LOD benchmark](docs/lod.md) for a complete passing set. Use **Edit in Blender** to add a part, reshape a mesh, bind a new attachment to a joint or adjust a finish, scale or clip speed. [Copper](docs/copper.md) renders and reviews up to three drafts and offers passing candidates for export approval. For this optional feature, [set up and rotate a dedicated OpenAI key](docs/key-rotation.md).
- **[Provider routing](docs/providers.md)** configures reasoning by task, an optional isolated Codex worker and three independent review roles.
- **[Metrics](docs/metrics.md)** tracks Copper usage, estimated costs and forecasts across the installation or for one project. Expand a task to see each step or try a hypothetical hosted plan. The default allowance is $100 per UTC month across projects.
- **Sound Studio → Add sound** records, imports or synthesizes takes. Trim, split and compare them, then save a WAV.
- **Animation or Rigging → [Perform](docs/perform.md)** compares a video take with the selected model. Mark two or more poses for a bone to export an animated GLB. Recordings stay in the browser. Download your work before leaving.

## Register games

Choose local folders that contain a real `project.godot`. Docker must have access to the folders, and its app user must have read and directory traversal access.

```sh
./gam add "/path/to/first game" "/path/to/second game"
./gam list
./gam refresh
```

Select a project in the top bar. Search with `/` and use the filters to narrow results. Drag a model to orbit, scroll to zoom or choose **Focus preview**. Escape leaves focus mode. The browser remembers the last selection per project.

- Use `./gam pin ID` to keep a project current in the background. Get its ID from `./gam list`. Use `./gam unpin ID` to go back to scanning while open.
- Use `./gam forget ID` to remove a mount. Its local database cache remains. A project ID depends on the canonical path, so moving a game requires registering it again.
- Apply changes with `./gam refresh` when running or `./gam up` when stopped. The refresh command rebuilds just the app and preserves the database and generated samples. For a Copper renderer upgrade, let any review finish, run `./gam refresh-renderer`, then `./gam refresh`. Use a full start for changes to the sample generators.
- Use `./gam status` and `./gam logs` for diagnostics. The three sample generators and volume initializer normally exit successfully. The separate Copper renderer stays available for jobs. Use `./gam stop` to stop the installation while preserving its named volumes.

## How the pilot works

The Angular client polls the NestJS API every four seconds. PostgreSQL stores a separate catalog per mounted project. Startup scans each game once, with up to two projects being scanned at once. The server checks active and pinned projects every six seconds. A game becomes inactive after 16 seconds without a request. On return it catches up. The browser refreshes affected previews when a scan detects new or replaced files. It does not control a running game.

The scanner reads project settings and literal resource references in GDScript, text scenes and text resources. It lists GLBs, WAV, OGG, MP3, TSCN and likely geometry builders. An identical GLB shares one row with its other paths. Direct references are clues about use. Dynamic paths, runtime variants, UID-only links and import settings can change the actual result. Verify behavior in the existing tools. The code skips links, hidden folders, nested games, common generated folders, empty files, source over 2 MiB and media over 256 MiB. Study folders with `.gdignore` may contain useful duplicate models.

GLB previews use embedded resources and Three.js. Project scenes and procedural scripts show references only. Browser audio decoding varies by codec. Mini waveforms let you play from the clicked position without selecting a comparison. They decode local files up to 20 MiB. The large Assets player shows a waveform below 16 MB and retains native controls for larger files. The Workshop uses independent offline workers for Blender, Godot and FFmpeg, each with an original fixture and no game mounts.

## Data boundaries and rollout

Use only on a trusted local host. The listener is bound to loopback and has no account system. Keep it off shared networks. The app receives read-only project mounts. The catalog exposes indexed media and relative references. The Copper API also accepts requests, cancellations and review decisions. It never runs game scripts. Keep secrets outside projects, and keep the ignored `.local/` directory private. Preserve its database password alongside the PostgreSQL volume when relocating the installation.

You control export approval. A separate [local LOD installer](docs/lod.md#applying-a-measured-integration) can apply an explicitly staged, reviewed package. Export approval alone never writes to a project. Openverse search is optional and manual. Legacy history import, per-use approvals and general-purpose installation are future work. This public source preview does not grant a separate open-source license. Third-party components retain their own licenses.

See the [Fresh Project direction](docs/fresh-projects.md), [test guide](docs/testing.md), [workflow acceptance checklist](docs/parity.md) and [private snapshot procedure](docs/snapshots.md).
