# Prop Dragon Desktop for Apple silicon

For a standalone build without sign-in or AWS, follow [Prop Dragon Local](workspaces.md). The steps below describe connected Desktop.

Choose **Sign in to Prop Dragon** and complete sign-in through your default browser. The confirmation page tells you when you can close the tab. Prop Dragon returns to the foreground. The local service starts only after verification of an active membership. The app bundles the web client, API, PostgreSQL 18 and two Workshop visuals. It runs the installed Apple silicon editions of Blender 5.2 and Godot 4.7 from Applications. Blender uses Cycles CPU for paired previews. Godot uses the Apple GPU for LOD tests. The optional visual review, planning and advice providers still need a network connection and account.

For **Model**, **Scene** and **Gameplay**, see [model inspection](model-studio.md) and [disposable Godot tests](../tools/model-sandbox/README.md). The local sandbox preview runs in Docker Desktop. It does not require opening native Godot.

## Build and launch connected Desktop

The pilot requires [operator enrollment](../infra/members/README.md) for the membership, privacy and usage APIs. An unapproved installation cannot connect. Earlier desktop builds without request signing cannot use these APIs.

Use Node.js 22.22.3, npm, Git, Xcode Command Line Tools and a graphical macOS session with the two native applications installed. Building creates the Beacon and radio examples using those applications. Configure the [Cognito provider](../infra/identity/README.md) and [membership service](../infra/members/README.md) first. Copy `desktop/identity.example.json` to `desktop/identity.json` and supply the four public values for your deployment. To include Usage and generation privacy, use the [Community verification command](../infra/community/README.md) with `--connect` before packaging. It adds the optional `communityUrl`. The local file stays out of Git. From the repository root run

```sh
npm ci
npm --prefix desktop ci
npm test
npm --prefix desktop test
npm --prefix desktop run package
open "desktop/out/Prop Dragon-darwin-arm64/Prop Dragon.app"
```

Move the app to Applications for persistent use. For a stable local signing identity, use `security find-identity -v -p codesigning` and save just the 40-character fingerprint of your Apple Development certificate in the ignored file `desktop/signing.local` before packaging. The private key stays in Keychain. The main app, renderer and generic Node helper have the [JIT entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.allow-jit). Packaging launches the signed helper in Node mode to catch V8 startup failures. Builds with a pin fail if that identity is missing. An unconfigured checkout retains the ad hoc build option. Local development signing does not include Developer ID distribution or notarization.

macOS uses the app’s [designated requirement](https://developer.apple.com/library/archive/documentation/Security/Conceptual/CodeSigningGuide/AboutCS/AboutCS.html) for Keychain continuity. An ad hoc signature can change with every update. The first change to Apple Development signing may require approval once. If you recognize the installed Prop Dragon requesting its own saved sign-in item, **Always Allow** can remember that app for the item. Do not grant access to all applications or change signing key access. A different signer or changed Keychain policy may prompt again.

For development run `npm run build` before `npm --prefix desktop start`. The development server uses the same native profile. The visual Workshop examples are prepared during packaging.

## Private beta distribution

Use the [Mac release checklist](mac-beta.md) for another person’s Mac. The connected beta command has its own Developer ID Application pin and output directory. Local signing and enrollment stay independent.

## Workspace and settings

Switch between **Models**, **Studio**, **Community**, **Checks** and **Project** on the left. Choose **Maps** in Models to explore a level with Free fly. Choose **Open project** at the top to see cloud and local projects. Select a name to switch projects, or **Play & edit** to reopen a saved game and download its Godot ZIP. The arrows beside the current project still switch projects directly. Use **New project** to start something new. **Render GLB** opens a native file picker for a standalone Blender render.

**Models** keeps the entire catalog searchable by type. Open **Copper · Project chat** above the search field or select a file to discuss that asset. The bottom drawer lets you choose a conversation and switch between **Model**, **Split** and **Chat**. The right panel icon beside the filename toggles details independently. Collapsing Copper preserves your draft. Enter sends the displayed action and Shift+Enter starts a new line. Save important notes before quitting or reloading.

Open **Animation**, **Rigging** or **Sounds** in model details to start in **Studio** with that model selected. Starting in Studio lets you save an unfitted item instead. Read the [motion and rigging guide](perform.md) and [sound guide](sound-studio.md). Sound triggers document intended playback in this workspace. The game still needs the corresponding playback logic.

**Usage** above Account shows quick balances on hover. Click for both credit pools, weekly bonus, resets and the [pilot rates](usage.md).

**Community** opens the starter library. Preview a motion by hovering or focusing its thumbnail, then choose it to fit a copy. Choose **Prepare to share** to review components and sign a private credit draft with a creator or studio name. The JSON export records a proposed license and byline. It contains no project binaries and grants no rights. The separate **Export local ZIP** action prepares selected files for local inspection after you confirm permission. See the [hosted library decision](community.md).

Use the account menu in the bottom left and choose **App settings** (⌘,). Opening settings preserves the current workspace and draft. Connected Desktop defaults to Prop Dragon AI. Select a personal option under General → Copper provider on any plan. Restart after saving. General also lets you reopen the previous project or start with Workshop and switch to a compact icon toolbar. Save unsaved takes before **Stop studio** or **Sign out**. Both stop the service and require a new login. Closing the window hides it and leaves the session active. Reopen it from the Dock. Quitting preserves your sign-in if you chose to stay signed in.

**Performance** (⇧⌘D) runs native sample benchmarks and exports the results as JSON. You can close settings while a benchmark runs. The **Local tools** indicator is a shortcut to this tab. Project-specific findings remain in **Checks**.

### Copper companion

Click Copper in the Desktop toolbar or press **⌥⌘K**. Choose the selected asset in Models or the current project. Expand a check for a local explanation, paste an error, or start with **First steps** or **Technical advice**. **Review in chat** prepares an editable question in the existing conversation. Review the context, provider and cost there before sending. Opening the companion and viewing checks use no AI credits.

In the packaged Mac app, paste a PNG screenshot into the question box to extract text locally with Apple Vision. Crop to the relevant error first. Check the transcription and remove private details. The box holds 900 characters. Copper only receives the text you send. There is no screen capture or background clipboard reader.

**Float on desktop** keeps Copper above other windows for this session. Drag his name to move him. Click him or press **⌥⌘K** from another app to return to Studio. If another app owns the shortcut, click Copper instead. Use **×** on the name strip to dock him. He rests when idle and follows Reduce Motion. You can also pause motion in the panel or disable the companion in **Settings → General**. Chat stays available.

### Window placement and Mac desktops

Prop Dragon remembers the display you use and the last size you chose for a floating window. Drag the window to another display to change where it opens. After quitting, it reopens centered on the remembered display and fits within its current work area. If that display is disconnected, it uses the screen under the pointer. A temporary fallback keeps your saved size and display available for when you reconnect.

For a specific Mission Control Space, switch to that desktop and Control-click **Prop Dragon** in the Dock. Choose **Options → Assign To → This Desktop**, or choose the desktop entry for your display. The assignment menu appears when multiple Spaces exist. Choose **None** to release the assignment. macOS manages this setting. Find the steps in **Help → How to Choose a Desktop Space…** or [Apple’s guide to Spaces](https://support.apple.com/guide/mac-help/work-in-multiple-spaces-mh14112/mac).

## Local profile

Studio saves and contribution drafts live in IndexedDB inside the desktop app’s persistent browser partition. Each member and project gets a separate collection. These files stay local and can include source recordings and pictures. Preserve the full Prop Dragon application support directory, including the browser partition, when backing up. Clearing browser storage can erase them. Game files and the native PostgreSQL catalog do not contain these saves.

Sign out before switching accounts. Each verified member gets a separate local catalog, browser storage, drafts, provider settings and project list. The original profile stays in `native`. Additional profiles use `profiles/<member-id>/native` under the same Application Support directory. Only the most recent remembered sign-in can resume. On upgrade, check the account in the **Link studio** prompt before linking an existing catalog. The native profile stores the immutable membership ID in `member-id`. Only that identity can reopen the profile in the app. Use separate macOS accounts when sharing a machine with another person. Sign-in does not encrypt files or restrict the local operating system owner. Back up the profile before an upgrade. Keep the owner marker with the data.

The desktop app requires an internet connection on launch. It checks membership every minute while running. A suspension locks Studio on the next successful check. If connectivity fails, access lasts at most until the current 15-minute token expires. Save work regularly. With **Stay signed in on this Mac** on, Electron uses macOS Keychain through asynchronous safe storage to encrypt a Cognito refresh credential under the application's private `studio` directory. Quit and relaunch use the saved credential for up to the remaining 30-day grant lifetime. Each launch obtains a fresh ID token, verifies its identity and checks membership before opening the local profile. On a shared Mac use separate macOS accounts and turn this setting off. The enrolled installation also requires Keychain access for its own credential, even with remembered sign-in off. If unavailable, restore Keychain access or use the separate Local edition. A signed-in Google browser session may still let you authenticate quickly. Explicit sign-out removes the saved credential and attempts refresh-token revocation. Google may remain signed in to your browser.

**Account** lets you save a display name, optional studio name and desktop review notification preference to your membership. Leave the display name blank to show the verified email. Updates never change your Google identity or transfer a catalog. You can separately opt in to product news and offers or withdraw that choice. New signups begin on Community with email offers off. The account service stores identity, contact, membership, consent and activity data. Sign-in sends no game files, recordings or provider keys. Contact support@aethercode.com for help.

**Always keep generated assets private** in Account saves a privacy preference with the Community service. A change applies immediately, independently of Save profile. If someone changed it on another device, the app reloads the current value so you can decide again. Switching it off never authorizes sharing. See [generated asset rules](generated-assets.md).

**Members** is available only to global administrators. It supports per-page email filtering, plan changes and suspension or restoration of ordinary members. Plans set [pilot credit allowances](usage.md) without charging cards. The first admin requires a separate [verified operator action](../infra/members/README.md). The desktop package uses the public identifiers in `desktop/identity.json` with [Google and Cognito](../infra/identity/README.md). The pilot is in testing. Google’s [basic sign-in exception](https://support.google.com/cloud/answer/15549945) permits authentication outside its tester list. Use a server-side invitation check if access must be limited to named testers. Before public launch switch Google's public support address to support@aethercode.com, publish the privacy notice and verify the production return to the app.

## Native storage and providers

The profile is in `~/Library/Application Support/Prop Dragon/native`. Keep it private. The database listens only on a per-launch Unix socket. The API binds to loopback on port 19150 and requires a per-launch Desktop session header. The sandboxed renderer uses a limited preload bridge. Electron checks the sending window, main frame, exact local URL and allowed action. File and folder selection stays in native dialogs.

- **Add folder** attaches a local folder to the selected project with a regular `project.godot`. Desktop reads the original files and writes drafts to the native profile. Use trusted local folders. The scanner has the user's normal filesystem access. Reviews never run game scripts. Automatic cloud labeling is off.
- A new profile starts without credentials. Use the [private key prompt](key-rotation.md) for the dedicated OpenAI API key. The app reads selected settings from `providers.env` in the native profile. Restart the studio after changes. If upgrading from a linked provider file, configure a dedicated key here. The old link is ignored.
- To route discussion and performance advice to a locally signed-in ChatGPT Codex CLI, set `codex` in `settings.json` to a supported model ID. This worker uses the local CLI login and separate temporary queue. Check the provider in App settings. It receives a text summary, has no API key and does not fall back to API billing. Visual reviews use the OpenAI API.
- Each installation has its own catalog, drafts, chats, metrics and spending limits. If sharing a key, account for usage across installations. Copying project registrations does not migrate the database. Back up the whole native directory with the application closed.

## Keep local asset versions

Open **Creations** for the selected project to [save a model locally or review a Copper import](creation-import.md). The same review handles requests from a project-bound Copper plugin.

Open **Asset library → History** to protect individual files, all models or every supported model and sound in a registered Godot project. You can also open **History** on an asset. Capture starts off and remembers your choices. The default limit is 3 GiB across projects in your Desktop profile, with at least 10 GiB kept free. [Review versions, manage space and restore files](asset-history.md).

## Apply reviewed edits

**Feedback → Apply to game** installs selected, approved audio edits or supported Broadcast Zed flight adjustments after a native confirmation. Check the folder and exact file list first. See [apply and undo](library.md#apply-approved-feedback-on-mac) for scope, backups and recovery.

## Play a Godot project and review runs

Select a registered Godot project and choose **Play game** in the header. Confirm the folder only if you trust its code. Desktop uses Godot in Applications, imports assets headlessly and launches the game with FPS reporting. Godot can update its import cache and execute project code with your Mac permissions. Play uses files on disk. Pending approvals stay in Feedback until you apply them. **Stop game** targets only the process Studio started.

### Choosing a play mode

**Playtest presets** appear beside Play game in registered Godot projects. **Standard** launches with no additional game options. Choose an option directly or open **Manage presets** to combine up to eight, name the preset and **Save and select**. Open the same manager to edit or delete a saved preset, or choose **New preset** to keep both. Choices are private to the active profile and project on this Mac.

Copper scans local GDScript for boolean switches the game checks with `OS.get_cmdline_user_args()`. It shows the script and line and, where available, an excerpt from the project README. Detection runs on this Mac without an AI request or credits. A detected switch may only affect certain scenes or conflict with other switches. Verify that the project and options are trusted. Choose **Scan again** after editing code. If a saved switch disappears, Standard is offered instead and the saved combination remains editable.

Developers can expose a switch with a literal membership check such as `if "--skip-tutorial" in OS.get_cmdline_user_args():` or `args.has("--skip-tutorial")` after assigning `var args := OS.get_cmdline_user_args()`. Copper also recognizes literal equality checks and direct `match` branches inside a `for arg in OS.get_cmdline_user_args():` loop. Implement the behavior in the game. The scan skips linked files, hidden directories and common generated folders. It supports literal on/off switches, excluding free-form values, engine options, launcher scripts and dynamically constructed argument names. The manager indicates incomplete scans.

The preset applies to Play game, Quick Play and Play when ready. Review the switches at confirmation and find the selected name in Run history. No flags are sent to the importer. Desktop passes detected switches only after Godot’s user argument separator and rechecks the handlers before launching. The game controls saves and progression. Selecting a preset never enables background imports.

**Quick Play** is the default in the launch confirmation until Desktop verifies a successful full import for this project. A stopped or failed import and an existing cache directory alone do not mark the project ready. A clean full import records a local receipt for the catalog revision, project configuration, Godot binary and cache. Changing those inputs can make Quick Play the default again. Full Play still runs Godot’s incremental check.

With background imports enabled, use **Quick Play** in the header to preview the same game while the full import continues. Each import has its own controls. Stopping the preview leaves the full import running. **Play when ready** instead waits for the original and launches it at full quality. Switching projects keeps those controls attached to their original project. With background imports off, choose **Play game** in the confirmation to build the full cache manually.

### Preparing a project for play

When adding or creating a game, choose **Enable background imports** only for a folder you trust. Godot can run project code and write import files after changes, including changes made by others. Desktop remembers your choice in your local account profile. After you sign in again, it checks the registered folder and its identity before resuming imports. A replaced folder needs fresh approval. Approving a single play session never grants ongoing trust. Use **Run history → Background imports** for an existing project or to turn it off. Leaving it off keeps registration read-only.

Desktop uses the local catalog to prepare one project at a time and checks for a stable revision after edits. A background import leaves the game closed. Use **Play when ready** to join the active import and launch after it finishes. Ordinary **Play game** still asks Godot to check the cache so changes outside the catalog can be picked up.

The bottom bar expands to show the current Godot stage, elapsed import time, recent activity, and diagnostic counts. Percentages apply to one stage. The progress display uses recognized asset names and cache directory timestamps locally. Long gaps can occur while Godot compresses a single image. **Pause import** suspends the importer and freezes its timer. **Resume import** continues it. **Stop import** cancels the current work and launch. To revoke trust across sessions, switch off **Background imports** in Run history. You can browse Studio while importing. Account changes and sign-out stay locked through pause and play until the job ends.

**Quick Play** in the launch confirmation stages a fresh temporary copy of supported resources and uses lighter textures up to 1,024 pixels where supported. It skips symlinks, native plugins and some custom files. Godot’s standard save location is separate for this project. This is a native launch with normal Mac permissions, so custom game code can still access other files. Quick Play does not fill the original cache. Choose **Play game** to check final visuals, saves and performance.

Open **Run history** beside Play (the activity icon in narrow windows). Choose a launch on the left to see its live or saved report. Compare runs through the same scene with the same settings and frame cap.

- Import time and game process time include startup. Periodic FPS samples include menus. Check the average, low point and its time, counts below 30 and 60 FPS, and change from the previous completed sampled run in the loaded list. The chart thins long series while totals use all samples. These measurements can flag regressions but cannot isolate CPU or GPU causes or measure individual frame times.
- Reports include the outcome, warning and error counts, and up to 20 recent diagnostic events with relative script locations when available. Studio discards raw console text. A short or failed run may have no samples.
- With Git available at the registered root, Studio reads the branch, commit and whether local changes exist before import. Register each existing worktree as a separate project. An uncommitted edit cannot be reconstructed from this status. Studio does not stage files or connect to GitHub.
- Reports stay in the native profile under `game-runs/<project-id>/`, with a checkpoint every 15 seconds. An interrupted report may be incomplete. Load older reports in groups of 25. **Export JSON** can include local Git information, diagnostic paths and the latest Copper reply. Check it before sharing.

For a closer look, check **Capture GPU timings for Copper** in the launch dialog. It starts unchecked each time. Desktop requests Godot GPU profiling only during play. It saves aggregate timing for recognized passes when available. Profiling may affect FPS. Run history keeps these comparisons separate from ordinary play. New reports also record the engine version and renderer when recognized, sampling gaps, and the longest stretches below 30 and 60 FPS.

With the integrated Codex or Claude Code plugin, choose **Discuss this run with the Copper plugin** on a recent saved report. Copy the question into the matching game’s chat for a [playthrough review](copper-check-handoff.md#review-a-playthrough). Your assistant may share the result with its provider. No request is sent from Desktop when you copy.

**Analyze with Copper** previews the outcome and measurements for this run and an earlier run when available. **Send to Copper** sends those summaries to the displayed provider. Git information, file names, console logs and game files stay local. Prop Dragon AI uses two Agent credits per request. Other providers use their own billing. The latest answer is saved locally with the run history.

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

Desktop packaging runs `verify-perch.cjs` in the signed executable. It compares Copper’s host bridge, window scripts and rendered poses inside the packaged archive against the release source, and checks the paste helper is executable.

## Copper for engineering agents

[Connect a local game to Copper](copper-agents.md) for asset reviews in Codex or Claude Code.
