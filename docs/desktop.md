# Prop Dragon Desktop for Apple silicon

The Electron app includes the local studio source, a launcher and two performance comparisons. The library, Copper, LOD reviews, Sound Studio, Perform and Metrics use the same Angular interface as the browser. The Desktop launcher also works without the studio for native GLB rendering.

## Build the app

Use macOS on Apple silicon with Git, Node.js 22.22.3 or later in the Node 22 line, npm, ARM64 Python 3.11+ and Xcode Command Line Tools. Install Docker Desktop with Compose v2 and Linux AMD64 emulation for the studio. Desktop connects to the local Docker Desktop socket at `~/.docker/run/docker.sock` and uses the default builder. Native tools use Blender 5.2 and Godot 4.7 in Applications. Install Python into a standard Homebrew or /usr/local/bin path so the Dock can find it.

From a clean Git checkout run the following.

```sh
npm --prefix desktop ci
npm --prefix desktop test
python3 -I -B desktop/tests/render_test.py
npm --prefix desktop run package
open "desktop/out/Prop Dragon-darwin-arm64/Prop Dragon.app"
```

Move the app to Applications before setting up a long-term installation. The build uses the Git index to select runtime paths and packages their contents from the working tree. Keep local configuration out of tracked files. The build includes the Electron and Chromium notices and signs the result locally with an ad hoc signature. It has no Developer ID signature or Apple notarization. For development use `npm --prefix desktop start`.

## Open a workspace

- **Open existing installation** opens the running command-line studio on port 9147 when its Compose service and API are healthy. It uses that installation's database, projects and configured providers. Browser selections and read markers are separate. Manage that installation with its original launcher.
- **Start studio** builds and starts a separate local Docker stack on port 19149. First launch downloads dependencies and creates Workshop assets, which can take several minutes. Wait for the studio window. It starts without provider keys. Use **Open studio** when the service is already online.
- **Add project** in the Desktop window registers a folder containing a regular `project.godot` file. The app mounts it read-only and refreshes the Desktop service. Finish pending work first. The new mount appears in the project picker. If a key is configured, [automatic labels](library.md) can send relative filenames to the configured provider.
- Use **File → Desktop & Benchmarks** or **⌘⇧D** to bring back the launcher. Keep the studio window open in the background for macOS notifications when an observed Copper review finishes. Downloads use the system save dialog. Camera and microphone requests need explicit permission.
- **Stop service** stops only the Desktop installation. Quitting the app leaves Docker services and data intact. After upgrading the app, stop and start the service to rebuild from the updated source.

## Native workflows

**Choose GLB** reads a trusted, self-contained binary glTF 2.0 file up to 64 MiB. Pick a writable folder outside your project. The app runs a factory-startup ARM64 Blender CPU process on a temporary copy with automatic script execution and network access disabled. An unavailable macOS sandbox blocks this operation. Finder reveals a new folder with an editable imported Blender scene, two PNGs and a JSON report. Review imported materials, rigs and motion before use. These files do not represent a Copper approval. The action never installs changes into a game.

**Run comparison** launches a [Blender benchmark](desktop-blender.md) or a [Godot benchmark](desktop-godot.md) against the available local worker image. Build those images through **Start studio** or the commands in the benchmark guides. Each run uses temporary fixtures. No game or AI account is required. The last successful result per tool is saved locally and **Export JSON** saves raw samples and device information. For consistent timings close other heavy workloads. Godot measures the native GPU against software rendering in Docker. Repeat profiling on the target hardware before making shipping decisions.

Copper's automated reviews, optimizations and game-specific LOD benchmarks continue to use isolated Docker workers. The native actions are explicit. Only the bundled launcher has a desktop bridge. The HTTP studio gets its own sandboxed window and cannot request arbitrary host commands.

## Manage the Desktop service from Terminal

Desktop uses the Compose project `prop-dragon-desktop`, image prefix `local/prop-dragon` and a private configuration directory under Application Support. Keep its generated database password together with the matching Docker volumes. Never copy configuration, project data or backups into the app bundle or Git.

For advanced configuration use the bundled launcher from the same installed app. Adjust the path if you installed it elsewhere.

```sh
desktop_gam() {
  DOCKER_CONTEXT='' DOCKER_HOST="unix://$HOME/.docker/run/docker.sock" BUILDX_BUILDER=default \
  GAM_DESKTOP_STATE="$HOME/Library/Application Support/Prop Dragon/studio" \
  COMPOSE_PROJECT_NAME=prop-dragon-desktop GAM_IMAGE_PREFIX=local/prop-dragon GAM_PORT=19149 \
  python3 -I -B "$HOME/Applications/Prop Dragon.app/Contents/Resources/studio/gam" "$@"
}
desktop_gam status
desktop_gam list
```

Use this function in place of `./gam` for [key setup](key-rotation.md), [provider configuration](providers.md), [guarded LOD installation and rollback](lod.md) and project management. Where those guides say `.local/`, use the Desktop state directory above. If you move or disconnect a game, run `desktop_gam forget ID` using the ID from the project list, then reconnect or refresh. Keep the CLI installation and Desktop installation separate.
