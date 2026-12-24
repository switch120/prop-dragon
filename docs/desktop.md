# Prop Dragon Desktop for Apple silicon

Opening Prop Dragon starts the local service and goes straight into Studio in one window. The app bundles the web client, API, PostgreSQL 18 and two Workshop visuals. It runs the installed Apple silicon editions of Blender 5.2 and Godot 4.7 from Applications. Blender uses Cycles CPU for paired previews. Godot uses the Apple GPU for LOD tests. The optional visual review, planning and advice providers still need a network connection and account.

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

## Workspace and settings

Switch between **Assets**, **Copper**, **Sound**, **Checks** and **Metrics** on the left. The project menu and **+** button at the top change or register projects. **Render GLB** opens a native file picker for a standalone Blender render.

Use the **Local** profile button in the bottom left and choose **App settings** (⌘,). Opening settings preserves the current workspace and draft. General lets you reopen the previous project or start with Workshop and switch to a compact icon toolbar. Save unsaved takes before **Stop studio**. Starting again uses the same window. Closing the window hides it. Reopen it from the Dock or quit the app to shut down the service.

**Performance** (⇧⌘D) runs native sample benchmarks and exports the results as JSON. You can close settings while a benchmark runs. The **Local tools** indicator is a shortcut to this tab. Project-specific findings remain in **Checks**.

## Local profile

Prop Dragon uses one local profile per macOS user. No Prop Dragon login is required. Display preferences are saved in the local Studio session separately from provider credentials. The Codex login and OpenAI key do not create a Prop Dragon account. OAuth, cloud sync, storage connections and online asset libraries are future work.

## Native storage and providers

The profile is in `~/Library/Application Support/Prop Dragon/native`. Keep it private. The database listens only on a per-launch Unix socket. The API binds to loopback on port 19150 and requires a per-launch Desktop session header. The sandboxed renderer uses a limited preload bridge. Electron checks the sending window, main frame, exact local URL and allowed action. File and folder selection stays in native dialogs.

- **Add project** registers a local folder with a regular `project.godot`. Desktop reads the original files and writes drafts to the native profile. Use trusted local folders. The scanner has the user's normal filesystem access. Reviews never run game scripts. Automatic cloud labeling is off.
- A new profile starts without credentials. Use the [private key prompt](key-rotation.md) for the dedicated OpenAI API key. The app reads selected settings from `providers.env` in the native profile. Restart the studio after changes. If upgrading from a linked provider file, configure a dedicated key here. The old link is ignored.
- To route discussion and performance advice to a locally signed-in ChatGPT Codex CLI, set `codex` in `settings.json` to a supported model ID. This worker uses the local CLI login and separate temporary queue. Check availability in Metrics. It receives a text summary, has no API key and does not fall back to API billing. Visual reviews use the OpenAI API.
- Each installation has its own catalog, drafts, chats, metrics and spending limits. If sharing a key, account for usage across installations. Copying project registrations does not migrate the database. Back up the whole native directory with the application closed.

## Reviews and measured LOD

Start an optimization from the project conversation to include a Godot run and recommendation when all three reductions pass. A review from the model inspector allows a separate benchmark. Desktop copies model bytes and fixed scripts into private scratch directories. The workers run with network access denied and writes restricted to scratch. A missing sandbox or native tool fails the operation. No game directory is passed to either tool. Cancellation ends the active native process group.

For the optional [LOD installer](lod.md), keep the native studio running. Use Python 3.11+ and adjust the application path if necessary.

```sh
cd "$HOME/Applications/Prop Dragon.app/Contents/Resources/studio"
./gam list
```

The installed launcher connects to the private PostgreSQL socket for staging, listening and undo. Installation requires a trusted package and explicit approval. The profile’s `lod` directory holds rollback files. Keep these with the database and drafts.

## Optional tools

**Render GLB** uses Python 3.11+ and native Blender for manual renders. The [Blender](desktop-blender.md) and [Godot](desktop-godot.md) benchmarks use Python 3.11+ and the installed native applications. Both exclude cloud reviews. For the full workflow see [Copper measurements](native-optimization.md).

A fresh profile has visual samples only. Migrated profiles can retain the Workshop cue and starter library in the profile’s `samples` directory. Imported and recorded audio can be used in either case.
