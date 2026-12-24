# Prop Dragon Desktop for Apple silicon

**Start studio** runs Copper locally without Docker. The app bundles the web client, API, PostgreSQL 18 and two Workshop visuals. It runs the installed Apple silicon editions of Blender 5.2 and Godot 4.7 from Applications. Blender uses Cycles CPU for paired previews. Godot uses the Apple GPU for LOD tests. The optional visual review, planning and advice providers still need a network connection and account.

## Build and launch

Use Node.js 22.22.3, npm, Git, Xcode Command Line Tools and a graphical macOS session with the two native applications installed. Building creates the Beacon and radio examples using those applications. From the repository root run

```sh
npm ci
npm --prefix desktop ci
npm test
npm --prefix desktop test
npm --prefix desktop run package
open "desktop/out/Prop Dragon-darwin-arm64/Prop Dragon.app"
```

Move the app to Applications for persistent use. This local build is ad hoc signed and has no Developer ID signature or Apple notarization. For development run `npm run build` before `npm --prefix desktop start`. The development server uses the same native profile. The visual Workshop examples are prepared during packaging.

## Native storage and providers

The profile is in `~/Library/Application Support/Prop Dragon/native`. Keep it private. The database listens only on a per-launch Unix socket. The API binds to loopback on port 19150 and requires a per-launch Desktop session header. The studio has no Electron preload. Closing the studio window leaves the service available until you stop it or quit the app.

- **Add project** registers a local folder with a regular `project.godot`. Desktop reads the original files and writes drafts to the native profile. Use trusted local folders. The scanner has the user's normal filesystem access. Reviews never run game scripts. Automatic cloud labeling is off.
- A new profile starts without credentials. Place a private `compose.env` in the native profile with a dedicated `OPENAI_API_KEY` or point `providerFile` in the profile's `settings.json` at an existing private Prop Dragon environment file. Never put keys in the application, repository or game folder. Restart after changes. The original file remains the place to rotate a linked key. Only selected Copper settings and the API key are loaded. Database credentials are independent.
- To route discussion and performance advice to a locally signed-in ChatGPT Codex CLI, set `codex` in `settings.json` to a supported model ID. This worker uses the local CLI login and separate temporary queue. Check availability in Metrics. It receives a text summary, has no API key and does not fall back to API billing. Visual reviews use the OpenAI API.
- Each installation has its own catalog, drafts, chats, metrics and spending limits. If sharing a key, account for usage across installations. Copying project registrations does not migrate the database. Back up the whole native directory with the application closed.

## Reviews and measured LOD

Start an optimization from the project conversation to include a Godot run and recommendation when all three reductions pass. A review from the model inspector allows a separate benchmark. Desktop copies model bytes and fixed scripts into private scratch directories. The workers run with network access denied and writes restricted to scratch. A missing sandbox or native tool fails the operation. No game directory is passed to either tool. Cancellation ends the active native process group.

The same checks apply to the native and [self-hosted workflows](lod.md). For the optional, host-approved installer with a native review, keep the app running and use the installed launcher with Python 3.11+.

```sh
native_gam() {
  PD_NATIVE_HOME="$HOME/Library/Application Support/Prop Dragon/native" \
  python3 -I -B "$HOME/Applications/Prop Dragon.app/Contents/Resources/studio/gam" "$@"
}
native_gam list
```

Use `native_gam` in place of `./gam` for staging, listening and undo. This connects the installed bridge to the private PostgreSQL socket. Installation still requires a trusted package and explicit approval. The Docker command-line launcher continues to use Compose.

## Optional tools

**Choose GLB** uses Python 3.11+ and native Blender for manual renders. The [Blender](desktop-blender.md) and [Godot](desktop-godot.md) comparison buttons need Python, Docker Desktop and the corresponding local worker images. These two microbenchmarks exclude cloud reviews. For the full workflow see [Copper measurements](native-optimization.md).

Existing running Docker studios on ports 9147 and 19149 remain separate options. Their databases, login volumes, FFmpeg-generated Workshop cue and starter sound library remain with those installations. Imported and recorded audio can still be used in the native studio. Use the original CLI to manage an existing Docker stack.
