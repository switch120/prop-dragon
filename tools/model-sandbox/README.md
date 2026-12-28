# Desktop model tests

The inspector offers **Model**, **Scene** and **Gameplay**. Model runs in the existing viewer. Scene and Gameplay use the authenticated local Desktop service for mounted Godot projects. The web preview and imported candidates keep model inspection and plan export. They cannot start a process.

## Isolation and controls

The user reviews the plan and selects **Run in a copy**. Only run trusted projects. Godot imports and scene loading can execute project scripts. The scene script itself is not an isolation boundary.

Desktop resolves the selected model and placement against its own catalog. It verifies the GLB again after copying. The host supplies the image ID, runner and commands. No client path, uploaded executable, prompt text or imported report can specify what to execute. Only a digest-pinned suite can supply a custom driver. The runtime receives a disposable copy of engine inputs, an empty profile and a read-only directory for the plan and control messages. Docker runs with networking disabled, no extra capabilities and bounded resources. The real project, app profile, Docker socket, provider credentials and save folders are never mounted. The host accepts bounded frame and audio messages on standard output. It discards arbitrary project logs.

One run at a time. Stopping, closing the inspector or switching models discards the copy. Missing client polling expires a run after one minute. Import and execution timeouts also apply. The tested runtime is the existing offline Apple silicon Docker Desktop image for Godot 4.7.2 Forward+, identified by the digest in the service. The client never pulls it. Use the local desktop-linux context. This is a local preview and requires the tested image.

The Scene button frames a placed GLB, with orbit, zoom, isolation, reset, frame stepping and embedded clip controls. If no placement exists, Scene opens the GLB on a standalone Godot stage. Discovery follows PackedScene instances in text scenes up to 16 levels, 4,096 visits per scene and 128 locations per model. A script preload does not prove placement. Dynamic models may need an adapter.

Gameplay uses a compatible specialist scenario, the chosen placement, or the game entry when there is no placement. If neither exists, the standalone stage is identified. The game supplies the camera where possible. A model can be present in the scene tree and still be off screen. Test controls are short inputs. Acknowledgment means a command reached the runner. Verify its effect in the game. Hidden targets, inherited roots, custom menus, mouse-only games and unsupported resources can require a different scene or a private adapter.

The software-rendered preview samples frames and the master audio bus. Sound starts muted. Scratch imports use reduced texture settings where supported. A frame step advances one engine iteration, which may differ from the game's physics clock. Use separate hardware measurements for timing, memory, sound synchronization and visual approval.

## Verification

After building the service and UI, run the project and Desktop unit tests. On the development Mac, run `node desktop/tests/sandbox.smoke.cjs` from the repository root with Playwright and Chromium available. The check uses an independent profile, temporary PostgreSQL database and a small animated fixture. Set PW_CHROMIUM for a custom executable and SHOTS for private evidence.

For a direct engine smoke test inside the isolated image, copy inspect.gd to a trusted disposable game, import it and mount the exported model plan as /work/out/plan.json. From /work/game on the virtual display run `godot --script res://inspect.gd -- smoke`. This writes /work/out/scene.jpg. Desktop uses the separate interactive mode.
