# Prop Dragon Game Studio

**Where people who love games become people who make games.**

[![Desktop checks](https://github.com/switch120/prop-dragon/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/switch120/prop-dragon/actions/workflows/verify.yml)
[Website](https://propdragon.app/) · [Open Web Studio](https://propdragon.app/studio) · [Feature guide](https://propdragon.app/#guide) · [Contribute](CONTRIBUTING.md)

![Copper overlooking the valley at sunset](docs/images/copper.webp)

Start with a playable game. Turn up the speed, shuffle the platforms and try the first jump again. Download the project and keep building in Godot.

> I started building these tools while making Gumleaf Grove for my daughter. Writing code was familiar territory. Getting a koala to move, choosing a footstep and tracking all the credits took me into three different fields. I wanted the next person to spend more of their evening making the game.
>
> — Scott · [How Prop Dragon started](https://propdragon.app/#github)

## Make your first prop

Web Studio is in an invite-only beta. See the [project plan](docs/project-plan.md) for release checks and the first feature cycle.

1. Open [Web Studio](https://propdragon.app/studio) and choose **Continue with email**. Enter your full invited address as **Username**, or use your existing Google sign-in. Have your inbox open and enter the newest sign-in code within three minutes. If it expires, start sign-in again. Once verified by email, you can choose **Set or reset password**.
2. Choose **Lantern** in Copper Cloud. Try “A tall copper lantern with dark teal trim and warm amber light”.
3. Select **Create model**, orbit the result and choose **Save model**. Drag the GLB into a Godot project.

The web pilot makes simple static props. A completed model uses 4 Agent and 5 Render credits. Community includes 60 Agent and 50 Render each month, subject to shared pilot limits. You can also [browse the tools](https://propdragon.app/#features) without signing in.

## Explore the studio

This repository is a public source preview. Connected builds require identity configuration. The Local edition runs without a Prop Dragon account. Optional providers can charge for use. See [data boundaries and licensing](#data-boundaries-and-rollout).

| I want to… | Start here |
| --- | --- |
| Queue feedback for models and sounds | [Review passes](docs/library.md#review-assets-without-editing-the-game), [compare AI copies](docs/library.md#compare-ai-copies-in-desktop) and [apply or undo approved edits on Mac](docs/library.md#apply-approved-feedback-on-mac) |
| Find where a file is used in a game | [Asset library](docs/library.md) |
| Turn a video reference into bone motion | [Perform](docs/perform.md) |
| Record a footstep and trim a take | [Sound Studio](docs/sound-studio.md) |
| Compare model edits before exporting | [Copper](docs/copper.md) |
| Investigate slow gameplay or a launch error | [Review a Desktop playthrough with Copper in Codex or Claude Code](docs/copper-check-handoff.md#review-a-playthrough) |
| Check whether an optimization helped | [Godot benchmarks](docs/desktop-godot.md) |

**Help shape the tools.** [Report a bug](https://github.com/switch120/prop-dragon/issues/new?template=bug.yml), [suggest a workflow](https://github.com/switch120/prop-dragon/issues/new?template=workflow.yml) or [review changes](https://github.com/switch120/prop-dragon/pulls). We welcome feedback from first-time game developers.

A shared browser and desktop studio for Godot projects. The game folders stay read-only while you work on copies. Switch projects, search by name or source path, orbit a GLB, play its embedded animation clips and audition sounds. Inspect where a file or procedural builder is referenced before changing it in the original tools.

## Choose a workspace

- **[Web Studio](https://propdragon.app/studio)** offers invited members email and Google sign-in, simple GLB generation and questions with [Copper Cloud](infra/starter/README.md).

- **Browser preview** runs the same Angular app with local GLB inspection, Studio, model checks, starter assets and on-device Copper when supported. Run `npm run build:preview` after packaging either desktop edition, then open `dist/preview/index.html`. No service or sign-in is needed.
- **Prop Dragon Local** is the self-hosted build. It works without a Prop Dragon account, AWS infrastructure or production settings. See [local build instructions and the browser roadmap](docs/workspaces.md).
- **Connected Desktop** adds account management, community preferences and usage sync. The pilot requires an enrolled installation. Every plan includes Prop Dragon AI and supports optional personal providers. Choose **App settings → General → Copper provider**. Personal AI and local compute use zero Prop Dragon credits.

## Start a playable game

Select **New project → Start a game**. Choose a third-person adventure, top-down RPG, countdown shooter, 2D platformer or 3D simulation. Play with a keyboard, fit starter artwork and adjust the settings with Copper. Download an editable Godot project from the browser or Desktop. Open **Concepts** in a saved project to generate and revise concept art, approve a direction and build a 3D mesh for GLB export. See [Foundations](docs/foundations.md) for controls, privacy and the limits of browser play.

## Build from approved art with Meshy

1. In Web Studio or connected Desktop, open **Account → App settings → General → Plugins → Meshy 3D**. Choose **Connect Meshy**, then **Continue to Meshy**. Keep the panel open while you authorize your own Meshy account in the browser.
2. Open **Concept art** in a saved project. Select an approved image or its Copper mesh, choose **Build with Meshy** and review the account, price and download allowance. Confirming sends that image to Meshy and uses your Meshy credits. You can keep using Copper independently.
3. Return to the same image to resume checking progress. Choose **Import into Models** to inspect the textured GLB. A download can count against your Meshy plan. Use **Save model** where available to keep the file. Browser imports last until reload. Your game files stay unchanged.

This creates a separate model from the approved image. A paid plan or extra downloads may be required. See the [Meshy research and pilot roadmap](docs/meshy-roadmap.md).

Use **Disconnect** in the plugin to remove the account link across Web Studio and connected Desktop. Meshy keeps its own jobs and assets. Removing a project from Prop Dragon does not cancel them.

## Continue a Copper model on your Mac

1. Create a model with Copper Cloud in [Web Studio](https://propdragon.app/studio).
2. Sign in to connected Desktop 0.16.1 or later with the same Google account. Select **Creations** and open the model.
3. Change a part finish or size. Studio groups quick edits and saves automatically after a short pause. **Synced · v…** means the service has acknowledged that version. Leave Studio open until synced if you are about to quit or disconnect the device.
4. Open the creation on the other device. An open model checks for updates when Studio returns to the foreground and periodically while visible. Offline edits retry when the connection returns. Use the same account and browser profile to recover local changes.
5. For a named milestone, enter a name and choose **Save checkpoint**. It works even right after autosave. **Version history** lists checkpoints and automatic versions. Preview an earlier model and choose **Restore as v…** to make it current without deleting any history.

### When two devices edit a model

Studio combines changes to separate fields. If both change the same finish or dimension, **Keep my edits** saves your changes over the latest version and preserves the previous one. **Use cloud** discards the local draft. Studio treats linked files and the conversation as a single group. When that group changes on both devices, choose which group to keep. Changes to other model fields are preserved when keeping your edits.

### What travels with a version

The summary lists the model’s rig plans, animation tracks and cues, linked sound takes and model-specific Copper replies. Each save also includes the current part finishes, positions and sizes. Only attach files and send model messages you want included in private cloud history. Sync uses no Agent or Render credits. Asking Copper still uses the selected provider and its usual allowance. Copper gets up to four excerpts of recent exchanges when you ask a follow-up. Desktop omits the oldest excerpts first to fit its 8 KiB request limit.

- **Blender** — In Desktop, attach an approved review result, or choose **Attach files** and select the saved `.blend` and its self-contained `.glb` export together. Pack resources in Blender first. Open **View Blender edit** on either device to see the exported model and play its first clip. Download the source to keep editing in Blender, then attach the updated pair. Desktop never runs a downloaded project automatically. The Copper part editor and **Save model** continue to use the parametric model.
- **Mac edits folder** — On Desktop 0.15.1 and later, open **Model → Use an edits folder → Open edits folder**. This folder belongs to one model and account. Save the Blender project and GLB there, then choose **Attach folder files**. The import syncs automatically. New Blender files replace the previous pair in your draft. Every import creates new Studio takes for any audio, rig or animation files in the folder. Move those takes into a subfolder after importing to prevent duplicates.
- **Sound** — Linking a local take to a model keeps it on the device. Explicit file attachments to a synced creation enter its history. Unlinked library items, recordings in progress, unrelated project chats, review jobs and local folders stay on the device.
- **Recovery** — History previews the part model. Restore creates a new version with the files and conversation from the selected point. Versions from before file sync contain the part model alone. Reopen from Creations after an interrupted save. If another device advanced the version, keep a copy of unsaved edits before choosing to discard them. Desktop refuses to overwrite an externally modified local GLB.

The pilot supports up to 60 MiB of version files per save and 256 MiB of unique data per member across history. To upload a separate sound or animation copy to a Cloud project, choose **Assets → Copy from Studio** and confirm. Removing the local take leaves independent Cloud copies and history intact. Unfinished recordings, external Blender changes that have not been attached, and open panels stay local.

Open **Account menu → Creator profile** to choose an avatar, display name or handle, studio, role, experience and bio. These fields are optional and private.

## Connect a Godot game

Select **Project → Add Godot root** and choose the folder that directly contains `project.godot`. Studio reads the game name, description, engine details and input actions where available. Browse **Catalog** for scripts, scenes, resources, models, textures and audio. **Checks** offers example GDScript for remappable input and player instructions. Review the suggestions against your game before applying them. Prop Dragon leaves your source files alone.

Edit the name, genre, platforms, description and instructions, then select **Save project details**. Sign in to the same account on the other device and select the saved project from the project menu before attaching its local root. Projects are identified by a private ID. Matching folder names alone never link two games.

Desktop monitors registered roots while running. Web Studio checks the active root every 15 seconds while the model preview is visible and dialogs are closed, where the browser supports directory handles. Reselect the folder after reload or to refresh a snapshot in other browsers.

**Enable auto-labeling** opts this project and device into ongoing Copper organization. The local scan is free. Each batch of up to 24 new or changed items costs one Agent credit. Copper uses the game name, engine settings, input action names and file names to suggest project details and tags. This step sends no source code or media. Tags and folder access stay on the device. Pause automatic labels in **Project** to stop further batches.

## Start connected Prop Dragon Desktop

On an Apple silicon Mac with Blender 5.2 and Godot 4.7 in Applications, [build the Electron app](docs/desktop.md). The bundle includes the studio, API, PostgreSQL 18 and the Workshop visual examples. Connected builds require [identity configuration](infra/identity/README.md). Launch **Prop Dragon** and sign in with Google. Leave **Stay signed in on this Mac** checked to reopen Studio after an online membership check without repeating the browser flow. An active membership is required for this edition, including for Workshop. No separate AI provider account is needed for the sample projects.

Hover over **[Usage](docs/usage.md)** for Agent and Render balances or select it for the weekly bonus and monthly breakdown. Use the account menu at the bottom left or press **⌘,** to open App settings. **Account** shows your membership and lets you edit your display name, studio name, review notifications, saved sign-in and email preferences. Global admins can open **Members** to manage plans and access. Choose **Performance** to run the native benchmarks or export results. Use **Checks** for findings about assets in the current project.

Use **New project** to start a [Local or Cloud project](docs/cloud-folders.md). Connect a Godot root for read-only scanning in **Project settings**. Review the catalog in **Assets** and choose which files to keep in the cloud. A saved Foundation can create a fresh local game directly in Desktop. Google Drive connects directly for read-only imports. All editions can also preview folders exposed by a sync client. Desktop [monitors every registered project](docs/monitoring.md) while Studio runs. Pin a game for more frequent checks. Use **App settings → General → Stop studio** before changing registrations from the command line. Run these commands from the source directory or the installed app’s [studio folder](docs/desktop.md). Substitute the ID from the first command.

```sh
./gam list
./gam pin PROJECT_ID
./gam unpin PROJECT_ID
./gam forget PROJECT_ID
```

Forgetting a folder leaves game files intact. See the [full optimization and LOD measurements](docs/native-optimization.md) for the migration results. The [Blender](docs/desktop-blender.md) and [Godot](docs/desktop-godot.md) benchmarks use disposable samples.

## Try the studio tools

- **[Models and Checks](docs/library.md)** share project categories and searchable tags. Scenes and scripts are indexed locally for references and checks. Scanning groups models locally. Optional Copper organization can suggest groups and tags for new or changed files.
- **[Models → Maps](docs/library.md)** lets you explore GLBs with Free fly and ask Copper about a map. Set **Category → Maps** in model details to include one. [Environment authoring](docs/fresh-projects.md) is planned as the flagship release after launch.
- **Copper · Project chat** above the asset catalog opens the ongoing conversation for this project. Type a direct request such as “Optimize Breaker”. When the send button reads **Optimize Breaker**, Enter starts a metered review, a Godot benchmark and an LOD recommendation. Use **Ask only** for advice without a model job. For custom instructions choose the file and use **Start edit** or **Start optimization**. The project thread links to the model and its review. Chat shares recent messages and a limited catalog selection with the configured discussion provider.
- In **Models**, use the Copper drawer below the preview to change topics. Switch between **Model**, **Split** and **Chat**. The details pane on the right can collapse independently. **Blender review** holds the candidates. Click any render for native pixels, fit or 2×. **Compare** opens the split view for a reduction. The bell lists the latest catalog update per project and up to 80 conversations and review runs across registered projects. Read markers are local to this browser.
- **Ask Copper** starts a discussion for this asset. Choose **Optimize** in the dropdown to discuss performance or compare three lower-poly versions of a static mesh. Copper offers a [Godot LOD benchmark](docs/lod.md) for a complete passing set. Use **Blender review** to add a part, reshape a mesh, bind a new attachment to a joint or adjust a finish, scale or clip speed. [Copper](docs/copper.md) renders and reviews up to three drafts and offers passing candidates for export approval. For this optional feature, [set up and rotate a dedicated OpenAI key](docs/key-rotation.md).
- **[Provider routing](docs/providers.md)** configures reasoning by task, an optional isolated Codex worker and three independent review roles.
- Check **Usage** on Web Studio or connected Desktop for your own credits. See [personal spending controls and owner reporting](docs/metrics.md).
- **[Studio → Sound](docs/sound-studio.md)** records, imports or synthesizes takes. Trim, split and compare them, then save a WAV or attach the sound with trigger notes in **Models → Sounds**.
- **Studio → Animation** saves videos and directions for later fitting. **Studio → Rigging** turns a sketch or photo into an editable 2D joint suggestion. Start with a blank skeleton or select a model first.
- **[Community](docs/community.md)** includes 60 built-in Foundation models. Invited members can browse hosted collections for private review while clearance is pending. Member publishing and social features remain paused. **My renders** and contribution drafts stay private. [Automatic hosted reuse](docs/generated-assets.md) remains disabled.
- **Animation or Rigging → [Perform](docs/perform.md)** compares a video take with the selected model. Mark two or more poses for a bone to export an animated GLB. Save a local copy or download your work before leaving.

## Data boundaries and rollout

Use trusted local projects. Desktop uses the current Mac account to scan files. The studio binds to loopback and accepts a private session credential from Electron. The native profile stores project paths, drafts, provider configuration and the local PostgreSQL database. Quit before backing up the entire profile. Keep both copies private.

You control export approval. A separate [local LOD installer](docs/lod.md#applying-a-measured-integration) can apply an explicitly staged, reviewed package. Export approval alone never writes to a project. Openverse search is optional and manual. Legacy history import, per-use approvals and general-purpose installation are future work. This public source preview does not grant a separate open-source license. Third-party components retain their own licenses.

See the [Fresh Project direction](docs/fresh-projects.md), [test guide](docs/testing.md), [workflow acceptance checklist](docs/parity.md) and [private snapshot procedure](docs/snapshots.md).
